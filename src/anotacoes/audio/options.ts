export const AUDIO_MODELS = [
  { id: "gemini-3.8-flash-lite-tts", label: "Gemini 3.8 Flash-Lite TTS — leitura econômica" },
  { id: "gemini-3.8-flash-tts", label: "Gemini 3.8 Flash TTS — narração expressiva" },
] as const;

export const AUDIO_VOICES = [
  { id: "Kore", label: "Kore — firme" },
  { id: "Aoede", label: "Aoede — suave" },
  { id: "Charon", label: "Charon — informativa" },
  { id: "Puck", label: "Puck — enérgica" },
  { id: "Sulafat", label: "Sulafat — acolhedora" },
] as const;

export const DEFAULT_AUDIO_MODEL = AUDIO_MODELS[0].id;
export const DEFAULT_AUDIO_VOICE = AUDIO_VOICES[0].id;
export function isAudioModel(value: unknown): value is string {
  return AUDIO_MODELS.some(model => model.id === value);
}
export function isAudioVoice(value: unknown): value is string {
  return AUDIO_VOICES.some(voice => voice.id === value);
}
