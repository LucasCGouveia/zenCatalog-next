"use server";

import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { DEFAULT_AUDIO_MODEL, DEFAULT_AUDIO_VOICE, isAudioModel, isAudioVoice } from "../audio/options";

export async function getAudioSettings() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new Error("Não autorizado");
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: session.user.id },
    select: { audioModel: true, audioVoice: true },
  });
  return {
    audioModel: isAudioModel(user.audioModel) ? user.audioModel : DEFAULT_AUDIO_MODEL,
    audioVoice: isAudioVoice(user.audioVoice) ? user.audioVoice : DEFAULT_AUDIO_VOICE,
  };
}

export async function saveAudioSettings(audioModel: string, audioVoice: string) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new Error("Não autorizado");
  if (!isAudioModel(audioModel) || !isAudioVoice(audioVoice)) throw new Error("Modelo ou voz inválidos");
  await prisma.user.update({ where: { id: session.user.id }, data: { audioModel, audioVoice } });
}
