import type { Conversation, Run } from "./model";

export function ShareCard(_: {
  run: Run;
  contact: Conversation;
  onClose: () => void;
}) {
  return null;
}
