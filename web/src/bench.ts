import type {
  Calibration,
  Conversation,
  Job,
  Line,
  Review,
  Speaker,
} from "./model";

export type Snapshot = {
  bits_per_token?: number;
  scored_tokens?: number;
  scored_situations?: number;
  better_than_base?: number;
  delta_bits?: number;
  delta_interval95?: [number, number] | null;
  truncated_replies?: number;
  samples: number;
  situations: number;
  length_error: number;
  token_f1: number;
  question_match: number;
  copy_rate: number;
  repeated_trigrams: number;
  empty_rate: number;
  word_count: number;
};
export type BacktestReport = {
  modes: Record<"base" | "profile" | "retrieval", Snapshot>;
  experiment: {
    train_sessions?: number;
    validation_sessions?: number;
    test_sessions?: number;
    train_count?: number;
    validation_count?: number;
    holdout_count?: number;
    memory?: string;
  };
  judged: number;
  total: number;
  wins: number | null;
  lower95: number | null;
  ties: number;
  repeats: number;
  reason: string;
  promote: false;
};
export type BacktestJob = Omit<Job, "report"> & {
  kind: "backtest";
  conversationId: string;
  created: number;
  repeats: number;
  limit: number;
  report?: BacktestReport;
};
export type Ballot = Omit<Review, "report"> & { report: BacktestReport };
export type Trial = {
  conversationId: string;
  speaker: Speaker;
  limit: number;
  repeats: number;
};
export type SessionSpan = {
  start: number;
  replies: number;
  count: number;
  stamp: number;
};
export type Part = "training" | "validation" | "test";
export const names = {
  training: "Memory",
  validation: "Validation",
  test: "Test",
};
export const stages: Record<string, string> = {
  memory: "Preparing memory",
  base: "Plain model",
  profile: "Voice profile",
  retrieval: "Profile + memory",
};

// Mirror the chronological cut in training.split. The server alone reads test
// replies for scoring and deduplicates repeated historical contexts.
export function timeline(
  messages: Line[],
  speaker: Speaker,
  server?: NonNullable<Conversation["backtests"]>[Speaker],
) {
  const spans: SessionSpan[] = [];
  const rows = messages.every(
    (m, i) => !i || (m.timestamp ?? 0) >= (messages[i - 1].timestamp ?? 0),
  )
    ? messages
    : [...messages].sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0));
  rows.forEach((line, i) => {
    const stamp = line.timestamp ?? 0;
    if (!i || stamp - (rows[i - 1].timestamp ?? 0) >= 21600000)
      spans.push({ start: i, stamp, count: 0, replies: 0 });
    const s = spans.at(-1)!;
    if (
      i > s.start &&
      line.speaker === speaker &&
      rows[i - 1].speaker !== speaker
    )
      s.replies++;
    s.count++;
  });
  const sessions = spans.filter((s) => s.replies > 0);
  const n = sessions.length;
  const a =
    n >= 3 ? Math.min(n - 2, Math.max(1, Math.floor((70 * n) / 100))) : 0;
  const b =
    n >= 3 ? Math.min(n - 1, Math.max(a + 1, Math.floor((85 * n) / 100))) : 0;
  const counts = {
    training: server?.train_sessions ?? a,
    validation: server?.validation_sessions ?? b - a,
    test: server?.test_sessions ?? (n >= 3 ? n - b : 0),
  };
  return { sessions, counts, eligible: server?.eligible ?? n >= 3 };
}

export function validateTrial(trial: Trial) {
  if (!trial.conversationId || !["self", "partner"].includes(trial.speaker))
    throw Error("Choose a conversation and speaker.");
  for (const [key, max] of [
    ["limit", 64],
    ["repeats", 5],
  ] as const) {
    if (!Number.isInteger(trial[key]) || trial[key] < 1 || trial[key] > max)
      throw Error(
        key === "repeats" ? "Use 1–5 repeats." : "Choose a limit from 1 to 64.",
      );
  }
  return trial;
}
export function signedBits(n: number) {
  const rounded = Number(n.toFixed(3));
  return (rounded > 0 ? "+" : "") + rounded.toFixed(3);
}

export function totals(report: BacktestReport) {
  if (!report.total || report.judged !== report.total || report.wins === null)
    return null;
  const { wins, ties, total } = report;
  if (wins < 0 || ties < 0 || wins + ties > total) return null;
  return { wins, ties, plain: total - wins - ties };
}

export const metrics = [
  {
    key: "token_f1",
    label: "Word overlap",
    higher: true,
    help: "F1 score for shared words, including repeated words.",
  },
  {
    key: "question_match",
    label: "Question match",
    higher: true,
    help: "Both replies use a question mark, or both omit it.",
  },
  {
    key: "length_error",
    label: "Length error",
    higher: false,
    help: "Mean difference in word count, ignoring direction.",
  },
  {
    key: "copy_rate",
    label: "Copied text",
    higher: false,
    help: "Exact matches of four or more words, or eight-word passages from memory.",
  },
  {
    key: "repeated_trigrams",
    label: "Repetition",
    higher: false,
    help: "Share of three-word phrases that repeat in a generated reply.",
  },
  {
    key: "empty_rate",
    label: "Empty replies",
    higher: false,
    help: "Share of attempts without a generated reply.",
  },
] as const;
export function valueText(value: number, key: (typeof metrics)[number]["key"]) {
  return key === "length_error"
    ? Number(value.toFixed(2)).toString()
    : Number((value * 100).toFixed(1)) + "%";
}

/** What the finished test means for the next run. Never claims more than it showed. */
export function handoff(
  name: string,
  job: { id: string; created: number; speaker: Speaker },
  report: BacktestReport,
  latest?: Calibration | null,
) {
  const votes = totals(report);
  if (!votes) return null;
  const scores = report.modes.retrieval;
  const range = scores.delta_interval95;
  const line = (action: string, ...notes: string[]) => ({
    action,
    note: [
      ...notes,
      range && range[0] <= 0 && range[1] >= 0
        ? "Too few replies to rule out chance."
        : "",
    ]
      .filter(Boolean)
      .join(" "),
  });
  if (job.speaker === "self") return line("Write your next reply →");
  const plain = `Test next reply with ${name}’s voice →`;
  if (
    latest &&
    (latest.jobId === job.id
      ? latest.state === "stale"
      : latest.created > job.created)
  )
    return line(plain, "The chat or voice test has changed since this result.");
  const delta = scores.delta_bits;
  if (votes.wins <= votes.plain && delta != null && delta < 0)
    return line(
      plain,
      "You picked the plain model more often, though Parallel scored closer to the real replies.",
    );
  if (votes.wins <= votes.plain || (delta != null && delta >= 0))
    return line(
      plain,
      "The plain model did as well or better here. Read runs with that in mind.",
    );
  if (delta == null) return line(plain);
  if (report.total < 5)
    return line(
      plain,
      "Fewer than 5 blind picks, so it is not marked calibrated.",
    );
  return line(
    `Test next reply with ${name}’s calibrated voice →`,
    "Runs use this same voice: profile plus memory.",
  );
}
