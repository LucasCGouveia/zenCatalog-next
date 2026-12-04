import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";

type Node = {
  type: string;
  position?: { start: { offset?: number }; end: { offset?: number } };
  children?: Node[];
};

// Work with source ranges, not a global newline regex or a re-serialization:
// retain GFM syntax, blank lines, tables, lists, quotes, code and explicit hard breaks.
export function normalizeMarkdownParagraphs(markdown: string): string {
  const root = unified().use(remarkParse).use(remarkGfm).parse(markdown);
  const edits: { start: number; end: number; value: string }[] = [];
  function visit(node: Node) {
    if (node.type === "text") {
      const start = node.position?.start.offset;
      const end = node.position?.end.offset;
      if (start === undefined || end === undefined) return;
      const original = markdown.slice(start, end);
      // Only soft line wraps contained in ordinary text nodes.
      const value = original.replace(/[ \t]*\r?\n[ \t]*/g, " ");
      if (value !== original) edits.push({ start, end, value });
      return;
    }
    if (["paragraph", "emphasis", "strong", "delete"].includes(node.type)) {
      for (const child of node.children ?? []) visit(child);
    }
  }
  for (const child of root.children) {
    if (child.type === "paragraph") visit(child);
  }
  let output = markdown;
  for (const { start, end, value } of edits.sort((a, b) => b.start - a.start)) {
    output = output.slice(0, start) + value + output.slice(end);
  }
  return output;
}
