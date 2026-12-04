import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMarkdownParagraphs as normalize } from "./normalizeMarkdownParagraphs";

test("join soft line wraps without collapsing separate paragraphs", () => {
  assert.equal(normalize("Primeira frase que foi\nquebrada no meio.\n\nSegundo parágrafo.\r\nOutra frase."), "Primeira frase que foi quebrada no meio.\n\nSegundo parágrafo. Outra frase.");
});
test("preserve Markdown structure and intentional hard breaks", () => {
  const input = [
    "# Título", "", "- item um", "  continuação", "- item dois", "",
    "> citação", "> outra linha", "", "| A | B |", "|---|---|", "| 1 | 2 |", "",
    "~~~js", "const a = 1;", "const b = 2;", "~~~", "",
    "Primeiro verso  ", "Segundo verso", "", "    código", "    indentado",
  ].join("\n");
  assert.equal(normalize(input), input);
});
test("preserve inline syntax while joining prose", () => {
  assert.equal(normalize("Uma **frase\nlonga** com [link](https://example.com)\ne destaque."), "Uma **frase longa** com [link](https://example.com) e destaque.");
});
test("normalization is idempotent and preserves whitespace in code spans", () => {
  const text = "Texto com \u0060código\nem linha\u0060 e\ncontinuação.";
  const result = "Texto com \u0060código\nem linha\u0060 e continuação.";
  assert.equal(normalize(text), result);
  assert.equal(normalize(result), result);
});
