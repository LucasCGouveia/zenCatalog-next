
import test from "node:test";
import assert from "node:assert/strict";
import { readQuota, audioRetrySeconds } from "./errors";
import { isVoiceForModel, WAVENET_MODEL } from "./options";
test("daily quota recognized from safe quota ID", () => {
  const info = readQuota({error:{details:[{violations:[{quotaId:"GenerateRequestsPerDayPerProject",quotaMetric:"generativelanguage.googleapis.com/generate_content_free_tier_requests"}]}]}},null);
  assert.equal(info.daily,true);
  assert.equal(audioRetrySeconds("DAILY_QUOTA",info.retryAfterSeconds),0);
});
test("retry uses larger delay and fallback without claiming a quota reset", () => {
  const info = readQuota({error:{details:[{retryDelay:"42.2s"}]}},"30");
  assert.equal(info.retryAfterSeconds,43);
  assert.equal(audioRetrySeconds("RATE_LIMIT",info.retryAfterSeconds),60);
  assert.equal(audioRetrySeconds("RATE_LIMIT",120),120);
});
test("retry header date and malformed payload", () => {
  const now = Date.parse("2026-12-04T00:00:00Z");
  assert.equal(readQuota(null,"Fri, 04 Dec 2026 00:02:00 GMT",now).retryAfterSeconds,120);
  assert.equal(readQuota({error:{details:"invalid"}},"invalid",now).retryAfterSeconds,undefined);
});
test("validate provider-specific voices", () => {
  assert.equal(isVoiceForModel(WAVENET_MODEL,"pt-BR-Wavenet-A"),true);
  assert.equal(isVoiceForModel(WAVENET_MODEL,"Kore"),false);
  assert.equal(isVoiceForModel("gemini-3.8-flash-lite-tts","pt-BR-Wavenet-A"),false);
});
