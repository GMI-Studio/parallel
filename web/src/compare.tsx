import { ChevronDown } from "lucide-react";
import {
  evidence,
  turnGroups,
  type Conversation,
  type Line,
  type Run,
} from "./model";
import {
  buildVerdict,
  endingLabel,
  laneName,
  planText,
  standoutLine,
  wordsText,
} from "./verdict";
import { Modal } from "./ui";
import { Bubbles } from "./history";
import { Motif } from "./motif";
import { CopyReply } from "./copy";

type Row = { label: string; value: string | number; lead?: boolean };

// Older or unfinished runs have no summary; show only what the transcript says.
function signals(run: Run, i: number, name: string): Row[] {
  const branch = run.branches[i],
    summary = run.summary?.[i];
  if (!summary) {
    const ending =
      { failed: "failed", cancelled: "stopped" }[branch.status] ??
      branch.stopReason;
    return [
      {
        label: "Turns",
        value: (turnGroups(branch).at(-1)?.turn ?? 0) + " of " + run.turns,
      },
      ...(ending ? [{ label: "Ending", value: endingLabel(ending) }] : []),
    ];
  }
  const leads = (key: "turns" | "questions" | "plan" | "length") =>
    summary.standouts.includes(key);
  return [
    {
      label: "Turns",
      value: summary.turns + " of " + run.turns,
      lead: leads("turns"),
    },
    {
      label: name + "’s questions",
      value: summary.partnerQuestions.count,
      lead: leads("questions"),
    },
    { label: "Plan", value: planText(summary.plan), lead: leads("plan") },
    {
      label: name + "’s replies",
      value: wordsText(summary.partnerWords),
      lead: leads("length"),
    },
    { label: "Your texts", value: wordsText(summary.selfWords) },
    { label: "Ending", value: endingLabel(summary.ending.reason) },
  ];
}

function Moments({
  run,
  index,
  jump,
}: {
  run: Run;
  index: number;
  jump: (i: number, m: Line) => void;
}) {
  const notes = run.comparison?.filter((c) => c.branch === index) ?? [];
  const seen = new Set<string>();
  return (
    <details className="fold moments">
      <summary>
        Moments <ChevronDown />
      </summary>
      {notes.map((note, j) => (
        <div key={j}>
          <p>{note.text}</p>
          {evidence(run.branches[index], note.ids || [])
            .filter((m) => {
              if (seen.has(m.id)) return false;
              seen.add(m.id);
              return true;
            })
            .map((m) => (
              <button
                type="button"
                key={m.id}
                className="quote"
                onClick={() => jump(index, m)}
              >
                <span>Turn {m.turn} ↗</span>
                {m.text}
              </button>
            ))}
        </div>
      ))}
      {!notes.length && <p>No review available.</p>}
    </details>
  );
}

export function Compare({
  run,
  contact,
  parent,
  working,
  shareReady,
  onClose,
  onJump,
  onRunAgain,
  onShare,
}: {
  run: Run;
  contact: Conversation;
  parent?: Run;
  working: boolean;
  shareReady: boolean;
  onClose: () => void;
  onJump: (i: number, m: Line) => void;
  onRunAgain: () => void;
  onShare: () => void;
}) {
  const verdict = buildVerdict(run, contact.name);
  const hasStandout =
    run.summary?.some((s) => !!standoutLine(s, run.intent)) ?? false;
  return (
    <Modal title="Compare" extra="verdict" onClose={onClose}>
      {verdict && <p className="verdict-line">{verdict}</p>}
      <small>
        One simulated run per lane. A second run can land differently.
      </small>
      <div className={"verdict-grid" + (hasStandout ? "" : " no-standout")}>
        {run.branches.map((branch, i) => {
          const name = laneName(run, i);
          const opener = branch.messages.filter(
            (m, j) => (m.turn ?? j + 1) === 1,
          );
          const summary = run.summary?.[i];
          return (
            <section className="verdict-lane" aria-label={name} key={i}>
              <h3>
                <Motif i={i} />
                {name}
              </h3>
              {hasStandout && (
                <div className={"standout ink" + i}>
                  {summary && standoutLine(summary, run.intent)}
                </div>
              )}
              <div className="verdict-opener" data-copy-scope>
                <div data-turn="1">
                  {opener.map((m) => (
                    <Bubbles key={m.id} text={m.text} />
                  ))}
                </div>
                {opener.length ? (
                  <CopyReply text={opener.map((m) => m.text).join("\n")} />
                ) : (
                  <small>No reply yet.</small>
                )}
              </div>
              <dl className="signals">
                {signals(run, i, contact.name).map((row) => (
                  <div
                    key={row.label}
                    className={"signal" + (row.lead ? " lead ink" + i : "")}
                  >
                    <dt>{row.label}</dt>
                    <dd>
                      {row.value}
                      {row.lead && <span className="sr-only">, stands out</span>}
                    </dd>
                  </div>
                ))}
              </dl>
              <Moments run={run} index={i} jump={onJump} />
            </section>
          );
        })}
      </div>
      {run.fork && parent && (
        <div className="pair">
          <h3>After turn {run.fork.through}</h3>
          <div className="split">
            <strong>Original</strong>
            <strong>New path</strong>
          </div>
          {Array.from(
            {
              length: Math.max(
                0,
                Math.max(
                  turnGroups(parent.branches[run.fork.branch]).length,
                  turnGroups(run.branches[run.fork.branch]).length,
                ) - run.fork.through,
              ),
            },
            (_, j) => {
              const n = j + run.fork!.through,
                i = run.fork!.branch;
              return (
                <div className="split" key={n}>
                  <span>{turnGroups(parent.branches[i])[n]?.text || "—"}</span>
                  <span>{turnGroups(run.branches[i])[n]?.text || "—"}</span>
                </div>
              );
            },
          )}
        </div>
      )}
      <div className="verdict-foot">
        <small>Counted from the transcripts.</small>
        <button type="button" disabled={working} onClick={onRunAgain}>
          Run again
        </button>
        <button
          type="button"
          className="primary"
          disabled={!shareReady}
          title={shareReady ? undefined : "Retry the stopped lane first"}
          onClick={onShare}
        >
          Share card
        </button>
      </div>
    </Modal>
  );
}
