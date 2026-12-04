import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { narrationText, splitNarration } from "@/src/anotacoes/audio/narration";
import { isAudioModel, isAudioVoice } from "@/src/anotacoes/audio/options";

export const runtime = "nodejs";
export const maxDuration = 120;

type Interaction = {
  status?: string;
  steps?: { type?: string; content?: { type?: string; data?: string }[] }[];
};

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return Response.json({ error: "Não autorizado" }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (typeof body?.noteId !== "string" || !Number.isInteger(body.part) || body.part < 0) {
    return Response.json({ error: "Solicitação inválida." }, { status: 400 });
  }
  const note = await prisma.note.findFirst({
    where: { id: body.noteId, folder: { userId: session.user.id } },
    select: { title: true, content: true, updatedAt: true },
  });
  if (!note) return Response.json({ error: "Nota não encontrada." }, { status: 404 });
  const revision = note.updatedAt.toISOString();
  // A new playback session may start at any valid part. Once the client receives a
  // revision, subsequent requests must still refer to that same saved note.
  if (body.revision !== undefined && body.revision !== revision) {
    return Response.json({ error: "A nota foi alterada. Reabra a anotação para ouvir a versão atual." }, { status: 409 });
  }
  if (!note.content.trim()) return Response.json({ error: "A nota não contém texto." }, { status: 400 });
  if (note.content.length + note.title.length > 60000) {
    return Response.json({ error: "Divida notas com mais de 60 mil caracteres para ouvir." }, { status: 400 });
  }
  const parts = splitNarration(narrationText(note.title, note.content));
  if (!parts[body.part]) return Response.json({ error: "Trecho inválido." }, { status: 400 });
  const settings = await prisma.user.findUnique({
    where: { id: session.user.id }, select: { audioModel: true, audioVoice: true },
  });
  if (!settings || !isAudioModel(settings.audioModel) || !isAudioVoice(settings.audioVoice)) {
    return Response.json({ error: "Revise o modelo e a voz em Configurações." }, { status: 400 });
  }
  const key = process.env.GEMINI_API_KEY;
  if (!key) return Response.json({ error: "GEMINI_API_KEY não configurada." }, { status: 503 });

  try {
    const upstream = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(110000)]),
      cache: "no-store",
      body: JSON.stringify({
        model: settings.audioModel,
        input: [{ type: "user_input", content: [{
          type: "text", text: parts[body.part],
          annotations: [{ type: "speech_metadata", style: "Natural, calm, clear educational narration in Brazilian Portuguese" }],
        }] }],
        response_format: { type: "audio" },
        generation_config: { speech_config: [{ voice: settings.audioVoice }] },
      }),
    });
    if (!upstream.ok) {
      return Response.json({ error: upstream.status === 429
        ? "Limite do Gemini atingido. Tente novamente mais tarde."
        : "O Google não conseguiu gerar o áudio. Verifique o modelo e a disponibilidade da API." },
        { status: upstream.status === 429 ? 429 : 502 });
    }
    const interaction: Interaction = await upstream.json();
    const audio = interaction.steps?.filter(step => step.type === "model_output")
      .flatMap(step => step.content || []).filter(part => part.type === "audio" && part.data).pop();
    if (!audio?.data || (interaction.status && interaction.status !== "completed")) {
      return Response.json({ error: "Áudio incompleto ou indisponível." }, { status: 502 });
    }
    const wav = Buffer.from(audio.data, "base64");
    if (wav.length <= 44 || wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") {
      return Response.json({ error: "Formato de áudio inesperado." }, { status: 502 });
    }
    return new Response(new Uint8Array(wav), {
      headers: { "Content-Type": "audio/wav", "Cache-Control": "private, no-store",
        "X-Audio-Parts": String(parts.length), "X-Note-Revision": revision },
    });
  } catch {
    return Response.json({ error: "Falha ou tempo limite ao gerar áudio. Tente novamente." }, { status: 502 });
  }
}
