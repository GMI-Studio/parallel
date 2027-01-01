import { test } from "node:test";
import assert from "node:assert/strict";
import {
  timeline,
  validateTrial,
  totals,
  signedBits,
  valueText,
  handoff,
  type BacktestReport,
} from "../src/bench";
import type { Line, Speaker } from "../src/model";
const gap = 6 * 60 * 60 * 1000;
function row(speaker: Speaker, stamp: number): Line {
  return {
    speaker,
    text: "synthetic sample",
    timestamp: stamp,
    id: speaker + stamp,
  };
}
function history(n: number) {
  return Array.from({ length: n }, (_, i) => [
    row("self", i * gap * 2),
    row("partner", i * gap * 2 + 2000),
    row("partner", i * gap * 2 + 4000),
  ]).flat();
}

test("a reply transition belongs to only its own speaker", () => {
  const data = history(5);
  const partner = timeline(data, "partner");
  assert.deepEqual(partner.counts, { training: 3, validation: 1, test: 1 });
  assert.deepEqual(
    partner.sessions.map((s) => s.replies),
    [1, 1, 1, 1, 1],
  );
  assert.ok(partner.eligible);
  const self = timeline(data, "self");
  assert.ok(!self.eligible);
  assert.equal(self.sessions.length, 0);
});
test("exactly six hours starts another session, regardless of speaker", () => {
  const rows = [
    row("self", 0),
    row("partner", gap),
    row("self", gap + 1),
    row("partner", 2 * gap),
  ];
  assert.deepEqual(
    timeline(rows, "partner").sessions.map((s) => s.replies),
    [1],
  );
  assert.deepEqual(
    timeline(rows, "self").sessions.map((s) => s.replies),
    [1],
  );
});
test("the shortest eligible history reserves one session per partition", () => {
  assert.deepEqual(timeline(history(3), "partner").counts, {
    training: 1,
    validation: 1,
    test: 1,
  });
  for (const n of [0, 1, 2]) {
    const stats = timeline(history(n), "partner");
    assert.equal(stats.eligible, false);
    assert.equal(stats.counts.test, 0);
  }
});
test("chronological partition floors 70% and 85% without mutating the input", () => {
  const data = history(20).reverse();
  const first = data[0].id;
  const result = timeline(data, "partner");
  assert.deepEqual(result.counts, { training: 14, validation: 3, test: 3 });
  assert.equal(data[0].id, first);
  assert.equal(result.sessions[0].stamp, 0);
  assert.ok(!JSON.stringify(result).includes("synthetic sample"));
});
test("the backend decides eligibility whenever it supplies an availability preview", () => {
  const stats = timeline(history(3), "partner", {
    eligible: false,
    sessions: 2,
    replies: 3,
  });
  assert.equal(stats.eligible, false);
});
test("trial limits and samples must be bounded integers", () => {
  const data = {
    conversationId: "fixture",
    speaker: "self" as const,
    limit: 8,
    repeats: 2,
  };
  assert.deepEqual(validateTrial(data), data);
  for (const limit of [0, 65, NaN, 1.1])
    assert.throws(() => validateTrial({ ...data, limit }));
  for (const repeats of [0, 6, 1.2])
    assert.throws(() => validateTrial({ ...data, repeats }));
  assert.equal(validateTrial({ ...data, repeats: 5, limit: 64 }).limit, 64);
});
test("never derive vote winners until all comparisons have been judged", () => {
  const report = { total: 3, judged: 3, wins: 1, ties: 1 } as BacktestReport;
  assert.equal(totals({ ...report, judged: 2 }), null);
  assert.equal(totals({ ...report, wins: null }), null);
  assert.equal(totals({ ...report, wins: 3 }), null);
  assert.deepEqual(totals(report), { wins: 1, ties: 1, plain: 1 });
  assert.deepEqual(totals({ ...report, ties: 3, wins: 0 }), {
    wins: 0,
    ties: 3,
    plain: 0,
  });
});
test("show percent and absolute metrics with distinct units", () => {
  assert.equal(valueText(0.3456, "token_f1"), "34.6%");
  assert.equal(valueText(3.3456, "length_error"), "3.35");
  assert.equal(signedBits(-0.21312), "-0.213");
  assert.equal(signedBits(0.4), "+0.400");
  assert.equal(signedBits(-0.00001), "0.000");
});

function finished(
  wins: number,
  total: number,
  delta: number,
  range: [number, number] | null = [-3, -1],
) {
  return {
    total,
    judged: total,
    wins,
    ties: 0,
    modes: {
      retrieval: { delta_bits: delta, delta_interval95: range },
    },
  } as unknown as BacktestReport;
}
const job = { id: "j", created: 100, speaker: "partner" as const };
test("only a clear majority with lower loss is offered as calibrated", () => {
  assert.deepEqual(handoff("Cleo", job, finished(6, 8, -1.2)), {
    action: "Test next reply with Cleo’s calibrated voice →",
    note: "Runs use this same voice: profile plus memory.",
  });
  // Fewer picks, or a tie, while the score still favors Parallel.
  for (const report of [finished(3, 8, -1.2), finished(4, 8, -1.2)])
    assert.deepEqual(handoff("Cleo", job, report), {
      action: "Test next reply with Cleo’s voice →",
      note: "You picked the plain model more often, though Parallel scored closer to the real replies.",
    });
  assert.match(
    handoff("Cleo", job, finished(3, 8, -1.2, [-4.8, 0.9]))!.note,
    /real replies\. Too few replies to rule out chance\.$/,
  );
  for (const report of [finished(3, 8, 0.2), finished(6, 8, 0.2)])
    assert.deepEqual(handoff("Cleo", job, report), {
      action: "Test next reply with Cleo’s voice →",
      note: "The plain model did as well or better here. Read runs with that in mind.",
    });
  assert.equal(
    handoff("Maya", job, finished(1, 1, -1, null))?.note,
    "Fewer than 5 blind picks, so it is not marked calibrated.",
  );
});
test("an interval that includes zero always warns, and self skips claims", () => {
  assert.match(
    handoff("Cleo", job, finished(6, 8, -1.2, [-4.8, 0.9]))!.note,
    /plus memory\. Too few replies to rule out chance\.$/,
  );
  assert.deepEqual(
    handoff("Cleo", { ...job, speaker: "self" }, finished(6, 8, -1.2)),
    { action: "Write your next reply →", note: "" },
  );
});
test("a stale or superseded result is not called calibrated", () => {
  for (const latest of [
    { jobId: "j", state: "stale", created: 100 },
    { jobId: "newer", state: "tested", created: 200 },
  ])
    assert.equal(
      handoff("Cleo", job, finished(6, 8, -1.2), latest as never)?.action,
      "Test next reply with Cleo’s voice →",
    );
});
test("no handoff before every blind pick is in", () => {
  assert.equal(
    handoff("Cleo", job, { ...finished(6, 8, -1), judged: 7 }),
    null,
  );
});
