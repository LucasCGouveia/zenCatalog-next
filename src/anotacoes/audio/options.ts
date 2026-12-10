export const WAVENET_MODEL = "google-cloud-wavenet";
export const PIPER_MODEL = "piper-local";
export const PIPER_VOICES = [{ id: "pt-BR-dii", label: "Dii — feminina (local, uso pessoal)" }] as const;
export const AUDIO_MODELS = [
  { id: "gemini-3.8-flash-lite-tts", label: "Gemini 3.8 Flash-Lite TTS — leitura econômica" },
  { id: "gemini-3.8-flash-tts", label: "Gemini 3.8 Flash TTS — narração expressiva" },
  { id: PIPER_MODEL, label: "Piper TTS — local, sem cota do Google" },
  { id: WAVENET_MODEL, label: "Google Cloud WaveNet — franquia mensal (requer faturamento)" },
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

export const WAVENET_VOICES = [
  { id: "pt-BR-Wavenet-A", label: "WaveNet A — feminina" },
  { id: "pt-BR-Wavenet-B", label: "WaveNet B — masculina" },
  { id: "pt-BR-Wavenet-C", label: "WaveNet C — feminina" },
  { id: "pt-BR-Wavenet-D", label: "WaveNet D — feminina" },
  { id: "pt-BR-Wavenet-E", label: "WaveNet E — masculina" },
] as const;
export function voicesForModel(model: string) {
  return model === PIPER_MODEL ? PIPER_VOICES : model === WAVENET_MODEL ? WAVENET_VOICES : AUDIO_VOICES;
}
export function isVoiceForModel(model: string, voice: unknown): voice is string {
  return voicesForModel(model).some(item => item.id === voice);
}
