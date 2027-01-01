import {
  type Conversation,
  type LaneSummary,
  type Run,
  type Speaker,
} from "./model";
import { laneName } from "./verdict";

// The share card. Everything drawn comes from CardData, so names are hidden
// while the data is built and the painter never sees the conversation.
export type CardLane = {
  name: string;
  opener: string[];
  reply: string[];
  tag: string;
};
export type CardData = {
  kicker: string;
  hero: string;
  goal: string;
  badge: string;
  lanes: CardLane[];
};
export type CardOptions = {
  hideName: boolean;
  alias: string;
  includeAnchor: boolean;
};

const SIMULATED = "Simulated replies, not real ones";
// How a paste labels its two sides. Scrubbing "me" would rewrite real sentences.
const GENERIC = new Set(["me", "you", "myself", "them"]);
const UNSPACED =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;
const ENDINGS: Record<string, string> = {
  agreement: "Settled",
  natural: "Wound down",
  goodbye: "Said goodbye",
  repetition: "Started repeating",
  failed: "Stopped early",
  stopped: "You stopped it",
};

export function defaultAlias(name: string): string {
  const initial = name.match(/\p{L}/u)?.[0].toUpperCase();
  // "I. said" reads as "I said".
  return !initial || initial === "I" ? "Someone" : initial + ".";
}

/** Replace each name, and its first name, as whole words. */
export function scrubNames(
  text: string,
  people: [name: string, alias: string][],
): string {
  // The first entry keeps a name two people share.
  const found = new Map<string, { part: string; alias: string }>();
  for (const [name, alias] of people) {
    const full = name.normalize("NFC").trim();
    // "Maya🌸" and "maya_chen" are still Maya in a message.
    const first = full.match(/\p{L}[\p{L}\p{M}'’-]+/u)?.[0] ?? "";
    for (const part of [full, first]) {
      const key = part.toLowerCase();
      if (part && !GENERIC.has(key) && !found.has(key))
        found.set(key, { part, alias });
    }
  }
  if (!found.size) return text;
  const letter = "[\\p{L}\\p{N}_]";
  // One pass, so an alias is never rewritten as someone's name.
  const entries = [...found.values()].sort(
    (a, b) => b.part.length - a.part.length,
  );
  const pattern = entries
    .map(({ part }) => {
      const body = part
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        .replace(/\s+/g, "\\s+");
      return UNSPACED.test(part)
        ? `(${body})`
        : `(?<!${letter})(${body})(?!${letter})`;
    })
    .join("|");
  return text
    .normalize("NFC")
    .replace(new RegExp(pattern, "giu"), (hit: string, ...rest) => {
      // One group per entry, followed by the offset and the whole string.
      const index = entries.findIndex((_, i) => rest[i] !== undefined);
      const { alias } = entries[index];
      const at: number = rest[entries.length],
        all: string = rest[entries.length + 1];
      // "C." before a full stop would print two; an ellipsis is left alone.
      const next = all.slice(at + hit.length);
      return alias.endsWith(".") && /^\.(?!\.)/.test(next)
        ? alias.slice(0, -1)
        : alias;
    });
}

export function laneTag(summary?: LaneSummary): string {
  if (!summary) return "";
  const { plan, standouts, ending } = summary;
  if (plan.state === "agreed") {
    const label = plan.label.trim();
    return label
      ? label[0].toUpperCase() + label.slice(1) + ", agreed"
      : "A time was agreed";
  }
  if (plan.state === "declined") return "Said no";
  if (standouts.includes("questions")) return "Most questions back";
  if (standouts.includes("length")) return "Longest replies back";
  return ENDINGS[ending.reason] ?? "";
}

export function buildCard(
  run: Run,
  contact: Conversation,
  options: CardOptions,
): CardData {
  const alias = options.alias.trim() || defaultAlias(contact.name);
  let selfAlias = defaultAlias(contact.me ?? "");
  if (selfAlias.toLowerCase() === alias.toLowerCase()) selfAlias = "Me";
  const clean = (text: string) =>
    options.hideName
      ? scrubNames(text, [
          [contact.name, alias],
          [contact.me ?? "", selfAlias],
        ])
      : text;
  // Scrubbed before the lane name is shortened, so no part of a name survives.
  const named = { ...run, styles: run.styles.map(clean) };
  const anchor = options.includeAnchor
    ? contact.messages.find((m) => m.id === run.anchorId)
    : undefined;
  const goal = clean(run.intent?.trim() ?? "");
  const topic = clean(run.topic.trim());
  const test = run.calibration;
  return {
    kicker: anchor
      ? anchor.speaker === "self"
        ? "I said"
        : (options.hideName ? alias : contact.name) + " said"
      : "",
    hero: anchor ? clean(anchor.text) : goal || topic || "One text. Three ways.",
    // When the goal is the headline it is not repeated underneath.
    goal: !anchor && goal ? "" : goal,
    badge:
      test?.state === "calibrated" && test.wins !== null
        ? `Voice test: ${test.wins} of ${test.total} blind picks`
        : "",
    lanes: run.branches.map((branch, i) => {
      const said = (turn: number, speaker: Speaker) =>
        branch.messages
          .filter((m) => m.turn === turn && m.speaker === speaker)
          .map((m) => clean(m.text));
      return {
        name: laneName(named, i),
        opener: said(1, "self"),
        reply: said(2, "partner"),
        tag: clean(laneTag(run.summary?.[i])),
      };
    }),
  };
}

export function describeCard(card: CardData): string {
  return [
    card.kicker ? `${card.kicker}: ${card.hero}` : card.hero,
    card.goal && "Going for: " + card.goal,
    ...card.lanes.map((lane) =>
      [
        `${lane.name}. Opener: ${lane.opener.join(" ")}`,
        `Reply: ${lane.reply.join(" ") || "No reply"}`,
        lane.tag,
      ]
        .filter(Boolean)
        .join(". "),
    ),
    SIMULATED,
    card.badge,
  ]
    .filter(Boolean)
    .join(". ");
}

const W = 1200,
  MIN_H = 1200,
  MAX_H = 1500,
  M = 72,
  GAP = 32,
  SPLIT = 8;
// Always the light paper version, whatever theme the app is in.
const INK = "#202622",
  SOFT = "#686b64",
  LINE = "#ddd8cd",
  PAPER = "#f8f5ef",
  ACCENT = "#b63d19",
  OUT = "#202f2b",
  IN = "#ebe6db",
  LANE = ["#7658ac", "#c64c23", "#10756c"];

const serif = (px: number, weight = 480, style = "") =>
  `${style} ${weight} ${px}px News, Georgia, serif`.trim();
const sans = (px: number, weight = 440) =>
  `${weight} ${px}px Sans, system-ui, sans-serif`;
const lineHeight = (px: number) => Math.round(px * 1.28);

function track(ctx: CanvasRenderingContext2D, em: number, px: number) {
  if ("letterSpacing" in ctx) ctx.letterSpacing = em * px + "px";
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (let word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? line + " " + word : word;
      if (ctx.measureText(next).width <= width) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      // Unspaced scripts and long URLs break between characters.
      while (ctx.measureText(word).width > width) {
        const chars = [...word];
        let n = chars.length;
        while (n > 1 && ctx.measureText(chars.slice(0, n).join("")).width > width)
          n--;
        lines.push(chars.slice(0, n).join(""));
        word = chars.slice(n).join("");
      }
      line = word;
    }
    if (line) lines.push(line);
  }
  return lines;
}

function clamp(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  max: number,
  width: number,
) {
  if (lines.length <= max) return lines;
  const cut = lines.slice(0, max);
  let last = cut[max - 1];
  while (last && ctx.measureText(last + "…").width > width)
    last = [...last].slice(0, -1).join("").trimEnd();
  cut[max - 1] = last + "…";
  return cut;
}

function ellipsize(
  ctx: CanvasRenderingContext2D,
  text: string,
  width: number,
) {
  if (ctx.measureText(text).width <= width) return text;
  const chars = [...text];
  while (chars.length && ctx.measureText(chars.join("") + "…").width > width)
    chars.pop();
  return chars.join("").trimEnd() + "…";
}

function bubble(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  y: number,
  width: number,
  px: number,
  mine: boolean,
) {
  const pad = 20,
    lh = lineHeight(px);
  const w = Math.min(
    width,
    Math.max(...lines.map((l) => ctx.measureText(l).width)) + pad * 2,
  );
  const h = lines.length * lh + 28,
    left = mine ? x + width - w : x;
  ctx.fillStyle = mine ? OUT : IN;
  ctx.beginPath();
  ctx.roundRect(left, y, w, h, mine ? [26, 26, 8, 26] : [26, 26, 26, 8]);
  ctx.fill();
  ctx.fillStyle = mine ? "#fff" : INK;
  lines.forEach((l, i) =>
    ctx.fillText(l, left + pad, y + 14 + lh * i + lh / 2 + 1),
  );
  return h;
}

// The same three pen strokes as the Motif component.
function motif(
  ctx: CanvasRenderingContext2D,
  i: number,
  x: number,
  y: number,
  s: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.strokeStyle = LANE[i];
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  if (i === 0)
    for (let n = 0; n < 4; n++) {
      ctx.save();
      ctx.translate(0, n * 5 - 8);
      ctx.stroke(new Path2D("M3 26 Q12 10 24 21 T47 21 Q54 13 61 17"));
      ctx.restore();
    }
  else if (i === 1)
    for (let n = 0; n < 6; n++) {
      ctx.beginPath();
      ctx.ellipse(32, 22, 9, 20, (n * Math.PI) / 6, 0, 7);
      ctx.stroke();
    }
  else
    for (let n = 0; n < 4; n++) {
      ctx.save();
      ctx.translate(n * 10, 0);
      ctx.stroke(new Path2D("M8 7 L24 22 8 37"));
      ctx.restore();
    }
  ctx.restore();
}

function drawCard(canvas: HTMLCanvasElement, card: CardData, scale = 2) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("This browser cannot draw the card.");
  // 1. Measure. Nothing is painted until the height is known.
  let size = 124,
    hero: string[];
  do {
    size -= 6;
    ctx.font = serif(size, 440, "italic");
    track(ctx, -0.045, size);
    hero = wrap(ctx, card.hero, W - 2 * M);
  } while (hero.length > (size > 84 ? 1 : size > 60 ? 2 : 3) && size > 46);
  hero = clamp(ctx, hero, 3, W - 2 * M);
  track(ctx, 0, 1);
  const rule = 158 + hero.length * size * 1.04 + 34 + (card.goal ? 46 : 0) + 22;
  const top = rule + 118,
    col = (W - 2 * M - 2 * GAP) / 3,
    inner = col - 40;
  const room = MAX_H - 128 - 104 - top;
  const stack = (groups: string[][], px: number) =>
    groups.reduce((h, g) => h + g.length * lineHeight(px) + 28, 0) +
    (groups.length - 1) * SPLIT;
  const fitLanes = (px: number, cap?: [number, number]) => {
    ctx.font = sans(px);
    return card.lanes.map((lane) => {
      const cut = (bubbles: string[], max: number) => {
        const out: string[][] = [];
        let left = max;
        for (const b of bubbles) {
          if (left < 1) break;
          const g = clamp(ctx, wrap(ctx, b, inner), left, inner);
          if (!g.length) continue;
          out.push(g);
          left -= g.length;
        }
        return out;
      };
      return [
        cut(lane.opener.length ? lane.opener : ["…"], cap ? cap[0] : 999),
        cut(lane.reply.length ? lane.reply : ["No reply"], cap ? cap[1] : 999),
      ];
    });
  };
  const tall = (fit: string[][][][], px: number) =>
    Math.max(...fit.map(([a, b]) => stack(a, px) + 22 + stack(b, px)));
  // All three lanes always share one type size.
  let px = 36,
    fit: string[][][][];
  do {
    px -= 2;
    fit = fitLanes(px);
  } while (tall(fit, px) > room && px > 26);
  for (let n = 16; tall(fit, px) > room && n > 4; n--)
    fit = fitLanes(px, [Math.ceil(n * 0.6), Math.floor(n * 0.4)]);
  const H = Math.round(
    Math.min(MAX_H, Math.max(MIN_H, top + tall(fit, px) + 104 + 128)),
  );
  const foot = H - 128;

  // 2. Paint.
  canvas.width = W * scale;
  canvas.height = H * scale; // resets the context
  ctx.scale(scale, scale);
  ctx.textBaseline = "middle";
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = SOFT;
  ctx.font = sans(30, 480);
  ctx.fillText(ellipsize(ctx, card.kicker, W - 2 * M), M, 104);
  let y = 158;
  ctx.font = serif(size, 440, "italic");
  track(ctx, -0.045, size);
  ctx.fillStyle = ACCENT;
  for (const l of hero) {
    ctx.fillText(l, M - 4, y + size * 0.52);
    y += size * 1.04;
  }
  track(ctx, 0, 1);
  if (card.goal) {
    ctx.font = sans(30, 480);
    ctx.fillStyle = INK;
    const goal = "Going for: " + card.goal.replace(/\s+/g, " ");
    ctx.fillText(ellipsize(ctx, goal, W - 2 * M), M, y + 40);
  }
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(M, rule);
  ctx.lineTo(W - M, rule);
  ctx.moveTo(M, foot);
  ctx.lineTo(W - M, foot);
  for (const i of [1, 2]) {
    const x = M + i * (col + GAP) - GAP / 2;
    ctx.moveTo(x, rule + 28);
    ctx.lineTo(x, foot - 28);
  }
  ctx.stroke();
  card.lanes.forEach((lane, i) => {
    const x = M + i * (col + GAP);
    motif(ctx, i, x, rule + 34, 0.86);
    let n = 38;
    do {
      n -= 2;
      ctx.font = serif(n);
      track(ctx, -0.035, n);
    } while (ctx.measureText(lane.name).width > col - 66 && n > 22);
    ctx.fillStyle = INK;
    ctx.fillText(ellipsize(ctx, lane.name, col - 66), x + 66, rule + 55);
    track(ctx, 0, 1);
    ctx.font = sans(px);
    let at = top;
    for (const g of fit[i][0])
      at += bubble(ctx, g, x, at, col, px, true) + SPLIT;
    at += 22 - SPLIT;
    ctx.globalAlpha = lane.reply.length ? 1 : 0.55;
    for (const g of fit[i][1])
      at += bubble(ctx, g, x, at, col, px, false) + SPLIT;
    ctx.globalAlpha = 1;
    if (lane.tag) {
      let t = 28;
      do {
        t--;
        ctx.font = sans(t, 600);
      } while (ctx.measureText(lane.tag).width > col && t > 20);
      ctx.fillStyle = LANE[i];
      ctx.fillText(ellipsize(ctx, lane.tag, col), x, foot - 52);
    }
  });
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 6;
  ctx.lineCap = "butt";
  ctx.beginPath();
  for (const n of [0, 1, 2]) {
    ctx.moveTo(M + 4 + n * 14, foot + 80);
    ctx.lineTo(M + 16 + n * 14, foot + 48);
  }
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.font = serif(46, 500);
  track(ctx, -0.055, 46);
  ctx.fillText("Parallel", M + 62, foot + 64);
  track(ctx, 0, 1);
  ctx.textAlign = "right";
  ctx.font = sans(25, 540);
  ctx.fillText(SIMULATED, W - M, foot + (card.badge ? 48 : 64));
  if (card.badge) {
    ctx.fillStyle = SOFT;
    ctx.font = sans(25);
    ctx.fillText(card.badge, W - M, foot + 82);
  }
  ctx.textAlign = "left";
}

export async function renderCard(
  canvas: HTMLCanvasElement,
  data: CardData,
): Promise<void> {
  // A font that fails to load falls back; the card still draws.
  await Promise.all(
    [
      "480 38px News",
      "italic 440 100px News",
      "440 30px Sans",
      "600 28px Sans",
    ].map((font) => document.fonts.load(font)),
  ).catch(() => {});
  drawCard(canvas, data);
}
