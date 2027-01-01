"""Run only on the disposable local Parallel server. Uses made-up chat data."""

import io
import os
import zipfile
import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

Path("screens").mkdir(exist_ok=True)
URL = os.environ.get("PARALLEL_URL", "http://127.0.0.1:7391")
WHATSAPP = "\n".join(
    f"[2026-10-0{3 + i // 2}, 6:1{i}:02 PM] {['Kit', 'Drew'][i % 2]}: {line}"
    for i, line in enumerate(
        ["market on sunday?", "yes please", "ten?", "make it eleven"]
    )
)


def archive(count):
    people = ["Remy", "Ari"]
    lines = [
        "walk this weekend?",
        "let's do it",
        "sat or sun?",
        "sunday!",
        "want me to bring coffee?",
        "yes please",
        "i can bring your book",
        "sounds good",
        "thank you",
        "see you sunday",
    ]
    buf = io.BytesIO()
    content = {
        "title": "Sunrise walkers",
        "participants": [{"name": name} for name in people],
        "messages": [
            dict(
                sender_name=people[i % 2],
                timestamp_ms=1700000000000 + i * 100000,
                content=m,
            )
            for i, m in enumerate(lines[:count])
        ],
    }
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("messages/inbox/walkers_12/message_1.json", json.dumps(content))
    return dict(name="synthetic.zip", mimeType="application/zip", buffer=buf.getvalue())


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome")
    p = browser.new_page(viewport={"width": 1400, "height": 876})
    p.set_default_timeout(12000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))

    def button(name):
        return p.get_by_role("button", name=name, exact=True)

    def shot(name):
        p.screenshot(path="screens/" + name + ".png", animations="disabled")

    def start(tab):
        button("Import chat").click()
        expect(p.get_by_role("dialog", name="Import a chat")).to_be_visible()
        expect(button("Paste chat")).to_have_attribute("aria-pressed", "true")
        expect(p.get_by_label("Chat text")).to_be_focused()
        if tab == "upload":
            button("Upload file").click()

    def preview():
        expect(button("Preview")).to_be_disabled()
        p.locator("dialog input[type=checkbox]").check()
        button("Preview").click()

    def speakers(name):
        state = p.request.get(URL + "/api/state").json()
        cid = next(c["id"] for c in state["conversations"] if c["name"] == name)
        chat = p.request.get(URL + "/api/conversations/" + cid).json()
        return [m["speaker"] for m in chat["messages"]]

    def pasted():
        # Named lines: sides come from the names, and one bubble is moved.
        start("paste")
        text = "Jo: you free friday?\nMe: maybe\nJo: is that a yes\nMe: its a maybe"
        p.get_by_label("Chat text").fill(text)
        button("Upload file").click()
        button("Paste chat").click()
        expect(p.get_by_label("Chat text")).to_have_value(text)
        preview()
        expect(p.get_by_role("dialog", name="Review messages")).to_be_visible()
        expect(button("I'm Me")).to_have_attribute("aria-pressed", "true")
        expect(p.get_by_label("Their name")).to_have_value("Jo")
        expect(p.locator("dialog input[type=checkbox]")).to_have_count(0)
        expect(p.locator(".chat-row.mine")).to_have_count(2)
        expect(p.locator("dialog time, dialog .preview-line")).to_have_count(0)
        bubble = p.locator(".chat-bubble").nth(2)
        expect(bubble).to_have_accessible_name("Said by Jo. Move to me.")
        bubble.click()
        expect(bubble).to_have_accessible_name("Said by me. Move to Jo.")
        expect(bubble).to_have_attribute("aria-pressed", "true")
        expect(p.locator(".chat-row.mine")).to_have_count(3)
        shot("review-paste")
        button("Import 4").click()
        expect(p.locator(".identity")).to_contain_text("Jo")
        expect(p.locator(".source-message")).to_have_count(4)
        assert speakers("Jo") == ["partner", "self", "self", "self"]

        # No names: guessed by alternating, then corrected by hand.
        start("paste")
        p.get_by_label("Chat text").fill(
            "next one when?\nis there cake\nalways\nthen saturday"
        )
        preview()
        expect(p.get_by_role("dialog", name="Who said what?")).to_be_visible()
        expect(p.get_by_label("Their name")).to_have_value("")
        expect(button("Import 4")).to_be_disabled()
        p.get_by_label("Their name").fill("Robin")
        expect(button("Import 4")).to_be_enabled()
        mine = p.locator(".chat-row.mine")
        expect(mine).to_have_count(2)
        # With both of Robin's bubbles moved, one side is empty.
        p.locator(".chat-row:not(.mine) .chat-bubble").first.click()
        p.locator(".chat-row:not(.mine) .chat-bubble").first.click()
        expect(mine).to_have_count(4)
        expect(button("Import 4")).to_be_disabled()
        p.locator(".chat-bubble").first.click()
        p.locator(".chat-bubble").nth(2).click()
        button("Swap everyone").click()
        expect(mine).to_have_count(2)
        p.get_by_role("button", name="Exclude message").last.click()
        shot("review-unnamed")
        button("Import 3").click()
        expect(p.locator(".identity")).to_contain_text("Robin")
        expect(p.locator(".source-message")).to_have_count(3)
        assert sorted(speakers("Robin")) == ["partner", "self", "self"]

    def whatsapp():
        start("upload")
        p.locator("input[type=file]").set_input_files(
            dict(name="chat.txt", mimeType="text/plain", buffer=WHATSAPP.encode())
        )
        preview()
        expect(p.get_by_role("dialog", name="Review messages")).to_be_visible()
        expect(button("Import 4")).to_be_disabled()
        button("I'm Kit").click()
        expect(p.locator("dialog .preview-line")).to_have_count(4)
        expect(p.locator("dialog input[type=checkbox]")).to_have_count(1)
        expect(p.get_by_label("Their name")).to_have_count(0)
        shot("review-whatsapp")
        button("Import 4").click()
        expect(p.locator(".identity")).to_contain_text("Drew")
        assert speakers("Drew") == ["self", "partner", "self", "partner"]

    try:
        assert not p.request.get(URL + "/api/state").json()["persistent"]
        p.goto(URL)
        p.locator(".anchored").wait_for()
        p.locator(".source-message").nth(-3).click()
        expect(p.locator(".reply-at")).to_be_visible()
        button("Use latest").click()
        expect(p.locator(".reply-at")).to_have_count(0)
        if p.locator(".recent").count():
            p.locator(".recent").first.click()
            p.locator(".lane").first.wait_for()
            assert "#run/" in p.url
            p.reload()
            p.locator(".lane").first.wait_for()
            shot("reloaded")
            if (
                p.locator(".lane-state").first.inner_text().startswith("4 / 4")
                and button("Fork Playful").count()
            ):
                button("Fork Playful").click()
                expect(p.locator("dialog option")).to_have_count(5)
                p.locator("dialog select").select_option("4")
                shot("fork-fixed")
                p.keyboard.press("Escape")
                p.locator("#scrub").press("ArrowLeft")
                expect(p.locator(".lane-state").first).to_contain_text("3 / 4")
                button("Latest").click()
                button("Compare").click()
                p.locator(".quote").first.click()
                expect(p.locator(".cited")).to_have_count(1)
            button("New run").click()
        for count in [8, 10]:
            start("upload")
            p.locator("input[type=file]").set_input_files(archive(count))
            preview()
            # One thread goes straight to review.
            button("I'm Remy").click()
            p.locator(".preview-line").first.click()
            shot("review-import")
            button("Import " + str(count - 1)).click()
            expect(p.locator(".identity")).to_contain_text("Ari")
            expect(p.locator(".source-message")).to_have_count(count - 1)
            expect(p.locator(".source-message")).not_to_contain_text(
                ["walk this weekend?"]
            )
        button("Profiles").click()
        p.locator("dialog textarea").fill("Brief and casual")
        button("Save changes").click()
        expect(button("Save changes")).to_be_disabled()
        p.locator("summary").filter(has_text="Local training").click()
        expect(button("Train my voice")).to_be_disabled()
        shot("synthetic-profile")
        button("Delete").click()
        button("Delete conversation").click()
        expect(p.locator(".identity")).not_to_contain_text("Ari")
        assert not any(
            c["name"] == "Ari"
            for c in p.request.get(URL + "/api/state").json()["conversations"]
        )
        pasted()
        whatsapp()
        button("Dark mode").click()
        p.set_viewport_size({"width": 390, "height": 844})
        p.wait_for_function(
            "document.querySelector('.anchored').getBoundingClientRect().bottom < document.querySelector('.writing').getBoundingClientRect().top"
        )
        shot("dark-mobile")
        assert not errors, errors
        print(
            "Import, paste, flip, WhatsApp, exclusion, re-import, correction, training gate, deletion and mobile UI passed."
        )
    except Exception:
        print(errors)
        shot("issue")
        raise
    finally:
        browser.close()
