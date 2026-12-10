// Preserve the text; remove common Markdown decorations rather than ask AI to rewrite it.
export function narrationText(title: string, markdown: string): string {
  const body = markdown
    .replace(/^[ \t]*`{3,}[^\n]*$/gm, "")
    .replace(/^[ \t]*~{3,}[^\n]*$/gm, "")
    .replace(/!\[([^\]]*)\]\([^)\n]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)\n]*\)/g, "$1")
    .replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, "")
    .replace(/^[ \t]{0,3}>[ \t]?/gm, "")
    .replace(/^[ \t]*[-*+][ \t]+(?:\[[ xX]\][ \t]+)?/gm, "")
    .replace(/^[ \t]*([-*_])(?:[ \t]*\1){2,}[ \t]*$/gm, "")
    .replace(/^[ \t]*\|?(?:[ \t]*:?-+:?[ \t]*\|)+[ \t]*$/gm, "")
    .replace(/[ \t]*\|[ \t]*/g, "; ")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(\*|_)([^\n]+?)\1/g, "$2")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/`+/g, "")
    .trim();
  return [title.trim(), body].filter(Boolean).join(".\n\n");
}

// Bound each audio request; keep whole words where possible, never silently truncate.
export function splitNarration(text: string, limit = 1000): string[] {
  if (!Number.isInteger(limit) || limit < 2) throw new Error("Invalid limit");
  const result: string[] = [];
  let remaining = text.trim();
  while (remaining.length > limit) {
    const head = remaining.slice(0, limit);
    const sentence = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "), head.lastIndexOf("\n"));
    const word = head.lastIndexOf(" ");
    let end = sentence >= limit / 2 ? sentence + 1 : word > 0 ? word : limit;
    if (/[\uD800-\uDBFF]/.test(remaining.charAt(end - 1))) end--;
    result.push(remaining.slice(0, end).trim());
    remaining = remaining.slice(end).trim();
  }
  if (remaining) result.push(remaining);
  return result;
}

export type NarrationMode = "classic" | "continuous";
export function isNarrationMode(value: unknown): value is NarrationMode {
  return value === "classic" || value === "continuous";
}
export const CONTINUOUS_MAX = 2400;
const MAX_UTF8_BYTES = 4800; // safely below Cloud TTS's 5000-byte input limit

// Deterministic across browser and server, with no extra model request.
// Prefer paragraph boundaries outside consecutive dialogue turns, then sentences.
export function splitContinuousNarration(text: string): string[] {
  const result: string[] = [];
  const encoder = new TextEncoder();
  let remaining = text.trim();
  while (remaining) {
    let cap = Math.min(CONTINUOUS_MAX, remaining.length);
    while (encoder.encode(remaining.slice(0, cap)).length > MAX_UTF8_BYTES) cap--;
    if (/[\uD800-\uDBFF]/.test(remaining.charAt(cap - 1))) cap--;
    if (cap === remaining.length) { result.push(remaining); break; }
    const min = Math.floor(cap * 0.58);
    const head = remaining.slice(0, cap);
    const paragraphBreak = /\r?\n[ \t]*\r?\n(?:[ \t]*\r?\n)*/g;
    const dialogue = /^\s*[—–“"«]/;
    let previousStart = 0, natural = 0, paragraph = 0;
    let match: RegExpExecArray | null;
    while ((match = paragraphBreak.exec(head))) {
      const end = match.index;
      const before = remaining.slice(previousStart, end);
      const after = remaining.slice(end + match[0].length);
      if (end >= min) {
        paragraph = end;
        // Avoid cutting between two adjacent dialogue turns whenever possible.
        if (!(dialogue.test(before) && dialogue.test(after))) natural = end;
      }
      previousStart = end + match[0].length;
    }
    let sentence = 0;
    const sentenceBreak = /[.!?…]+[”’"'»)\]]*(?=\s|$)/g;
    while ((match = sentenceBreak.exec(head))) {
      const end = match.index + match[0].length;
      if (end >= min && /\s/.test(remaining.charAt(end)) &&
          !/^[ \t]*[—–]/.test(remaining.slice(end))) sentence = end;
    }
    let word = 0;
    const spaces = /\s+/g;
    while ((match = spaces.exec(head))) if (match.index > 0) word = match.index;
    let end = natural || paragraph || sentence || word || cap;
    if (/[\uD800-\uDBFF]/.test(remaining.charAt(end - 1))) end--;
    // Every iteration consumes at least one complete Unicode code point.
    if (end <= 0) end = cap;
    const part = remaining.slice(0, end).trim();
    if (part) result.push(part);
    remaining = remaining.slice(end).trim();
  }
  return result;
}

export function narrationParts(text: string, mode: NarrationMode): string[] {
  return mode === "continuous" ? splitContinuousNarration(text) : splitNarration(text);
}

// Locate exact parts in the original normalized narration, retaining whitespace offsets.
export function partOffsets(text: string, parts: string[]): number[] {
  let cursor = 0;
  return parts.map(part => {
    const offset = text.indexOf(part, cursor);
    if (offset < 0) throw new Error("Invalid narration segmentation");
    cursor = offset + part.length;
    return offset;
  });
}

export function relocateReview(text: string, from: string[], to: string[], mark: { partIndex: number; start: number; end: number; quote: string }) {
  const oldPart = from[mark.partIndex];
  if (!oldPart || mark.start < 0 || mark.end <= mark.start || oldPart.slice(mark.start, mark.end) !== mark.quote) return null;
  const oldOffsets = partOffsets(text, from), newOffsets = partOffsets(text, to);
  const absoluteStart = oldOffsets[mark.partIndex] + mark.start;
  const absoluteEnd = oldOffsets[mark.partIndex] + mark.end;
  const partIndex = newOffsets.findIndex((offset, i) => absoluteStart >= offset && absoluteEnd <= offset + to[i].length);
  if (partIndex < 0) return null;
  return { partIndex, start: absoluteStart - newOffsets[partIndex], end: absoluteEnd - newOffsets[partIndex] };
}
