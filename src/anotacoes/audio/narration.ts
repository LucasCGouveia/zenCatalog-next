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
