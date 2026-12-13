export type TextRange = { start: number; end: number };
export type Playback = { part: number; fraction: number; range?: TextRange };

// No word timestamps: estimate position proportionally within the exact audio part.
export function sentenceAt(text: string, fraction: number): TextRange {
  if (!text.length) return { start: 0, end: 0 };
  const pos = Math.min(text.length - 1, Math.floor(Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0)) * text.length));
  let start = 0;
  const boundary = /[.!?…]+(?:\s+|$)|\n+/g;
  let match: RegExpExecArray | null;
  while ((match = boundary.exec(text))) {
    const end = match.index + match[0].length;
    if (pos < end) return { start, end };
    start = end;
  }
  return { start, end: text.length };
}
export function paintRanges(text: string, marks: TextRange[], active?: TextRange) {
  const valid = (r: TextRange) => Number.isInteger(r.start) && Number.isInteger(r.end) && r.start >= 0 && r.end <= text.length && r.end > r.start;
  const ranges = marks.filter(valid);
  const points = [...new Set([0, text.length, ...[...ranges, ...(active && valid(active) ? [active] : [])].flatMap(r => [r.start, r.end])])].sort((a,b) => a-b);
  return points.slice(0,-1).map((start,i) => {
    const end = points[i+1];
    return { start, end, text: text.slice(start,end), marked: ranges.some(r => r.start <= start && r.end >= end), active: !!active && active.start <= start && active.end >= end };
  });
}
