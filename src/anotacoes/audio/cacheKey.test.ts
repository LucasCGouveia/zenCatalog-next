import test from "node:test";
import assert from "node:assert/strict";
import { audioCacheKey, cacheBudget, isWav } from "./cacheKey";
test("deterministic key independent of part index", () => {
  assert.equal(audioCacheKey("Texto", "gemini", "Kore"), audioCacheKey("Texto", "gemini", "Kore"));
});
test("content, model and voice invalidate independently", () => {
  const key = audioCacheKey("Texto", "gemini", "Kore");
  assert.notEqual(key, audioCacheKey("Texto corrigido", "gemini", "Kore"));
  assert.notEqual(key, audioCacheKey("Texto", "other", "Kore"));
  assert.notEqual(key, audioCacheKey("Texto", "gemini", "Aoede"));
});
test("budget default and explicit zero", () => {
  assert.equal(cacheBudget(undefined), 512 * 1024 * 1024);
  assert.equal(cacheBudget("invalid"), 512 * 1024 * 1024);
  assert.equal(cacheBudget("0"), 0);
  assert.equal(cacheBudget("1048576"), 1048576);
});
test("invalid audio is not cached", () => {
  assert.equal(isWav(Buffer.alloc(100)), false);
  const wav = Buffer.alloc(100);
  wav.write("RIFF", 0); wav.write("WAVE", 8);
  assert.equal(isWav(wav), true);
});
