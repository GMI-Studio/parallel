import { useEffect, useId, useRef, useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import type { Conversation, Run } from "./model";
import { buildCard, defaultAlias, describeCard, renderCard } from "./card";
import { Modal, ErrorLine } from "./ui";
import "./share.css";

function png(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(Error("Could not make the image.")),
      "image/png",
    ),
  );
}

export function ShareCard({
  run,
  contact,
  onClose,
}: {
  run: Run;
  contact: Conversation;
  onClose: () => void;
}) {
  const [hide, setHide] = useState(!contact.fictional);
  const [alias, setAlias] = useState(() => defaultAlias(contact.name));
  const [include, setInclude] = useState(true);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const aliasId = useId();
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawn = useRef<Promise<void>>(Promise.resolve());
  const card = buildCard(run, contact, {
    hideName: hide,
    alias,
    includeAnchor: include,
  });
  const content = JSON.stringify(card);
  useEffect(() => {
    setCopied(false);
    drawn.current = renderCard(canvas.current!, JSON.parse(content));
    drawn.current.catch(() => setError("The card could not be drawn."));
  }, [content]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  const canCopy =
    typeof ClipboardItem !== "undefined" && !!navigator.clipboard?.write;

  function copy() {
    setError("");
    // Safari only allows the write during the click, so hand it the promise.
    const image = drawn.current.then(() => png(canvas.current!));
    navigator.clipboard
      .write([new ClipboardItem({ "image/png": image })])
      .then(
        () => setCopied(true),
        () => setError("Couldn’t copy the image. Download the PNG instead."),
      );
  }
  async function download() {
    setError("");
    try {
      await drawn.current;
      const url = URL.createObjectURL(await png(canvas.current!));
      const link = document.createElement("a");
      link.href = url;
      link.download = "parallel-card.png";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setError("Couldn’t save the image. Please try again.");
    }
  }

  return (
    <Modal title="Share card" onClose={onClose} extra="share-sheet">
      <div className="share-body">
        <canvas ref={canvas} role="img" aria-label={describeCard(card)} />
        <div className="share-options">
          <label className="check">
            <input
              type="checkbox"
              checked={hide}
              onChange={(e) => setHide(e.target.checked)}
            />
            <span>Hide {contact.name}’s name</span>
          </label>
          {hide && (
            <div className="field">
              <label htmlFor={aliasId}>Show as</label>
              <input
                id={aliasId}
                aria-describedby={aliasId + "-note"}
                value={alias}
                maxLength={20}
                placeholder={defaultAlias(contact.name)}
                onChange={(e) => setAlias(e.target.value)}
              />
              <small id={aliasId + "-note"}>Check the card for nicknames.</small>
            </div>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={include}
              onChange={(e) => setInclude(e.target.checked)}
            />
            <span>Include their message</span>
          </label>
          <div className="actions">
            {canCopy && (
              <button type="button" onClick={copy}>
                {copied ? <Check /> : <Copy />}
                {copied ? "Copied" : "Copy image"}
              </button>
            )}
            <button type="button" className="primary" onClick={download}>
              <Download />
              Download PNG
            </button>
          </div>
          <span className="sr-only" aria-live="polite">
            {copied ? "Image copied" : ""}
          </span>
          <ErrorLine error={error} />
        </div>
      </div>
    </Modal>
  );
}
