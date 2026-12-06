export type AudioErrorCode = "RATE_LIMIT" | "DAILY_QUOTA" | "PROVIDER_UNAVAILABLE" | "PROVIDER_REJECTED" | "CONFIGURATION" | "TIMEOUT" | "INVALID_AUDIO" | "REQUEST_FAILED" | "CACHE_MISS" | "GENERATION_IN_PROGRESS";
export type QuotaInfo = { daily: boolean; retryAfterSeconds?: number; quotaMetrics: string[] };
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
export function readQuota(payload: unknown, retryAfter: string | null, now = Date.now()): QuotaInfo {
  const err = record(record(payload).error);
  const details = Array.isArray(err.details) ? err.details : [];
  const metrics = new Set<string>();
  let delay: number | undefined;
  const accept = (seconds: number) => {
    if (Number.isFinite(seconds) && seconds >= 0) delay = Math.max(delay ?? 0, Math.ceil(seconds));
  };
  if (retryAfter) {
    if (/^\d+$/.test(retryAfter)) accept(Number(retryAfter));
    else accept((Date.parse(retryAfter) - now) / 1000);
  }
  for (const value of details) {
    const detail = record(value);
    if (typeof detail.retryDelay === "string" && /^\d+(?:\.\d+)?s$/.test(detail.retryDelay)) accept(parseFloat(detail.retryDelay));
    if (Array.isArray(detail.violations)) for (const item of detail.violations) {
      const v = record(item);
      for (const field of [v.quotaMetric, v.quotaId]) {
        if (typeof field === "string" && /^[a-zA-Z0-9_./-]{1,180}$/.test(field)) metrics.add(field);
      }
    }
  }
  // Do not copy provider messages, which may contain input text or credentials.
  const daily = [...metrics].some(m => /per.?day|daily|requests.?day/i.test(m));
  return { daily, retryAfterSeconds: delay, quotaMetrics: [...metrics].slice(0, 10) };
}
export function audioRetrySeconds(code: AudioErrorCode, suggested?: number): number {
  if (code === "DAILY_QUOTA") return suggested ?? 0;
  return Math.max(suggested ?? 0, code === "RATE_LIMIT" ? 60 : code === "PROVIDER_UNAVAILABLE" ? 15 : 0);
}
