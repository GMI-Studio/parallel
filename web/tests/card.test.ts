import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildCard,
  defaultAlias,
  describeCard,
  laneTag,
  scrubNames,
} from "../src/card";
import type { Conversation, LaneSummary, Run } from "../src/model";

test("the default alias is an initial, never a bare I", () => {
  assert.equal(defaultAlias("Cleo"), "C.");
  assert.equal(defaultAlias("  maya chen "), "M.");
  assert.equal(defaultAlias("Élodie"), "É.");
  assert.equal(defaultAlias("I"), "Someone");
  assert.equal(defaultAlias("i"), "Someone");
  assert.equal(defaultAlias("Iris"), "Someone");
  assert.equal(defaultAlias(""), "Someone");
  assert.equal(defaultAlias("+1 555 0100"), "Someone");
});

const as = (alias: string, ...names: string[]) =>
  names.map((name): [string, string] => [name, alias]);

test("names are hidden as whole words, full and first, any case", () => {
  const names = as("C.", "Cleo Park", "Sam Lee");
  assert.equal(
    scrubNames("CLEO PARK said hi to sam lee", names),
    "C. said hi to C.",
  );
  assert.equal(
    scrubNames("cleo, it's Sam. Cleo's turn", names),
    "C., it's C. C.'s turn",
  );
  assert.equal(scrubNames("wait, Cleo...", names), "wait, C....");
  assert.equal(
    scrubNames("Samantha sent a sample to Cleopatra", names),
    "Samantha sent a sample to Cleopatra",
  );
  assert.equal(scrubNames("(Sam) sam_1 2sam", as("X", "Sam")), "(X) sam_1 2sam");
});

test("names with symbols or unspaced scripts are still hidden", () => {
  assert.equal(
    scrubNames("ask Jo (work) now", as("J.", "Jo (work)")),
    "ask J. now",
  );
  assert.equal(scrubNames("明天和小美见面", as("X", "小美")), "明天和X见面");
});

test("the labels a paste uses for its sides are not names", () => {
  const text = "want me to tell you about them?";
  assert.equal(scrubNames(text, as("C.", "Me", "You", "Them", "")), text);
});

test("a handle or emoji does not leak the first name", () => {
  for (const name of ["Maya🌸", "maya_chen"])
    assert.equal(
      scrubNames("maya, is that Maya's bag?", as("M.", name)),
      "M., is that M.'s bag?",
    );
  assert.equal(
    scrubNames("ask maya_chen. Maya🌸 knows", as("M.", "maya_chen", "Maya🌸")),
    "ask M. M. knows",
  );
});

test("two people get two aliases, and a shared first name is theirs", () => {
  const people: [string, string][] = [
    ["Cleo Park", "C."],
    ["Sam Lee", "S."],
  ];
  assert.equal(
    scrubNames("Cleo said hi to Sam.", people),
    "C. said hi to S.",
  );
  assert.equal(
    scrubNames("Alex Kim, Alex Roy, alex", [
      ["Alex Kim", "A."],
      ["Alex Roy", "Me"],
    ]),
    "A., Me, A.",
  );
});

const summary = (
  over: Partial<LaneSummary> = {},
  plan: Partial<LaneSummary["plan"]> = {},
): LaneSummary => ({
  turns: 4,
  partnerQuestions: { count: 0, ids: [] },
  plan: { state: "none", label: "", ids: [], ...plan },
  selfWords: { median: 3, usual: null },
  partnerWords: { median: 3, usual: null },
  ending: { reason: "natural", by: "partner" },
  standouts: [],
  ...over,
});

test("a lane gets one tag: plan, then questions, length, ending", () => {
  const both: LaneSummary["standouts"] = ["length", "questions"];
  assert.equal(
    laneTag(
      summary({ standouts: both }, { state: "agreed", label: "tuesday" }),
    ),
    "Tuesday, agreed",
  );
  assert.equal(
    laneTag(summary({ standouts: both }, { state: "agreed" })),
    "A time was agreed",
  );
  assert.equal(
    laneTag(summary({ standouts: both }, { state: "declined" })),
    "Said no",
  );
  assert.equal(
    laneTag(summary({ standouts: both }, { state: "mentioned" })),
    "Most questions back",
  );
  assert.equal(
    laneTag(summary({ standouts: ["length"] })),
    "Longest replies back",
  );
  assert.equal(laneTag(summary({ standouts: ["turns"] })), "Wound down");
  for (const [reason, label] of [
    ["agreement", "Settled"],
    ["natural", "Wound down"],
    ["goodbye", "Said goodbye"],
    ["limit", ""],
    ["repetition", "Started repeating"],
    ["failed", "Stopped early"],
    ["stopped", "You stopped it"],
    ["unknown", ""],
  ])
    assert.equal(laneTag(summary({ ending: { reason, by: null } })), label);
  assert.equal(laneTag(undefined), "");
});

const contact = {
  id: "c",
  name: "Cleo Park",
  me: "Sam",
  fictional: false,
  messages: [
    { id: "a", speaker: "partner", text: "sam, you free?" },
    { id: "b", speaker: "self", text: "maybe, Cleo" },
  ],
} as Conversation;
const run = {
  anchorId: "a",
  topic: "",
  draft: "",
  intent: "Ask Cleo out",
  styles: ["Direct — say it.", "Tease Cleo — gently.", ""],
  calibration: { state: "calibrated", wins: 6, total: 8 },
  branches: [0, 1, 2].map((i) => ({
    status: "completed",
    messages: [
      { id: i + "-0", turn: 1, speaker: "self", text: "hey cleo" },
      { id: i + "-1", turn: 2, speaker: "partner", text: "hi Sam" },
      { id: i + "-2", turn: 2, speaker: "partner", text: "what's up" },
      { id: i + "-3", turn: 3, speaker: "self", text: "not much" },
    ],
  })),
} as Run;
const options = { hideName: true, alias: "C.", includeAnchor: true };

test("hiding names covers every string on the card and its description", () => {
  const card = buildCard(run, contact, options);
  assert.equal(card.kicker, "C. said");
  assert.equal(card.hero, "S., you free?");
  assert.equal(card.goal, "Ask C. out");
  assert.deepEqual(
    card.lanes.map((l) => l.name),
    ["Direct", "Tease C.", "Direct"],
  );
  assert.deepEqual(card.lanes[0].opener, ["hey C."]);
  assert.deepEqual(card.lanes[0].reply, ["hi S.", "what's up"]);
  assert.doesNotMatch(JSON.stringify(card) + describeCard(card), /cleo|sam/i);
  const shown = buildCard(run, contact, { ...options, hideName: false });
  assert.equal(shown.kicker, "Cleo Park said");
  assert.equal(shown.hero, "sam, you free?");
});

test("a matching initial makes your alias Me", () => {
  const card = buildCard(
    { ...run, intent: "Casey asks Cleo" },
    { ...contact, me: "Casey" },
    { ...options, alias: "c." },
  );
  assert.equal(card.goal, "Me asks c.");
});

test("a draft run credits the first lane to Me", () => {
  const card = buildCard({ ...run, draft: "hey cleo" }, contact, options);
  assert.deepEqual(
    card.lanes.map((l) => l.name),
    ["Me", "Tease C.", "Direct"],
  );
  assert.match(describeCard(card), /Me\. Opener: hey C\./);
});

test("a name is hidden before a long lane name is cut short", () => {
  const styles = ["Be as sweet as you can, Cleo", "", ""];
  const card = buildCard({ ...run, styles }, contact, options);
  assert.equal(card.lanes[0].name, "Be as sweet as you can,…");
});

test("an empty alias falls back to the initial", () => {
  const card = buildCard(run, contact, { ...options, alias: "  " });
  assert.equal(card.kicker, "C. said");
});

test("without their message the goal, topic or tagline leads", () => {
  const off = { ...options, includeAnchor: false };
  const goal = buildCard(run, contact, off);
  assert.deepEqual(
    [goal.kicker, goal.hero, goal.goal],
    ["", "Ask C. out", ""],
  );
  const topic = buildCard(
    { ...run, intent: "", topic: "Cleo's bowl" },
    contact,
    off,
  );
  assert.equal(topic.hero, "C.'s bowl");
  assert.equal(
    buildCard({ ...run, intent: "" }, contact, off).hero,
    "One text. Three ways.",
  );
  assert.equal(
    buildCard({ ...run, anchorId: "b" }, contact, options).kicker,
    "I said",
  );
});

test("only a calibrated voice earns the badge", () => {
  assert.equal(
    buildCard(run, contact, options).badge,
    "Voice test: 6 of 8 blind picks",
  );
  for (const calibration of [
    null,
    undefined,
    { ...run.calibration!, state: "tested" as const },
    { ...run.calibration!, state: "stale" as const },
  ])
    assert.equal(
      buildCard({ ...run, calibration }, contact, options).badge,
      "",
    );
});
