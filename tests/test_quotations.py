"""Verify source text is blocked even if a model splits a quote across bubbles."""

import pytest

import simulation as sim
from examples import examples
from history import Memory


def _maya():
    return next(c for c in examples() if c["id"] == "maya")["messages"]


def test_filter_typography_boundaries_and_short_expressions():
    source = sim.SourceIndex(
        [
            {"text": "Mine, mine, ALL mine."},
            {"text": "Zero one two three four five six seven eight nine ten"},
            {"text": "ok cool"},
        ]
    )
    assert source.matches(["well MINE, mine", "ALL mine!"])
    assert source.matches(["one two three four five six seven eight"])
    assert not source.matches(["someone two three four five six seven eight"])
    assert not source.matches(["ok cool"])
    with pytest.raises(sim.QuotedSource):
        sim.validate_response("mine mine all mine", source, [], 1)


def test_one_lane_retries_without_retrieved_messages(monkeypatch):
    rows = _maya()
    memory = Memory(rows, semantic=False)
    prompts = []

    def generate(model, tok, batch, check):
        prompts.append(batch)
        turn_call = len(prompts)
        for i, _ in enumerate(batch):
            if turn_call == 1:
                yield i, f"opening angle {i}", 10, 5
            elif turn_call == 2 and i == 1:
                yield i, "me and that pigeon have a bond now", 10, 5
            elif turn_call == 2:
                yield i, f"partner reply {i}", 10, 5
            else:
                yield i, "what time works?", 10, 5

    runtime = sim.Runtime()
    monkeypatch.setattr(runtime, "weights", lambda *_: (None, None))
    monkeypatch.setattr(sim, "generate", generate)
    run = dict(
        branches=[dict(messages=[], status="queued") for _ in range(3)],
        styles=sim.STYLES,
        draft="",
        topic="",
        turns=2,
    )
    runtime.simulate(run, memory, rows, {}, lambda: None, lambda: None)
    assert run["status"] == "completed"
    # Turn 1 (3 lanes), Turn 2 (3 lanes, lane 1 quotes Maya), Turn 2 retry (1 lane)
    assert [len(p) for p in prompts] == [3, 3, 1]
    assert "your_writing" in prompts[1][1][0]["content"]
    assert "your_writing" not in prompts[2][0][0]["content"]
    assert run["branches"][1]["evidence"]["2"]["examples"] == []
    assert run["metrics"]["rejectedCopies"] == 1
    assert "pigeon" not in str(run["branches"])


def test_live_run_retains_its_own_seed_even_after_backtest(monkeypatch):
    rows = _maya()
    memory = Memory(rows, semantic=False)
    seeds = iter((12001, 48201))
    monkeypatch.setattr(sim.secrets, "randbits", lambda bits: next(seeds))
    runtime = sim.Runtime()
    monkeypatch.setattr(runtime, "weights", lambda *_: (None, None))
    observed = []

    def sample(model, tok, batch, check):
        observed.append([p.sampling_seed for p in batch])
        for i, _ in enumerate(batch):
            yield i, (f"late lunch {i}?" if len(observed) % 2 else f"sure {i}!"), 5, 2

    monkeypatch.setattr(sim, "generate", sample)
    for seed in (12001, 48201):
        run = dict(
            branches=[dict(messages=[], status="queued") for _ in range(3)],
            styles=sim.STYLES,
            draft="",
            topic="",
            turns=2,
        )
        runtime.simulate(run, memory, rows, {}, lambda: None, lambda: None)
        assert run["samplingSeed"] == seed
    # Each lane has an independent seed within a turn, and runs never share seeds.
    assert len(observed) == 4
    assert all(len(set(turn_seeds)) == 3 for turn_seeds in observed)
    assert set(observed[0]).isdisjoint(set(observed[2]))
    assert set(observed[1]).isdisjoint(set(observed[3]))
    # Lane seeds are deterministic functions of (base_seed, lane_index, speaker, turn, attempt).
    assert observed[0] == [
        sim.lane_seed(12001, i, "self", 1, 0) for i in range(3)
    ]
    assert (
        sim.build_prompt(rows, None, "partner", [], mode="base").sampling_seed is None
    )
