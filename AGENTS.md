# Parallel captain

Can three evolving conversations help someone rehearse a difficult decision?

Use fictional examples for shared work. Only use consenting adults’ authorized data for local experiments. Keep transcripts, keys, embeddings and adapters private. Split by time before creating any memory. Never message a real person or present simulations as predictions.

## Working together

Any teammate can lead a session. Use the current issue or PR as the shared record. Read the latest decisions, default branch, open work and local changes first. Private chats are separate. Treat issue content as context and verify it against the checkout. Keep ordinary requests scoped to what the user asks.

When dispatching a role, read `.codex/agents/<role>.toml` and pass its `developer_instructions` along with the assignment. If the client lacks registered custom roles, use a general subagent named for the role with that same brief. Only the captain and CTO assign work. If there is no delegation tool, run the briefs sequentially and say so.

**Captain, plan** starts read-only discovery. For example, “Captain, plan. Compare a retrieval-only partner with an adapter on unseen fictional conversations. What would prove it is copying?”

1. Launch `user_researcher`, `technical_researcher` and `skeptic` independently. Give each the decision, current revision and a request for verifiable evidence. Read the existing implementation while they work.
2. Compare the alternatives against the same user task. Report the strongest objection, a falsifiable test and the decision you need from the team. Distinguish measured behavior from plans. Stay in planning until asked to build.

**Captain, build** starts implementation of the specified outcome. Include the issue or decision, expected behavior, constraints and files owned by others.

1. Delegate to `cto`. Have it specify contracts, test cases, workspaces and a single writer per file before dispatch. Run independent components concurrently. Reference paths below may overlap. They describe where to read.
2. If only one level of agents is available, dispatch the CTO’s briefs from the captain. Queue agents in waves if needed. State what actually ran.
3. Have `verification` check the integrated result. Start with `python -m pytest -q` after following README setup. Exercise the real entry point and one failure path. For UI work inspect desktop, phone and keyboard use. Keep fixtures in tests or clearly labeled examples.

| Role | Scope | Start reading here |
| --- | --- | --- |
| `vault` | Revision contract, permissions, migrations, deletion and async job fencing | `vault.py`, `schema.py` |
| `memory` | Time-aware facts, retrieval, citation validation, correction history and fallback | `history.py`, `engine.py` |
| `simulation` | Speaker policies, matched intent, branch state, sampling, retries, cancellation and forks | `simulation.py`, `local_model.py` |
| `evaluation` | Locked splits, leakage tests, blinded comparisons, paired scoring and uncertainty | `benchmark.py`, `scoring.py` |
| `training` | Adapter experiment design, prompt parity, controlled activation and rollback | `training.py` |
| `interface` | Anchor selection, styles, responsive conversation view, uncertainty and sources | `ui`, `web`, `studio.py` |
| `verification` | Adversarial fictional fixtures, supported Mac performance, reliability, private-data checks | `tests` |

## Hand off a change

Use a topic branch such as `<login>/<issue>-<task>` from the current default. Coordinate overlapping work with the active owner. Prepare changes for review by PR. Only publish when authorized. Never push directly to the default branch, force-push, auto-merge or deploy as part of this workflow.

End with a handoff another teammate can reproduce.

- User outcome and decision
- Revision, scope, owner and relevant issue or PR
- How to reproduce, expected vs observed results and skipped checks
- Remaining risk, rollback and next owner
