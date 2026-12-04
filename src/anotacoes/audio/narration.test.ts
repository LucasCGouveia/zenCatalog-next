import test from "node:test";
import assert from "node:assert/strict";
import { narrationText, splitNarration } from "./narration";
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
