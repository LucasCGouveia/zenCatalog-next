// Provider synthesis deadline + margin for authentication, DB and response.
export const PIPER_DEFAULT_TIMEOUT_MS = 240000;
export const PIPER_MAX_TIMEOUT_MS = 240000;
export const AUDIO_BROWSER_TIMEOUT_MS = 285000;
export const PIPER_CACHE_LEASE_MS = 330000;

export function piperTimeout(raw: string | undefined): number {
  const n = Number(raw);
  return raw && Number.isFinite(n) && n >= 1000 ? Math.min(PIPER_MAX_TIMEOUT_MS, Math.floor(n)) : PIPER_DEFAULT_TIMEOUT_MS;
}
