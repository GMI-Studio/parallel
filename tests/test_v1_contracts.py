"""Contract tests for Parallel v1 backend: transcripts, goals, retry, calibration, Cleo, summaries."""

import io
import json
import time
import zipfile
from datetime import datetime

import pytest
from fastapi.testclient import TestClient

import history
import simulation as sim
import transcripts
from studio import create
from vault import Vault

URL = "http://127.0.0.1:7390"


class FakeRuntime(sim.Runtime):
    def weights(self, adapter=None):
        return None, None

    def clear(self):
        pass


@pytest.fixture
def http(monkeypatch):
    monkeypatch.setattr(history, "_encoder", lambda: None)
    counter = 0

    def generate(model, tok, requests, check):
        nonlocal counter
        for i, _req in enumerate(requests):
            counter += 1
            check()
            yield i, f"reply number {counter}", 5, 3

    monkeypatch.setattr(sim, "generate", generate)
    with TestClient(
        create(Vault(), runtime=FakeRuntime()),
        base_url=URL,
        headers={"origin": URL},
    ) as client:
        assert client.get("/api/state").status_code == 200
        yield client


def wait_run(http, rid):
    for _ in range(200):
        r = http.get("/api/runs/" + rid).json()
        if r["status"] not in ("queued", "running"):
            return r
        time.sleep(0.02)
    pytest.fail("Run did not finish")


def test_cleo_is_first_and_gives_eight_test_sessions(http):
    state = http.get("/api/state").json()
    assert state["conversations"][0]["id"] == "cleo"
    assert len(state["presets"]) == 7
    assert [p["style"] for p in state["presets"][:3]] == sim.STYLES
    cleo = http.get("/api/conversations/cleo").json()
    assert cleo["source"] == "fictional"
    assert cleo["dated"] is True
    assert cleo["backtests"]["partner"]["eligible"] is True
    assert cleo["backtests"]["partner"]["test_sessions"] == 8
    assert cleo["messages"][-1]["timestamp"] <= int(time.time() * 1000)


def test_transcripts_whatsapp_labelled_bare_and_errors():
    ios = (
        "[12/31/26, 9:41:07\u202fPM] Maya: \u200eMessages are end-to-end encrypted\n"
        "[12/31/26, 9:41:09\u202fPM] Maya: hey\nsecond line\n"
        "\u200e[1/2/27, 12:05:00\u202fAM] Sam: \u200eimage omitted\n"
        "[1/2/27, 12:06:00 AM] Sam: note: bring food"
    )
    andr = (
        "31/12/2026, 21:41 - Messages and calls are end-to-end encrypted.\n"
        "31/12/2026, 21:41 - Maya: hi\n"
        "01/01/2027, 08:00 - Sam: <Media omitted>\n"
        "01/01/2027, 08:00 - Sam: This message was deleted"
    )
    web = "[9:41 PM, 3/4/2026] Maya: hi\n[9:42 PM, 3/5/2026] Sam: yo"
    de = "03.04.26, 21:41 - Maya: hallo\n05.04.26, 21:41 - Sam: na"
    for raw in (ios, andr, web, de):
        assert transcripts.is_whatsapp(raw)
        parsed = transcripts.parse_chat(raw, pasted=False)
        assert parsed["source"] == "whatsapp" and parsed["dated"] is True
        assert parsed["participants"] == ["Maya", "Sam"]
    ios_rows = transcripts.parse_chat(ios, pasted=False)["messages"]
    assert ios_rows[0]["text"] == "hey\nsecond line"
    assert ios_rows[1]["attachmentType"] == "photo"
    assert ios_rows[2]["text"] == "note: bring food"
    assert datetime.fromtimestamp(ios_rows[0]["timestamp"] / 1000).year == 2026

    lab = "Me: you free friday?\nMaya: maybe\nplan: none yet\nhttps://x.y/z\nMe: ok\nmaya: lol 9:41"
    r = transcripts.parse_chat(lab, pasted=True)
    assert r["source"] == "paste" and r["dated"] is False and r["labelled"] is True
    assert r["suggestedSelf"] == "Me" and r["name"] == "Maya"
    assert r["key"] == transcripts.parse_chat(lab, pasted=True)["key"]
    assert len(r["messages"]) == 4

    bare = transcripts.parse_chat(
        "you free friday?\nDelivered\nmaybe\nwhat time\nToday 9:41 PM\nhaha maybe",
        pasted=True,
    )
    assert bare["labelled"] is False and bare["dated"] is False
    assert [m["text"] for m in bare["messages"]] == [
        "you free friday?",
        "maybe",
        "what time",
        "haha maybe",
    ]
    assert not transcripts.is_whatsapp('[{"messages":[]}]')
    for bad in ("", "hello", "A: 1\nB: 2\nC: 3\n" * 4):
        with pytest.raises(ValueError):
            transcripts.parse_chat(bad, pasted=True)


def test_paste_flip_name_undated_memory_and_whatsapp_zip_upload(http):
    # Bare paste with flips + custom name
    p = http.post(
        "/api/imports/paste",
        json={"text": "you free friday?\nmaybe\nhow about saturday?\nyes"},
    )
    assert p.status_code == 200, p.text
    preview = p.json()
    thread = preview["threads"][0]
    assert thread["source"] == "paste" and thread["dated"] is False
    assert thread["labelled"] is False and thread["suggestedSelf"] == "Me"
    detail = http.get(f"/api/imports/{preview['key']}/{thread['key']}").json()
    m0 = detail["messages"][0]["id"]
    commit = http.post(
        "/api/imports/commit",
        json=dict(
            key=preview["key"],
            threadKey=thread["key"],
            self="Me",
            consent=True,
            flipped=[m0],
            name="Jordan",
        ),
    )
    assert commit.status_code == 200, commit.text
    cid = commit.json()["id"]
    chat = http.get(f"/api/conversations/{cid}").json()
    assert chat["name"] == "Jordan" and chat["dated"] is False and chat["source"] == "paste"
    assert chat["messages"][0]["speaker"] == "partner"  # flipped from self -> partner
    # Undated memory omits UTC hours, reply gaps, and "Wrote on" date observations
    obs_text = json.dumps(
        [p["observations"] for p in chat["profiles"].values()]
    )
    assert "UTC" not in obs_text and "Median reply gap" not in obs_text
    assert chat["profiles"]["partner"]["stats"]["activeHoursUTC"] == []
    assert chat["profiles"]["partner"]["stats"]["medianReplyMinutes"] is None
    assert chat["backtests"]["partner"]["eligible"] is False
    assert (
        http.post("/api/backtests", json={"conversationId": cid, "speaker": "partner"}).status_code
        == 422
    )

    # WhatsApp .txt upload & zipped WhatsApp .txt upload
    wa = (
        "[12/31/26, 9:41:09 PM] Maya: hey there\n"
        "[12/31/26, 9:42:00 PM] Sam: hi!\n"
    ).encode()
    up = http.post("/api/imports/preview", files={"file": ("_chat.txt", wa)})
    assert up.status_code == 200, up.text
    wt = up.json()["threads"][0]
    assert wt["source"] == "whatsapp" and wt["dated"] is True
    # Dated imports reject flipped or custom name
    bad_commit = http.post(
        "/api/imports/commit",
        json=dict(
            key=up.json()["key"],
            threadKey=wt["key"],
            self="Sam",
            consent=True,
            name="Other",
        ),
    )
    assert bad_commit.status_code == 400

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("_chat.txt", wa)
    zup = http.post(
        "/api/imports/preview", files={"file": ("WhatsApp.zip", buf.getvalue())}
    )
    assert zup.status_code == 200 and zup.json()["threads"][0]["source"] == "whatsapp"


def test_intent_isolation_and_old_run_fork_compatibility(http, monkeypatch):
    seen = []

    def capture(model, tok, requests, check):
        for i, req in enumerate(requests):
            seen.append(req[0]["content"])
            yield i, f"msg {len(seen)}", 4, 2

    monkeypatch.setattr(sim, "generate", capture)
    cleo = http.get("/api/conversations/cleo").json()
    rid = http.post(
        "/api/runs",
        json=dict(
            conversationId="cleo",
            anchorId=cleo["messages"][-1]["id"],
            intent="Ask them out for coffee",
            styles=sim.STYLES,
            turns=4,
        ),
    ).json()["id"]
    run = wait_run(http, rid)
    assert run["status"] == "completed"
    assert run["intent"] == "Ask them out for coffee"
    assert len(run["summary"]) == 3
    # 4 turns × 3 lanes = 12 prompts: turns 1 & 3 are self (indices 0..2, 6..8),
    # turns 2 & 4 are partner (indices 3..5, 9..11).
    assert len(seen) == 12
    for idx in (0, 1, 2, 6, 7, 8):
        assert "Ask them out for coffee" in seen[idx]
    for idx in (3, 4, 5, 9, 10, 11):
        assert "Ask them out for coffee" not in seen[idx]
    # Styled turn 1 openers omit retrieved "your_writing" examples so lanes don't collapse.
    for idx in (0, 1, 2):
        assert "your_writing" not in seen[idx]

    # Simulate a legacy stored run missing `intent` and `summary`, and verify GET + fork work.
    db = http.app.state.db
    legacy = db.get("run", rid)
    del legacy["intent"]
    del legacy["summary"]
    db.put("run", legacy)
    fetched = http.get("/api/runs/" + rid).json()
    assert len(fetched["summary"]) == 3
    fork_res = http.post(
        f"/api/runs/{rid}/fork", json=dict(branch=1, through=2, style=sim.PRESETS[3]["style"])
    )
    assert fork_res.status_code == 200, fork_res.text
    forked = wait_run(http, fork_res.json()["id"])
    assert forked["status"] == "completed"


def test_retry_failed_lane_in_place_and_error_codes(http, monkeypatch):
    fail_lane_2 = True
    counter = 0

    def flaky(model, tok, requests, check):
        nonlocal counter
        for i, _req in enumerate(requests):
            counter += 1
            if fail_lane_2 and len(requests) in (3, 1) and (i == 2 or len(requests) == 1):
                # Trigger invalid speaker prefix on lane 2 turn 2 so it fails after retry
                if counter >= 4:
                    yield i, "partner: invalid prefix", 4, 2
                    continue
            yield i, f"clean line {counter}", 4, 2

    monkeypatch.setattr(sim, "generate", flaky)
    cleo = http.get("/api/conversations/cleo").json()
    rid = http.post(
        "/api/runs",
        json=dict(
            conversationId="cleo",
            anchorId=cleo["messages"][-1]["id"],
            styles=sim.STYLES,
            turns=4,
        ),
    ).json()["id"]
    run = wait_run(http, rid)
    assert run["status"] == "failed"
    assert run["branches"][0]["status"] == "completed"
    assert run["branches"][1]["status"] == "completed"
    assert run["branches"][2]["status"] == "failed"
    assert run["branches"][2]["error"] == "This lane stopped early."
    assert len(run["branches"][2]["messages"]) == 1  # Turn 1 preserved!

    # Retrying a completed lane returns 400
    assert (
        http.post(f"/api/runs/{rid}/retry", json={"branch": 0}).status_code == 400
    )

    # Now retry lane 2 cleanly in-place
    lane0_before = json.dumps(run["branches"][0])
    lane1_before = json.dumps(run["branches"][1])
    lane2_t1_before = run["branches"][2]["messages"][0]
    fail_lane_2 = False
    res = http.post(f"/api/runs/{rid}/retry", json={"branch": 2})
    assert res.status_code == 200 and res.json() == {"id": rid}
    retried = wait_run(http, rid)
    assert retried["status"] == "completed"
    assert json.dumps(retried["branches"][0]) == lane0_before
    assert json.dumps(retried["branches"][1]) == lane1_before
    assert retried["branches"][2]["messages"][0] == lane2_t1_before
    assert len(retried["branches"][2]["messages"]) == 4

    # If conversation revision changes, retry returns 409
    db = http.app.state.db
    r_mut = db.get("run", rid)
    r_mut["branches"][2]["status"] = "failed"
    r_mut["status"] = "failed"
    db.put("run", r_mut)
    http.patch("/api/conversations/cleo", json={"corrections": {"partner": "short"}})
    assert (
        http.post(f"/api/runs/{rid}/retry", json={"branch": 2}).status_code == 409
    )


def test_calibration_states_and_correction_preserves_backtests(http):
    db = http.app.state.db
    cleo = db.get("conversation", "cleo")
    rev = cleo["revision"]

    def put_job(jid, judged, total, wins, ties, delta_bits, *, revision=rev, active=False, kind="backtest"):
        db.put(
            "job",
            dict(
                id=jid,
                kind=kind,
                conversationId="cleo",
                speaker="partner",
                status="completed",
                active=active,
                created=int(time.time() * 1000),
                revision=revision,
                report=dict(
                    judged=judged,
                    total=total,
                    wins=wins if judged == total else None,
                    ties=ties,
                    promote=False,
                    modes=dict(
                        retrieval=dict(
                            delta_bits=delta_bits,
                            delta_interval95=[-2.5, -0.2],
                        )
                    ),
                ),
            ),
        )

    # 1. Pending hides wins, ties, plain, deltaBits, interval95
    put_job("j1", judged=2, total=8, wins=2, ties=0, delta_bits=-1.2)
    cal = http.get("/api/conversations/cleo").json()["calibration"]["partner"]
    assert cal["state"] == "pending" and cal["judged"] == 2 and cal["total"] == 8
    assert all(cal[k] is None for k in ("wins", "ties", "plain", "deltaBits", "interval95"))

    # 2. Tested (loss or positive deltaBits or total < 5)
    put_job("j2", judged=8, total=8, wins=3, ties=1, delta_bits=0.25)
    cal = http.get("/api/conversations/cleo").json()["calibration"]["partner"]
    assert cal["state"] == "tested" and cal["wins"] == 3 and cal["plain"] == 4

    # 3. Calibrated (total >= 5, wins > plain, deltaBits < 0)
    put_job("j3", judged=8, total=8, wins=6, ties=1, delta_bits=-1.23)
    cal = http.get("/api/conversations/cleo").json()["calibration"]["partner"]
    assert cal["state"] == "calibrated" and cal["wins"] == 6 and cal["plain"] == 1
    assert cal["deltaBits"] == -1.23

    # 4. Saving a voice correction must NOT delete backtests — it marks them stale!
    assert (
        http.patch(
            "/api/conversations/cleo", json={"corrections": {"partner": "dry wit"}}
        ).status_code
        == 200
    )
    after = http.get("/api/conversations/cleo").json()
    assert any(j["id"] == "j3" for j in after["jobs"])
    assert after["calibration"]["partner"]["state"] == "stale"


def test_summarize_lanes_plan_and_standouts():
    def br(*texts, stop="natural"):
        return dict(
            status="completed",
            stopReason=stop,
            messages=[
                dict(
                    id=str(i),
                    turn=i + 1,
                    speaker="partner" if i % 2 else "self",
                    text=t,
                )
                for i, t in enumerate(texts)
            ],
        )

    cases = [
        ("agreed", br("can we grab dinner friday?", "ok friday", "i'll bring snacks", "deal")),
        ("agreed", br("meet up?", "only if you promise", "sure", "sunday at 3 then?", "yes that works for me", "ok see you then")),
        ("agreed", br("can we meet up this week?", "maybe saturday?", "saturday works for me")),
        ("agreed", br("next week?", "sure. when?", "after 4 pm?", "after 4 pm sounds good. i'll be there.")),
        ("agreed", br("could be fun", "promise", "i won't", "good. bring a snack", "ok", "ok. see you friday then.", "friday works")),
        ("mentioned", br("friday?", "ok but i might be tired")),
        ("mentioned", br("friday?", "sure, what time?")),
        ("mentioned", br("friday?", "friday isn't great, not sure")),
        ("mentioned", br("how was your sunday", "good, yours")),
        ("declined", br("friday?", "i'd rather not")),
        ("agreed", br("friday at 7?", "can't make it friday", "saturday at 7 then?", "saturday works for me")),
        ("declined", br("friday at 7?", "friday works", "actually can we move earlier?", "no thanks")),
        ("none", br("hey", "hey")),
    ]
    for want, branch in cases:
        got = sim.summarize_lanes([branch], {})[0]["plan"]
        assert got["state"] == want, (want, got)


def test_edited_preset_does_not_get_default_voice_hint():
    rows = [
        {"id": "1", "speaker": "partner", "timestamp": 1000, "text": "hey"},
        {"id": "2", "speaker": "self", "timestamp": 2000, "text": "hi"},
    ]
    mem = history.Memory(rows, semantic=False)
    exact = sim.build_prompt(rows, mem, "self", [], style=sim.PRESETS[2]["style"])
    edited = sim.build_prompt(
        rows, mem, "self", [], style="Direct — ask lots of questions and never propose a plan"
    )
    assert "propose one concrete plan" in exact[0]["content"]
    assert "propose one concrete plan" not in edited[0]["content"]
