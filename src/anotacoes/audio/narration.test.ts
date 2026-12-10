import test from "node:test";
import assert from "node:assert/strict";
import { narrationText, splitNarration, splitContinuousNarration, relocateReview, narrationParts } from "./narration";
import { isAudioModel, isAudioVoice } from "./options";

test("remove common Markdown without losing text", () => {
  const text = narrationText("Aula", "# Título\n\n- **Importante**\n- [Referência](https://example.org)");
  assert.equal(text, "Aula.\n\nTítulo\n\nImportante\nReferência");
});
test("split long text without silently truncating it", () => {
  const text = "Uma frase de estudo. ".repeat(200).trim();
  const parts = splitNarration(text, 100);
  assert.ok(parts.every(part => part.length <= 100));
  assert.equal(parts.join(" "), text);
});
test("reject unsupported settings", () => {
  assert.equal(isAudioModel("other-model"), false);
  assert.equal(isAudioModel("gemini-3.8-flash-lite-tts"), true);
  assert.equal(isAudioVoice("Kore"), true);
  assert.equal(isAudioVoice("invalid"), false);
});

test("continuous mode keeps nearby consecutive dialogue together", () => {
  const intro = "A equipe entrou na sala. ".repeat(70).trim();
  const first = "— Precisamos partir agora. ".repeat(9).trim();
  const second = "— Estou pronto. ".repeat(10).trim();
  const text = [intro, first, second, "O grupo saiu. ".repeat(120).trim()].join("\n\n");
  const parts = splitContinuousNarration(text);
  assert.ok(parts.some(p => p.includes(first) && p.includes(second)));
  assert.ok(parts.every(p => p.length <= 2400 && new TextEncoder().encode(p).length <= 4800));
  assert.equal(parts.join(" ").replace(/\s+/g," "),text.replace(/\s+/g," "));
});
test("continuous mode handles long paragraphs and Unicode without truncation", () => {
  const text = "😀".repeat(4000);
  const parts = splitContinuousNarration(text);
  assert.equal(parts.join(""),text);
  assert.ok(parts.every(p => !/[\uD800-\uDBFF]$/.test(p) && new TextEncoder().encode(p).length <= 4800));
  assert.deepEqual(narrationParts("teste","classic"), ["teste"]);
});
test("relocate existing marks by exact source position, even repeated quotes", () => {
  const text = "repetido. ".repeat(200).trim();
  const from = splitNarration(text);
  const to = splitContinuousNarration(text);
  const mark = {partIndex:1,start:0,end:9,quote:from[1].slice(0,9)};
  const moved = relocateReview(text,from,to,mark);
  assert.ok(moved);
  assert.equal(to[moved.partIndex].slice(moved.start,moved.end),mark.quote);
  assert.ok(moved.start > 900);
});
