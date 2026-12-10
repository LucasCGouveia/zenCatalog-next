import { CONTINUOUS_MAX, narrationParts, narrationText, partOffsets, type NarrationMode } from "./narration";

export type NarrationPlan = { source: string; classic: string[]; continuous: string[] };
export type TextChange = { start: number; oldEnd: number; newEnd: number };
function withinLimit(part: string, mode: NarrationMode) {
  return part.length <= (mode === "classic" ? 1000 : CONTINUOUS_MAX) && new TextEncoder().encode(part).length <= 4800;
}
function validParts(source: string, parts: unknown, mode: NarrationMode): parts is string[] {
  if (!Array.isArray(parts) || parts.length > 60000) return false;
  let cursor = 0;
  for (const part of parts) {
    if (typeof part !== "string" || !part || part.trim() !== part || !withinLimit(part, mode)) return false;
    const offset = source.indexOf(part, cursor);
    if (offset < 0 || source.slice(cursor, offset).trim()) return false;
    cursor = offset + part.length;
  }
  return !source.slice(cursor).trim();
}
export function effectivePlan(source: string, stored: unknown): NarrationPlan {
  const candidate = stored as Partial<NarrationPlan> | null;
  if (candidate?.source === source && validParts(source, candidate.classic, "classic") && validParts(source, candidate.continuous, "continuous")) {
    return { source, classic: candidate.classic, continuous: candidate.continuous };
  }
  return { source, classic: narrationParts(source, "classic"), continuous: narrationParts(source, "continuous") };
}
export function findChange(before: string, after: string): TextChange {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  // Never cut a surrogate pair in half when comparing similar emoji.
  if (/[\uDC00-\uDFFF]/.test(before.charAt(start)) || /[\uDC00-\uDFFF]/.test(after.charAt(start))) start--;
  let oldEnd = before.length, newEnd = after.length;
  while (oldEnd > start && newEnd > start && before[oldEnd - 1] === after[newEnd - 1]) { oldEnd--; newEnd--; }
  if (/[\uDC00-\uDFFF]/.test(before.charAt(oldEnd)) || /[\uDC00-\uDFFF]/.test(after.charAt(newEnd))) { oldEnd++; newEnd++; }
  return { start, oldEnd, newEnd };
}
export function preserveParts(before: string, after: string, oldParts: string[], mode: NarrationMode, change = findChange(before, after)): string[] {
  if (before === after) return oldParts;
  if (!oldParts.length) return narrationParts(after, mode);
  const offsets = partOffsets(before, oldParts);
  const delta = change.newEnd - change.oldEnd;
  let first = 0;
  while (first < oldParts.length && offsets[first] + oldParts[first].length < change.start) first++;
  let last = oldParts.length - 1;
  while (last >= 0 && offsets[last] > change.oldEnd) last--;
  if (first >= oldParts.length) first = oldParts.length - 1;
  if (last < 0) last = 0;
  if (first > last) { first = last; last = Math.min(first + 1, oldParts.length - 1); }
  const left = first === 0 ? 0 : offsets[first - 1] + oldParts[first - 1].length;
  const right = last + 1 === oldParts.length ? after.length : offsets[last + 1] + delta;
  const middle = after.slice(left, right).trim();
  const rebuilt = middle ? withinLimit(middle, mode) ? [middle] : narrationParts(middle, mode) : [];
  const result = [...oldParts.slice(0, first), ...rebuilt, ...oldParts.slice(last + 1)];
  return validParts(after, result, mode) ? result : narrationParts(after, mode);
}
export function preservePlan(oldPlan: NarrationPlan, source: string, change = findChange(oldPlan.source, source)): NarrationPlan {
  return { source, classic: preserveParts(oldPlan.source, source, oldPlan.classic, "classic", change), continuous: preserveParts(oldPlan.source, source, oldPlan.continuous, "continuous", change) };
}
export function locateReviewAfterEdit(before: string, oldParts: string[], after: string, newParts: string[], change: TextChange, mark: { partIndex: number; start: number; end: number; quote: string }) {
  const part = oldParts[mark.partIndex];
  if (!part || mark.start < 0 || mark.end <= mark.start || part.slice(mark.start, mark.end) !== mark.quote) return null;
  const base = partOffsets(before, oldParts)[mark.partIndex];
  let start = base + mark.start, end = base + mark.end;
  if (before !== after) {
    if (end <= change.start) { /* unchanged prefix */ }
    else if (start >= change.oldEnd) { const delta = change.newEnd - change.oldEnd; start += delta; end += delta; }
    else return null;
  }
  if (after.slice(start, end) !== mark.quote) return null;
  const offsets = partOffsets(after, newParts);
  const partIndex = offsets.findIndex((offset, i) => start >= offset && end <= offset + newParts[i].length);
  return partIndex < 0 ? null : { partIndex, start: start - offsets[partIndex], end: end - offsets[partIndex] };
}
// Preserve Markdown: replace only the changed substring, never the stripped
// narration block. Verify the complete normalized result before saving.
export function replaceNarratedSelection(title: string, markdown: string, plan: NarrationPlan, mode: NarrationMode, partIndex: number, start: number, end: number, quote: string, replacement: string) {
  const parts = plan[mode], part = parts[partIndex];
  if (!part || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > part.length || !quote.trim() || part.slice(start,end) !== quote || replacement === quote) return null;
  const base = partOffsets(plan.source, parts)[partIndex] + start;
  const local = findChange(quote,replacement);
  const change = { start: base + local.start, oldEnd: base + local.oldEnd, newEnd: base + local.newEnd };
  const expected = plan.source.slice(0, base) + replacement + plan.source.slice(base + quote.length);
  // Prefer surrounding literal context to avoid ambiguous repeated short words.
  for (const radius of [32,8,1,0]) {
    const left = Math.max(0, change.start-radius), right = Math.min(plan.source.length,change.oldEnd+radius);
    const needle = plan.source.slice(left,right);
    if (!needle) continue;
    const insert = plan.source.slice(left,change.start) + replacement.slice(local.start,local.newEnd) + plan.source.slice(change.oldEnd,right);
    let cursor = 0, count = 0, found: string | null = null;
    while (cursor <= markdown.length) {
      const at = markdown.indexOf(needle,cursor);
      if (at < 0) break;
      if (++count > 200) { found = null; break; }
      const next = markdown.slice(0,at)+insert+markdown.slice(at+needle.length);
      if (narrationText(title,next) === expected) {
        if (found !== null && found !== next) return null;
        found = next;
      }
      cursor = at+1;
    }
    if (found !== null) return { content: found, plan: preservePlan(plan,expected,change), change };
  }
  return null;
}
