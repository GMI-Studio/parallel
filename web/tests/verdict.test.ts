import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildVerdict,
  endingLabel,
  planText,
  rerunInput,
  standoutLine,
  wordsText,
} from "../src/verdict";
import type { LaneSummary, Run, Standout } from "../src/model";

const lane = (
  state: LaneSummary["plan"]["state"] = "none",
  standouts: Standout[] = [],
): LaneSummary => ({
  turns: 6,
  partnerQuestions: { count: 1, ids: [] },
  plan: { state, label: state === "none" ? "" : "tuesday", ids: [] },
  selfWords: { median: 4, usual: 3 },
  partnerWords: { median: 4, usual: 4 },
  ending: { reason: "natural", by: "partner" },
  standouts,
});
function run(
  summary?: LaneSummary[],
  extra: Partial<Run> = {},
  statuses = ["completed", "completed", "completed"],
): Run {
  return {
    id: "r",
    conversationId: "cleo",
    anchorId: "a",
    topic: "",
    draft: "",
    turns: 12,
    styles: [
      "Nonchalant — relaxed",
      "Kind & Outgoing — warm",
      "Direct — plain",
    ],
    status: "completed",
    comparison: [],
    branches: statuses.map((status) => ({ status, messages: [] })),
    summary,
    ...extra,
  };
}
const said: string[] = [];
function verdict(value: Run) {
  const text = buildVerdict(value, "Cleo");
  said.push(text);
  return text;
}

test("a failed lane asks for a retry before anything is compared", () => {
  assert.equal(
    verdict(run(undefined, {}, ["completed", "completed", "failed"])),
    "Retry Direct to compare all three.",
  );
  assert.equal(
    verdict(run(undefined, {}, ["failed", "completed", "failed"])),
    "Retry Nonchalant and Direct to compare all three.",
  );
  assert.equal(
    verdict(run(undefined, {}, ["failed", "failed", "failed"])),
    "Retry all three to compare them.",
  );
});
test("a stopped lane cannot be retried, so it asks for a new run", () => {
  for (const status of ["cancelled", "interrupted"])
    assert.equal(
      verdict(run([], {}, ["completed", status, "completed"])),
      "Run again to compare all three.",
    );
});
test("one, two or three agreed times are reported", () => {
  assert.equal(
    verdict(run([lane(), lane(), lane("agreed", ["plan"])])),
    "Only Direct got a time agreed.",
  );
  assert.equal(
    verdict(run([lane("agreed"), lane(), lane("agreed")])),
    "Nonchalant and Direct both got a time agreed.",
  );
  assert.equal(
    verdict(run([lane("agreed"), lane("agreed"), lane("agreed")])),
    "All three got a time agreed.",
  );
});
test("question and length standouts name their lane", () => {
  assert.equal(
    verdict(run([lane(), lane("none", ["questions"]), lane()])),
    "Kind & Outgoing drew the most questions.",
  );
  assert.equal(
    verdict(run([lane("none", ["length"]), lane(), lane()])),
    "Cleo wrote the most back to Nonchalant.",
  );
});
test("nothing unique says so, including a lead in turns alone", () => {
  for (const summary of [
    [lane(), lane(), lane()],
    [lane("mentioned"), lane("declined", ["turns"]), lane()],
  ])
    assert.equal(verdict(run(summary)), "No lane clearly stood out.");
});
const all = [
  lane("none", ["length"]),
  lane("none", ["questions"]),
  lane("agreed", ["plan"]),
];
test("the goal decides which two sentences lead", () => {
  const agreed = "Only Direct got a time agreed.";
  const questions = "Kind & Outgoing drew the most questions.";
  const length = "Cleo wrote the most back to Nonchalant.";
  assert.equal(verdict(run(all)), `${agreed} ${questions}`);
  assert.equal(
    verdict(run(all, { intent: "Ask them out" })),
    `${agreed} ${questions}`,
  );
  assert.equal(
    verdict(run(all, { intent: "Keep the banter going" })),
    `${questions} ${agreed}`,
  );
  assert.equal(
    verdict(run(all, { intent: "Recover a dry text" })),
    `${length} ${agreed}`,
  );
});
test("a run without a summary makes no claim", () => {
  assert.equal(verdict(run()), "");
});
test("a forked or drafted first lane keeps its own name", () => {
  const summary = [lane("agreed"), lane(), lane()];
  assert.equal(
    verdict(run(summary, { draft: "hi" })),
    "Only Me got a time agreed.",
  );
});
test("every ending and plan has a plain label", () => {
  const endings = {
    agreement: "Settled",
    natural: "Wound down",
    goodbye: "Said goodbye",
    limit: "Reached the turn limit",
    repetition: "Started repeating",
    failed: "Stopped early",
    stopped: "You stopped it",
  };
  for (const [reason, label] of Object.entries(endings)) {
    assert.equal(endingLabel(reason), label);
    said.push(label);
  }
  assert.equal(endingLabel(undefined), "—");
  const plans = [
    ["agreed", "Tuesday, agreed"],
    ["mentioned", "Tuesday came up"],
    ["declined", "Said no"],
    ["none", "None"],
  ] as const;
  for (const [state, text] of plans) {
    assert.equal(planText(lane(state).plan), text);
    said.push(text);
  }
});
test("word counts round and drop a missing baseline", () => {
  assert.equal(wordsText({ median: 5.5, usual: 3.4 }), "6 words · usually 3");
  assert.equal(wordsText({ median: 1, usual: null }), "1 word");
  assert.equal(wordsText({ median: null, usual: 4 }), "—");
});
test("the standout line follows the goal too", () => {
  const both = lane("agreed", ["plan", "questions", "length", "turns"]);
  assert.equal(standoutLine(both), "Only lane with a time agreed");
  assert.equal(
    standoutLine(both, "Keep the banter going"),
    "Most questions back",
  );
  assert.equal(
    standoutLine(both, "Recover a dry text"),
    "Longest replies back",
  );
  assert.equal(
    standoutLine(lane("none", ["turns"])),
    "Longest conversation",
  );
  assert.equal(standoutLine(lane()), "");
  for (const goal of [
    "",
    "Keep the banter going",
    "Recover a dry text",
  ])
    said.push(standoutLine(both, goal));
});
test("running again posts only the accepted fields", () => {
  const body = rerunInput(
    run([], { calibration: null, error: "x", fork: undefined }),
  );
  assert.deepEqual(Object.keys(body).sort(), [
    "anchorId",
    "conversationId",
    "draft",
    "intent",
    "styles",
    "topic",
    "turns",
  ]);
  assert.equal(body.intent, "");
});
// Runs last: it reads everything the tests above produced.
test("no wording scores lanes or guesses at feelings", () => {
  assert.ok(said.length > 20);
  for (const text of said)
    assert.doesNotMatch(
      text,
      /\b(best|winner|won|likes|interested|chance|score)\b|%/i,
    );
});
