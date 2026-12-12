import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";

export const MAX_CONVERSION_LENGTH = 120000;
export const CONVERSION_CHUNK_LENGTH = 12000;

// Preserve original text in the chunks; prefer complete Markdown blocks.
// Oversized prose may be divided at existing line boundaries, never mid-line.
export function splitMarkdownConversion(text: string, limit = CONVERSION_CHUNK_LENGTH): string[] {
  if (!text.trim()) throw new Error("Informe um texto para converter.");
  if (text.length > MAX_CONVERSION_LENGTH) throw new Error("A conversão aceita até 120 mil caracteres por anotação.");
  if (text.length <= limit) return [text];
  const root = unified().use(remarkParse).use(remarkGfm).parse(text);
  const cuts = new Set<number>([0, text.length]);
  for (const node of root.children) {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined) continue;
    cuts.add(start);
    cuts.add(end);
    if (node.type === "paragraph" && end - start > limit) {
      // Avoid cutting inside inline markup spanning multiple lines.
      const plain = node.children.every(child => child.type === "text" || child.type === "break");
      if (plain) {
        for (let i = start; i < end; i++) if (text[i] === "\n") cuts.add(i + 1);
      }
    }
  }
  const boundaries = [...cuts].sort((a,b)=>a-b);
  const chunks: string[] = [];
  let start = 0;
  let index = 0;
  while (start < text.length) {
    while (index + 1 < boundaries.length && boundaries[index + 1] <= start + limit) index++;
    const end = boundaries[index];
    if (end <= start) throw new Error("Há um bloco ou parágrafo muito longo para converter com segurança. Separe-o em parágrafos menores.");
    const chunk = text.slice(start,end);
    if (chunk.trim()) chunks.push(chunk);
    else if (chunks.length && chunks[chunks.length-1].length + chunk.length <= limit) chunks[chunks.length-1] += chunk;
    // Whitespace-only gaps have no content to convert.
    start = end;
  }
  return chunks;
}
