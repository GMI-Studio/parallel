"""Chat text without a JSON export: WhatsApp .txt, WhatsApp copy, `Name: text`, bare lines.

Returns the same thread shape as history.parse_archive plus four facts about the
source: source, dated, labelled, suggestedSelf. Nothing is written or fetched.
"""

import re
import time
from collections import Counter
from datetime import datetime

from history import MAX_MESSAGES, MAX_TEXT, _key, _text

MAX_PASTE = 1_000_000
STEP = 42_000  # inside history._BURST, so undated bubbles stay one burst
ME = {"me", "you", "myself"}
_MARKS = dict.fromkeys(
    map(
        ord,
        "\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069\ufeff",
    )
)
_D = r"(?P<d>\d{1,4}[./-]\d{1,2}[./-]\d{1,4})"
_T = r"(?P<t>\d{1,2}[:.]\d{2}(?:[:.]\d{2})?)\s*(?P<ap>[ap]\.?\s?m\.?)?"
_STAMPS = [
    re.compile(rf"^\[{_D},?\s+{_T}\]\s*(?P<rest>.*)$", re.I),  # iOS export
    re.compile(rf"^{_D},?\s+{_T}\s+[-–]\s+(?P<rest>.*)$", re.I),  # Android export
    re.compile(rf"^\[{_T},\s*{_D}\]\s*(?P<rest>.*)$", re.I),  # WhatsApp Web copy
]
_SENDER = re.compile(r"^(?P<name>[^:]{1,80}):(?:\s(?P<text>.*)|$)", re.S)
_LABEL = re.compile(r"^\s*(?P<name>[^\s:\d][^:]{0,39}?)\s*:\s+(?P<text>\S.*)$")
_CHROME = re.compile(
    r"^(?:delivered|(?:read|seen|today|yesterday)\s+(?:at\s+)?\d{1,2}[:.]\d{2}.*)$",
    re.I,
)
_MEDIA = re.compile(
    r"^<?(?:attached: .*|(?:(?P<k>image|video|audio|sticker|gif|document|media|contact card) omitted))>?$",
    re.I,
)
_GONE = re.compile(r"^(?:this message was deleted|you deleted this message)\.?$", re.I)
_SYSTEM = re.compile(
    r"^messages(?: and calls)? are end-to-end encrypted\.?", re.I
)


def _stamp(line):
    return next((m for p in _STAMPS if (m := p.match(line))), None)


def is_whatsapp(text):
    """An iOS export starts with '[' exactly like JSON, so look at the stamp, not the first byte."""
    head = [
        s for line in text.translate(_MARKS).splitlines()[:40] if (s := line.strip())
    ]
    return any(_stamp(line) for line in head)


def _parts(date):
    return [int(x) for x in re.split(r"[./-]", date)]


def _order(rows):
    """Day or month first? Impossible dates decide, then file order, then the clock style."""
    dates = [_parts(r["d"]) for r in rows]
    if dates[0][0] > 31:
        return "ymd"
    if any(a > 12 for a, _, _ in dates):
        return "dmy"
    if any(b > 12 for _, b, _ in dates):
        return "mdy"

    def backwards(i, j):
        seq = [(c, (a, b)[i], (a, b)[j]) for a, b, c in dates]
        return sum(y < x for x, y in zip(seq, seq[1:], strict=False))

    dmy, mdy = backwards(1, 0), backwards(0, 1)
    if dmy != mdy:
        return "dmy" if dmy < mdy else "mdy"
    return "mdy" if any(r["ap"] for r in rows) else "dmy"


def _when(row, order):
    a, b, c = _parts(row["d"])
    y, m, d = dict(ymd=(a, b, c), dmy=(c, b, a), mdy=(c, a, b))[order]
    clock = [int(x) for x in re.split(r"[:.]", row["t"])]
    hour = clock[0]
    if row["ap"]:
        hour = hour % 12 + (12 if row["ap"].lower().startswith("p") else 0)
    sec = clock[2] if len(clock) > 2 else 0
    return int(
        datetime(
            y + 2000 if y < 100 else y, m, d, hour, clock[1], sec
        ).timestamp()
        * 1000
    )


def _whatsapp(lines):
    rows = []
    open_row = None
    for line in lines:
        if hit := _stamp(line):
            who = _SENDER.match(hit["rest"])
            open_row = None
            if who:  # no sender means an encryption or call notice
                body = who["text"] or ""
                if _SYSTEM.match(body.strip()):
                    continue
                open_row = dict(
                    d=hit["d"],
                    t=hit["t"],
                    ap=hit["ap"],
                    sender=who["name"].strip(),
                    text=body,
                )
                rows.append(open_row)
        elif open_row:
            open_row["text"] += "\n" + line
    if not rows:
        raise ValueError("No messages found in that export.")
    order = _order(rows)
    try:
        return [(r["sender"], _when(r, order), r["text"]) for r in rows]
    except (ValueError, OverflowError, OSError):
        raise ValueError("Those dates could not be read.") from None


def _labelled(lines):
    found = Counter(
        m["name"].casefold() for line in lines if (m := _LABEL.match(line))
    )
    top = [name for name, _ in found.most_common(2)]
    used = [line for line in lines if line.strip()]
    if (
        len(top) < 2
        or not (m := _LABEL.match(used[0]))
        or m["name"].casefold() not in top
    ):
        return None
    third = found.most_common(3)[2:]
    if third and third[0][1] >= 3 and third[0][1] * 5 >= sum(found.values()):
        raise ValueError(
            "That looks like a group chat. Paste a chat between two people."
        )
    rows = []
    for line in used:
        m = _LABEL.match(line)
        if m and m["name"].casefold() in top:
            rows.append([m["name"].strip(), m["text"]])
        else:
            rows[-1][1] += "\n" + line.strip()
    spelled = {}
    for row in rows:
        row[0] = spelled.setdefault(row[0].casefold(), row[0])
    return rows


def _bare(text):
    """Nobody is named. Alternate, ending on them, and let the review step fix sides."""
    blocks = (
        re.split(r"\n\s*\n", text)
        if re.search(r"\n\s*\n", text)
        else text.split("\n")
    )
    blocks = [b.strip() for b in blocks if b.strip()]
    return [
        ["Me" if (len(blocks) - i) % 2 == 0 else "Them", b]
        for i, b in enumerate(blocks)
    ]


def parse_chat(text, *, pasted):
    if not isinstance(text, str) or not text.strip():
        raise ValueError("Paste at least two messages.")
    if pasted and len(text) > MAX_PASTE:
        raise ValueError(
            "Paste up to one million characters, or upload the export."
        )
    text = (
        text.translate(_MARKS)
        .replace("\u202f", " ")
        .replace("\xa0", " ")
        .replace("\r\n", "\n")
    )
    lines = [
        line for line in text.split("\n") if not _CHROME.match(line.strip())
    ]
    dated, labelled = is_whatsapp(text), True
    if dated:
        rows = _whatsapp(lines)
    else:
        named = _labelled(lines)
        labelled = named is not None
        named = named or _bare("\n".join(lines))
        end = int(time.time() * 1000)
        rows = [
            (who, end - (len(named) - 1 - i) * STEP, body)
            for i, (who, body) in enumerate(named)
        ]
    people = list(dict.fromkeys(_text(r[0]) for r in rows))
    if len(people) != 2:
        raise ValueError(
            "Choose a chat between two people, with messages from both."
        )
    if len(rows) > MAX_MESSAGES:
        raise ValueError("Select no more than 100,000 messages.")
    # An export keeps its identity by speakers. A paste is identified by its content.
    key = (
        _key("whatsapp", sorted(people))
        if dated and not pasted
        else _key("paste", [" ".join(r[2].split()) for r in rows])
    )
    counts = Counter()
    messages = []
    for who, stamp, body in rows:
        body = re.sub(r"\s*<This message was edited>\s*$", "", body).strip()
        media = None
        if hit := _MEDIA.match(body):
            media = (hit["k"] or "file").lower().replace("image", "photo")
            body = "[" + media.capitalize() + "]"
        elif _GONE.match(body) or not body:
            media, body = "unavailable", "[Unavailable]"
        body = _text(body, MAX_TEXT)
        mark = _key(key, who if dated else "", stamp if dated else 0, body)
        msg = dict(
            id=_key(mark, counts[mark]), sender=who, timestamp=stamp, text=body
        )
        counts[mark] += 1
        if media:
            msg["attachmentType"] = media
        messages.append(msg)
    me = next((p for p in people if p.casefold() in ME), "")
    other = next((p for p in people if p != me), people[0])
    return dict(
        key=key,
        name=other if me else ", ".join(people),
        participants=people,
        messages=messages,
        source="whatsapp" if dated else "paste",
        dated=dated,
        labelled=labelled,
        suggestedSelf=me,
    )
