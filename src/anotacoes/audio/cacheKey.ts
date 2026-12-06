import { createHash } from "node:crypto";

export const NARRATION_STYLE = "Natural, calm, clear educational narration in Brazilian Portuguese";
// Bump this contract when synthesis instructions or encoding change.
export function audioCacheKey(text: string, model: string, voice: string): string {
  return createHash("sha256").update(JSON.stringify(["note-tts-v1", model, voice, NARRATION_STYLE, "wav", text])).digest("hex");
}
export function isWav(data: Uint8Array): boolean {
  const wav = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  return wav.length > 44 && wav.toString("ascii", 0, 4) === "RIFF" && wav.toString("ascii", 8, 12) === "WAVE";
}
export function cacheBudget(raw: string | undefined): number {
  const value = Number(raw);
  return raw && Number.isSafeInteger(value) && value >= 0 ? value : 512 * 1024 * 1024;
}
