import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileUp,
  Search,
  LockKeyhole,
  Trash2,
  Undo2,
} from "lucide-react";
import {
  api,
  asError,
  key,
  type Preview,
  type Thread,
  type Candidate,
  when,
} from "./model";
import { Modal, Busy, ErrorLine } from "./ui";
import { Indicator } from "./indicator";
import "./importer.css";

const PAGE = 40;
const TABS = [
  ["paste", "Paste chat"],
  ["upload", "Upload file"],
] as const;

function updateSet(old: Set<string>, id: string) {
  const n = new Set(old);
  if (n.has(id)) n.delete(id);
  else n.add(id);
  return n;
}
// The other person's name, unless the paste only calls them something like "Me".
function otherName(thread: Thread, self: string) {
  const other = thread.participants.find((p) => p !== self) ?? "";
  return /^(me|you|myself|them)$/i.test(other) ? "" : other.slice(0, 80);
}

export function Importer({
  close,
  done,
  persistent,
}: {
  close: () => void;
  done: (id: string) => void;
  persistent: boolean;
}) {
  const [tab, setTab] = useState<"paste" | "upload">("paste");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<Preview>();
  const [thread, setThread] = useState<Thread>();
  const [messages, setMessages] = useState<Candidate[]>([]);
  const [self, setSelf] = useState("");
  const [name, setName] = useState("");
  const [exclude, setExclude] = useState<Set<string>>(() => new Set());
  const [flipped, setFlipped] = useState<Set<string>>(() => new Set());
  const [consent, setConsent] = useState(false);
  const [train, setTrain] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const previewPath = useRef("");
  const paste = useRef<HTMLTextAreaElement>(null);
  async function release() {
    const path = previewPath.current;
    previewPath.current = "";
    if (path) await api(path, "DELETE").catch(() => {});
  }
  useEffect(
    () => () => {
      void release();
    },
    [],
  );
  // Runs after the dialog opens, and again when returning to the first step.
  useEffect(() => {
    if (!preview) paste.current?.focus();
  }, [preview]);
  async function run(task: () => Promise<void>) {
    try {
      setPending(true);
      setError("");
      await task();
    } catch (e) {
      setError(asError(e));
    } finally {
      setPending(false);
    }
  }
  function reset() {
    setQuery("");
    setPage(0);
    setError("");
    setSelf("");
    setName("");
    setExclude(new Set());
    setFlipped(new Set());
    setTrain(false);
    setMessages([]);
    setThread(undefined);
  }
  async function startOver() {
    await release();
    reset();
    setPreview(undefined);
    setConsent(false);
  }
  async function load() {
    if (!consent) return;
    let result: Preview;
    if (tab === "paste") {
      if (!text.trim()) return;
      if (text.length > 1_000_000)
        throw Error(
          "Paste up to one million characters, or upload the export.",
        );
      result = await api<Preview>("/api/imports/paste", "POST", { text });
    } else {
      if (!file) return;
      if (file.size > 32 * 1024 * 1024)
        throw Error("Choose a file under 32 MiB.");
      const data = new FormData();
      data.set("file", file);
      result = await api<Preview>("/api/imports/preview", "POST", data);
    }
    previewPath.current = "/api/imports/" + key(result.key);
    const [only, more] = result.threads;
    if (only && !more && only.participants.length === 2)
      await open(only, result.key);
    setPreview(result);
  }
  async function open(t: Thread, previewKey: string) {
    const list = await api<{ messages: Candidate[] }>(
      "/api/imports/" + key(previewKey) + "/" + key(t.key),
    );
    const me =
      t.suggestedSelf || (t.labelled === false ? t.participants[0] : "");
    reset();
    setThread(t);
    setMessages(list.messages);
    setSelf(me);
    if (me && t.labelled !== false) setName(otherName(t, me));
  }
  const undated = thread?.dated === false;
  const unnamed = thread?.labelled === false;
  const kept = messages.filter((m) => !exclude.has(m.id));
  const mine = (m: Candidate) => (m.sender === self) !== flipped.has(m.id);
  const ready = undated
    ? !!self && !!name.trim() && new Set(kept.map(mine)).size === 2
    : !!self &&
      !!thread?.participants.every((person) =>
        kept.some((m) => m.sender === person),
      );
  async function commit() {
    if (!ready || !thread || !preview || !consent) return;
    const result = await api<{ id: string }>("/api/imports/commit", "POST", {
      key: preview.key,
      threadKey: thread.key,
      self,
      excluded: [...exclude],
      consent,
      // A paste without dates can never qualify for training. The API only
      // accepts flips and a name for one.
      trainingConsent: undated ? false : train,
      ...(undated ? { flipped: [...flipped], name: name.trim() } : {}),
    });
    await release();
    done(result.id);
  }
  const rows = query
    ? messages.filter((m) => m.text.toLowerCase().includes(query.toLowerCase()))
    : messages;
  const shown = rows.slice(page * PAGE, (page + 1) * PAGE);
  const long = messages.length > PAGE;
  const them = name.trim() || "them";
  const consented = tab === "paste" ? !!text.trim() : !!file;

  const search = (
    <div className="find">
      <Search />
      <input
        type="search"
        aria-label="Search messages"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setPage(0);
        }}
        placeholder="Find a message to exclude"
      />
    </div>
  );
  const pagination = (
    <div className="actions pagination">
      <button disabled={!page} onClick={() => setPage(page - 1)}>
        Previous
      </button>
      <small>
        {rows.length ? 1 + page * PAGE : 0}–
        {Math.min(rows.length, (page + 1) * PAGE)} of {rows.length}
      </small>
      <button
        disabled={(page + 1) * PAGE >= rows.length}
        onClick={() => setPage(page + 1)}
      >
        Next
      </button>
    </div>
  );

  return (
    <Modal
      title={
        preview && thread
          ? unnamed
            ? "Who said what?"
            : "Review messages"
          : preview
            ? "Choose a chat"
            : "Import a chat"
      }
      onClose={close}
      lock={pending}
      extra="import-sheet"
    >
      {!preview ? (
        <>
          <div className="modes" role="group" aria-label="Import from">
            {TABS.map(([id, label]) => (
              <button
                type="button"
                key={id}
                aria-pressed={tab === id}
                disabled={pending}
                onClick={() => {
                  setTab(id);
                  setError("");
                }}
              >
                {label}
              </button>
            ))}
            <Indicator selected={tab} />
          </div>
          {tab === "paste" ? (
            <>
              <textarea
                ref={paste}
                className="paste"
                rows={9}
                aria-label="Chat text"
                value={text}
                placeholder={
                  "Maya: so when are we taking the next one?\nMe: depends. is there cake"
                }
                onChange={(e) => {
                  setText(e.target.value);
                  setError("");
                }}
              />
              <small className="hint">
                Works with WhatsApp, Instagram, iMessage or Hinge text. No names
                in it? You can set who said what next.
              </small>
            </>
          ) : (
            <>
              <label className="upload">
                <FileUp />
                <span>{file?.name || "Choose a file or drop it here"}</span>
                <input
                  type="file"
                  accept=".txt,.json,.zip,text/plain,application/zip,application/json"
                  onChange={(e) => {
                    setFile(e.target.files?.[0]);
                    setError("");
                  }}
                />
              </label>
              <small className="hint">
                WhatsApp .txt or .zip, or an Instagram JSON export. Up to 32
                MiB.
              </small>
              <details className="fold">
                <summary>Export from WhatsApp</summary>
                <ol>
                  <li>Open the chat in WhatsApp on your phone.</li>
                  <li>
                    On iPhone, tap their name, then Export chat. On Android, tap
                    the menu, More, then Export chat.
                  </li>
                  <li>Choose Without media and save the file to this Mac.</li>
                </ol>
              </details>
              <details className="fold">
                <summary>Export from Instagram</summary>
                <ol>
                  <li>
                    Open Accounts Center in Instagram and select Your
                    information and permissions.
                  </li>
                  <li>
                    Export your information to your device. Choose Messages,
                    JSON and the date range.
                  </li>
                  <li>
                    For a large archive, zip only the message JSON files from
                    one inbox folder.
                  </li>
                </ol>
              </details>
            </>
          )}
          <small className="privacy">
            <LockKeyhole />
            Processed on this Mac.{" "}
            {persistent
              ? "Imported messages are saved locally until deleted."
              : "Imports last for this server session."}
          </small>
          <label className="check">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            I have permission from both people to process these messages
            locally, build profiles and simulate conversations.
          </label>
          <div className="actions">
            <button onClick={close} disabled={pending}>
              Cancel
            </button>
            <button
              className="primary"
              disabled={!consented || !consent || pending}
              onClick={() => run(load)}
            >
              {pending ? <Busy /> : <ArrowRight />}Preview
            </button>
          </div>
        </>
      ) : !thread ? (
        <>
          <div className="find">
            <Search />
            <input
              aria-label="Search conversations"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search conversations"
            />
          </div>
          <div className="preview-list scroll">
            {preview.threads
              .filter((t) => t.name.toLowerCase().includes(query.toLowerCase()))
              .map((t) => (
                <button
                  type="button"
                  className="thread"
                  key={t.key}
                  onClick={() => run(() => open(t, preview.key))}
                  disabled={pending || t.participants.length !== 2}
                >
                  <span>
                    {t.name}
                    <small>
                      {t.count.toLocaleString()} messages
                      {t.dated !== false &&
                        ` · ${when(t.first)} – ${when(t.last)}`}
                    </small>
                  </span>
                  {t.participants.length === 2 ? (
                    <ArrowRight />
                  ) : (
                    <small>Two speakers only</small>
                  )}
                </button>
              ))}
            {!preview.threads.length && (
              <p>No supported conversations found.</p>
            )}
          </div>
          <button
            className="back"
            disabled={pending}
            onClick={() => run(startOver)}
          >
            <ArrowLeft />
            Choose another file
          </button>
        </>
      ) : (
        <>
          {!unnamed && (
            <div
              className="who"
              role="group"
              aria-label="Which person are you?"
            >
              {thread.participants.map((person) => (
                <button
                  type="button"
                  key={person}
                  aria-pressed={self === person}
                  onClick={() => {
                    setSelf(person);
                    setName(otherName(thread, person));
                  }}
                >
                  I'm {person}
                </button>
              ))}
            </div>
          )}
          {undated ? (
            <>
              <label className="field their-name">
                Their name
                <input
                  value={name}
                  maxLength={80}
                  required
                  autoComplete="off"
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              {long && search}
              <div className="flip-bar">
                <small>
                  {unnamed
                    ? "We guessed by alternating lines. Tap any message to switch it."
                    : self
                      ? "Tap a message to switch who said it."
                      : "Choose which one is you to place the messages."}
                </small>
                <button
                  type="button"
                  disabled={!self || pending}
                  onClick={() =>
                    setFlipped(
                      new Set(
                        messages
                          .filter((m) => !flipped.has(m.id))
                          .map((m) => m.id),
                      ),
                    )
                  }
                >
                  Swap everyone
                </button>
              </div>
              <div className="chat-review scroll" key={page}>
                {shown.map((m) => {
                  const right = !!self && mine(m);
                  const out = exclude.has(m.id);
                  const text = "import-" + m.id;
                  return (
                    <div
                      key={m.id}
                      className={
                        "chat-row" +
                        (right ? " mine" : "") +
                        (out ? " excluded" : "")
                      }
                    >
                      <button
                        type="button"
                        className="chat-bubble"
                        disabled={!self}
                        aria-pressed={flipped.has(m.id)}
                        aria-label={
                          !self
                            ? undefined
                            : right
                              ? `Said by me. Move to ${them}.`
                              : `Said by ${them}. Move to me.`
                        }
                        aria-describedby={self ? text : undefined}
                        onClick={() => setFlipped(updateSet(flipped, m.id))}
                      >
                        {!self && <small>{m.sender}</small>}
                        <span id={text}>{m.text}</span>
                      </button>
                      <button
                        type="button"
                        className="icon chat-drop"
                        aria-label={
                          out ? "Include message" : "Exclude message"
                        }
                        title={out ? "Include" : "Exclude"}
                        aria-describedby={text}
                        onClick={() => setExclude(updateSet(exclude, m.id))}
                      >
                        {out ? <Undo2 /> : <Trash2 />}
                      </button>
                    </div>
                  );
                })}
              </div>
              {long && pagination}
              <small>{exclude.size} excluded</small>
            </>
          ) : (
            <>
              {search}
              <div className="preview-list scroll" key={page}>
                {shown.map((m) => (
                  <button
                    type="button"
                    key={m.id}
                    aria-pressed={exclude.has(m.id)}
                    className="preview-line"
                    onClick={() => setExclude(updateSet(exclude, m.id))}
                  >
                    <span>
                      <small>
                        {m.sender} · {when(m.timestamp)}{" "}
                        {when(m.timestamp, true)}
                      </small>
                      {m.text}
                    </span>
                    {exclude.has(m.id) ? (
                      <Undo2 aria-label="Include" />
                    ) : (
                      <Trash2 aria-label="Exclude" />
                    )}
                  </button>
                ))}
              </div>
              {pagination}
              <label className="check">
                <input
                  type="checkbox"
                  checked={train}
                  onChange={(e) => setTrain(e.target.checked)}
                />
                Both people also consent to optional local model training.
              </label>
              <small>
                {exclude.size} excluded · Training requires a separate start.
              </small>
            </>
          )}
          <div className="actions">
            <button
              disabled={pending}
              onClick={() =>
                preview.threads.length > 1 ? reset() : run(startOver)
              }
            >
              <ArrowLeft />
              {preview.threads.length > 1 ? "Chats" : "Back"}
            </button>
            <button
              className="primary"
              disabled={pending || !ready}
              onClick={() => run(commit)}
            >
              {pending ? <Busy /> : <Check />}Import {kept.length}
            </button>
          </div>
        </>
      )}
      <ErrorLine error={error} />
    </Modal>
  );
}
