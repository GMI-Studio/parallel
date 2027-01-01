import { useEffect, useRef, type KeyboardEvent } from "react";
import { Check, Edit3 } from "lucide-react";
import { type Preset } from "./model";
import { unpack } from "./voice";

// Used only when the server does not send its own list.
export const PRESETS: Preset[] = [
  {
    id: "nonchalant",
    name: "Nonchalant",
    style:
      "Nonchalant — relaxed and understated. Give things room. Keep it casual and low key, without being dismissive.",
  },
  {
    id: "outgoing",
    name: "Kind & Outgoing",
    style:
      "Kind & Outgoing — express warmth, show curiosity and take initiative. Let your enthusiasm come through naturally.",
  },
  {
    id: "direct",
    name: "Direct",
    style:
      "Direct — say what you mean. Make a concrete suggestion or state your preference clearly, without pressure.",
  },
  {
    id: "witty",
    name: "Witty Banter",
    style:
      "Witty Banter — quick and teasing. Build on their last joke. Stay playful, never mean.",
  },
  {
    id: "flirty",
    name: "Warm & Flirty",
    style:
      "Warm & Flirty — affectionate and a little bold. Show you like talking to them. Keep it light and easy to turn down.",
  },
  {
    id: "dry",
    name: "Dry Humor",
    style:
      "Dry Humor — deadpan and brief. Understate everything. Let the joke land without explaining it.",
  },
  {
    id: "thoughtful",
    name: "Thoughtful",
    style:
      "Thoughtful — unhurried and attentive. Pick up on what they actually said and respond to it with care.",
  },
];
export const presetList = (presets?: Preset[]) =>
  presets?.length ? presets : PRESETS;
export const presetFor = (style: string, presets: Preset[]) =>
  presets.find((p) => p.style === unpack(style).description);
/** The first sentence after the name, for one-line descriptions. */
export const describe = (style: string) =>
  unpack(style)
    .description.split(/\s+[—–-]\s+/)
    .slice(1)
    .join(" ")
    .split(".")[0];

/** A preset already used by another lane swaps the two, so all three differ. */
export function choosePreset(styles: string[], lane: number, preset: Preset) {
  const next = [...styles];
  if (unpack(next[lane]).description === preset.style) return next;
  const other = next.findIndex(
    (s, i) => i !== lane && unpack(s).description === preset.style,
  );
  if (other < 0) next[lane] = preset.style;
  else [next[lane], next[other]] = [next[other], next[lane]];
  return next;
}

export function PresetMenu({
  id,
  label,
  style,
  presets,
  pick,
  edit,
}: {
  id: string;
  label: string;
  style: string;
  presets: Preset[];
  pick: (preset: Preset) => void;
  edit: () => void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const current = presetFor(style, presets);
  const row = () =>
    document.querySelector<HTMLElement>(`[popovertarget="${id}"]`);
  const items = () =>
    Array.from(
      menu.current!.querySelectorAll<HTMLElement>('[role^="menuitem"]'),
    ).filter((item) => item.offsetParent !== null);
  function place() {
    const el = menu.current!,
      anchor = row();
    el.removeAttribute("style");
    // Narrow screens use the bottom sheet from the stylesheet.
    if (!anchor || matchMedia("(max-width: 760px)").matches) return;
    const r = anchor.getBoundingClientRect();
    const below = innerHeight - r.bottom - 12,
      above = r.top - 12;
    const down = below >= 430 || below >= above;
    Object.assign(el.style, {
      left: r.left + "px",
      width: r.width + "px",
      top: down ? r.bottom + 4 + "px" : "auto",
      bottom: down ? "auto" : innerHeight - r.top + 4 + "px",
      maxHeight: (down ? below : above) + "px",
    });
  }
  useEffect(() => {
    const resize = () => {
      if (menu.current?.matches(":popover-open")) place();
    };
    addEventListener("resize", resize);
    return () => removeEventListener("resize", resize);
  }, []);
  function close() {
    menu.current!.hidePopover();
    row()?.focus();
  }
  function keys(e: KeyboardEvent) {
    const list = items(),
      at = list.indexOf(document.activeElement as HTMLElement);
    const to = {
      ArrowDown: (at + 1) % list.length,
      ArrowUp: (at - 1 + list.length) % list.length,
      Home: 0,
      End: list.length - 1,
    }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      list[to]?.focus();
    } else if (e.key === "Tab") close();
  }
  return (
    <div
      id={id}
      ref={menu}
      popover="auto"
      role="menu"
      aria-label={label}
      className="preset-menu"
      onKeyDown={keys}
      onBeforeToggle={(e) => {
        if (e.newState === "open") place();
      }}
      onToggle={(e) => {
        if (e.newState === "open") {
          const list = items();
          (
            list.find((item) => item.ariaChecked === "true") ?? list[0]
          )?.focus();
        } else if (
          document.activeElement === document.body ||
          menu.current!.contains(document.activeElement)
        )
          row()?.focus();
      }}
    >
      {presets.map((p) => (
        <button
          key={p.id}
          type="button"
          role="menuitemradio"
          aria-checked={p.id === current?.id}
          tabIndex={-1}
          onClick={() => {
            pick(p);
            close();
          }}
        >
          <span>
            <strong>{p.name}</strong>
            <small>{describe(p.style)}</small>
          </span>
          {p.id === current?.id && <Check />}
        </button>
      ))}
      <button
        type="button"
        role="menuitem"
        tabIndex={-1}
        className="preset-edit"
        onClick={() => {
          close();
          edit();
        }}
      >
        <span>
          <strong>Edit voice…</strong>
        </span>
        <Edit3 />
      </button>
    </div>
  );
}

export function StartFrom({
  value,
  presets,
  pick,
}: {
  value: string;
  presets: Preset[];
  pick: (preset: Preset) => void;
}) {
  const current = presetFor(value, presets);
  return (
    <label className="start-from">
      Start from
      <select
        value={current?.id ?? ""}
        onChange={(e) => {
          const next = presets.find((p) => p.id === e.target.value);
          if (next) pick(next);
        }}
      >
        {presets.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
        {!current && <option value="">Custom</option>}
      </select>
    </label>
  );
}
