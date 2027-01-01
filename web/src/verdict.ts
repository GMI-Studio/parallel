// Everything here is counted from the transcripts. It never guesses how anyone
// feels or what they will do.
import { LANES, type LaneSummary, type Run, type Words } from "./model";
import { unpack } from "./voice";

export function caption(style: string, i: number) {
  const raw = unpack(style)
    .description.split(/\s+[—–-]\s+/)[0]
    .trim();
  return raw ? (raw.length > 25 ? raw.slice(0, 23) + "…" : raw) : LANES[i];
}

export function laneName(run: Run, i: number) {
  if (run.fork?.branch !== i && i === 0 && run.draft) return "Me";
  return caption(run.styles[i] || "", i);
}

const ENDINGS: Record<string, string> = {
  agreement: "Settled",
  natural: "Wound down",
  goodbye: "Said goodbye",
  limit: "Reached the turn limit",
  repetition: "Started repeating",
  failed: "Stopped early",
  stopped: "You stopped it",
};
export function endingLabel(reason?: string) {
  return ENDINGS[reason ?? ""] ?? "—";
}

export function planText({ state, label }: LaneSummary["plan"]) {
  const time = label.slice(0, 1).toUpperCase() + label.slice(1);
  if (state === "agreed") return time ? time + ", agreed" : "Agreed";
  if (state === "mentioned") return time ? time + " came up" : "A time came up";
  return state === "declined" ? "Said no" : "None";
}

export function wordsText({ median, usual }: Words) {
  if (median === null) return "—";
  const n = Math.round(median);
  return (
    n +
    (n === 1 ? " word" : " words") +
    (usual === null ? "" : " · usually " + Math.round(usual))
  );
}

type Signal = "plan" | "questions" | "length";
export function priorities(goal?: string): Signal[] {
  const aim = goal?.trim().toLowerCase();
  if (aim === "keep the banter going") return ["questions", "plan", "length"];
  if (aim === "recover a dry text") return ["length", "plan", "questions"];
  return ["plan", "questions", "length"];
}

const TAGS = {
  plan: "Only lane with a time agreed",
  questions: "Most questions back",
  length: "Longest replies back",
  turns: "Longest conversation",
};
export function standoutLine(summary: LaneSummary, goal?: string) {
  const first = [...priorities(goal), "turns" as const].find((key) =>
    summary.standouts.includes(key),
  );
  return first ? TAGS[first] : "";
}

const pair = (names: string[]) => names.join(" and ");

/** At most two sentences. Empty when there is nothing counted to report. */
export function buildVerdict(run: Run, contactName: string) {
  const name = (i: number) => laneName(run, i);
  const failed = run.branches.flatMap((b, i) =>
    b.status === "failed" ? [name(i)] : [],
  );
  if (failed.length === 3) return "Retry all three to compare them.";
  if (failed.length) return `Retry ${pair(failed)} to compare all three.`;
  // Only failed lanes can be retried; a stopped one needs a new run.
  if (run.branches.some((b) => b.status !== "completed"))
    return "Run again to compare all three.";
  const summary = run.summary;
  if (!summary) return "";
  const leader = (key: Signal) =>
    summary.findIndex((s) => s.standouts.includes(key));
  const sentences: Record<Signal, () => string> = {
    plan() {
      const agreed = summary.flatMap((s, i) =>
        s.plan.state === "agreed" ? [name(i)] : [],
      );
      if (!agreed.length) return "";
      if (agreed.length === 1) return `Only ${agreed[0]} got a time agreed.`;
      return agreed.length === 2
        ? `${pair(agreed)} both got a time agreed.`
        : "All three got a time agreed.";
    },
    questions() {
      const i = leader("questions");
      return i < 0 ? "" : `${name(i)} drew the most questions.`;
    },
    length() {
      const i = leader("length");
      return i < 0 ? "" : `${contactName} wrote the most back to ${name(i)}.`;
    },
  };
  return (
    priorities(run.intent)
      .map((key) => sentences[key]())
      .filter(Boolean)
      .slice(0, 2)
      .join(" ") || "No lane clearly stood out."
  );
}

/** The run request rejects unknown fields, so copy only what it accepts. */
export function rerunInput(run: Run) {
  const { conversationId, anchorId, topic, draft, styles, turns } = run;
  return {
    conversationId,
    anchorId,
    topic,
    draft,
    intent: run.intent ?? "",
    styles,
    turns,
  };
}
