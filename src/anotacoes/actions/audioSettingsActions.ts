"use server";

import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { DEFAULT_AUDIO_MODEL, isAudioModel, isVoiceForModel, voicesForModel, WAVENET_MODEL, PIPER_MODEL } from "../audio/options";

export async function getAudioSettings() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new Error("Não autorizado");
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: session.user.id },
    select: { audioModel: true, audioVoice: true },
  });
  const audioModel = isAudioModel(user.audioModel) ? user.audioModel : DEFAULT_AUDIO_MODEL;
  return {
    audioModel,
    audioVoice: isVoiceForModel(audioModel, user.audioVoice) ? user.audioVoice : voicesForModel(audioModel)[0].id,
    piperEnabled: process.env.PIPER_TTS_ENABLED === "true" && !!process.env.PIPER_TTS_URL?.trim(),
    cloudEnabled: process.env.GOOGLE_CLOUD_TTS_ENABLED === "true",
  };
}

export async function saveAudioSettings(audioModel: string, audioVoice: string) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new Error("Não autorizado");
  if (!isAudioModel(audioModel) || !isVoiceForModel(audioModel, audioVoice)) throw new Error("Modelo ou voz inválidos");
  if (audioModel === PIPER_MODEL && (process.env.PIPER_TTS_ENABLED !== "true" || !process.env.PIPER_TTS_URL?.trim())) throw new Error("Piper não habilitado no servidor");
  if (audioModel === WAVENET_MODEL && process.env.GOOGLE_CLOUD_TTS_ENABLED !== "true") throw new Error("Cloud TTS não habilitado no servidor");
  await prisma.user.update({ where: { id: session.user.id }, data: { audioModel, audioVoice } });
}
