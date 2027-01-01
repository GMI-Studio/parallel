import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

// When the clipboard is refused, select the reply so a keyboard copy still works.
function selectReply(from: HTMLElement) {
  const bubbles = from
    .closest("[data-copy-scope]")
    ?.querySelectorAll('[data-turn="1"] .bubble');
  if (!bubbles?.length) return;
  const range = document.createRange();
  range.setStartBefore(bubbles[0]);
  range.setEndAfter(bubbles[bubbles.length - 1]);
  getSelection()?.removeAllRanges();
  getSelection()?.addRange(range);
}

export function CopyReply({ text }: { text: string }) {
  const [state, setState] = useState<"ready" | "copied" | "manual">("ready");
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (state !== "copied") return;
    const timer = setTimeout(() => setState("ready"), 1600);
    return () => clearTimeout(timer);
  }, [state]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      selectReply(button.current!);
      setState("manual");
    }
  }
  return (
    <button ref={button} type="button" className="turn-copy" onClick={copy}>
      {state === "copied" ? <Check /> : <Copy />}
      <span aria-live="polite">
        {state === "copied"
          ? "Copied"
          : state === "manual"
            ? "Press ⌘C to copy"
            : "Copy reply"}
      </span>
    </button>
  );
}
