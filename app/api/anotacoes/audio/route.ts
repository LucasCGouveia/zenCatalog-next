import { randomUUID } from "node:crypto";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { narrationText, isNarrationMode } from "@/src/anotacoes/audio/narration";
import { effectivePlan } from "@/src/anotacoes/audio/stableParts";
import { isAudioModel, isVoiceForModel, WAVENET_MODEL, PIPER_MODEL } from "@/src/anotacoes/audio/options";
import { PIPER_CACHE_LEASE_MS, piperTimeout } from "@/src/anotacoes/audio/budgets";
import { PiperError, synthesizePiper } from "@/src/anotacoes/audio/piper";
import { readQuota, audioRetrySeconds, type AudioErrorCode } from "@/src/anotacoes/audio/errors";
import { audioCacheKey, isWav, NARRATION_STYLE } from "@/src/anotacoes/audio/cacheKey";
import { readCachedAudio, claimAudio, releaseAudio, storeAudio } from "@/src/anotacoes/audio/persistentCache";

export const runtime = "nodejs";
export const maxDuration = 270;

type Interaction = { status?: string; steps?: { type?: string; content?: { type?: string; data?: string }[] }[] };

export async function POST(request: Request) {
  const requestId = randomUUID();
  const started = Date.now();
  let part: number | undefined;
  let model: string | undefined;
  let lease: { noteId: string; cacheKey: string; leaseToken: string } | undefined;
  function log(level: "info" | "warn" | "error", event: string, data: Record<string, unknown> = {}) {
    console[level](JSON.stringify({ event: "note_audio." + event, requestId, part: part === undefined ? undefined : part + 1, model, durationMs: Date.now() - started, ...data }));
  }
  function fail(status: number, code: AudioErrorCode, message: string, extra: { retryAfterSeconds?: number; upstreamStatus?: number; quotaMetrics?: string[] } = {}) {
    log(status >= 500 ? "error" : "warn", "failed", { status, code, ...extra });
    const headers: Record<string,string> = { "Cache-Control": "no-store", "X-Request-Id": requestId };
    if (extra.retryAfterSeconds !== undefined && extra.retryAfterSeconds > 0) headers["Retry-After"] = String(extra.retryAfterSeconds);
    return Response.json({ error: message, code, requestId, model, retryAfterSeconds: extra.retryAfterSeconds }, { status, headers });
  }

  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return fail(401, "REQUEST_FAILED", "Sua sessão expirou. Entre novamente.");
    const body = await request.json().catch(() => null);
    if (typeof body?.noteId !== "string" || !Number.isInteger(body.part) || body.part < 0) return fail(400, "REQUEST_FAILED", "Solicitação inválida.");
    part = body.part as number;
    const note = await prisma.note.findFirst({
      where: { id: body.noteId, folder: { userId: session.user.id } },
      select: { id: true, title: true, content: true, updatedAt: true, narrationPlan: true },
    });
    if (!note) return fail(404, "REQUEST_FAILED", "Nota não encontrada.");
    const revision = note.updatedAt.toISOString();
    if (body.revision !== undefined && body.revision !== revision) return fail(409, "REQUEST_FAILED", "A nota foi alterada. Reabra a anotação para ouvir a versão atual.");
    if (!note.content.trim()) return fail(400, "REQUEST_FAILED", "A nota não contém texto.");
    if (note.content.length + note.title.length > 60000) return fail(400, "REQUEST_FAILED", "Divida notas com mais de 60 mil caracteres para ouvir.");
    const mode = body.mode === undefined ? "classic" : body.mode;
    if (!isNarrationMode(mode)) return fail(400, "REQUEST_FAILED", "Modo de narração inválido.");
    const parts = effectivePlan(narrationText(note.title,note.content),note.narrationPlan)[mode];
    const text = parts[part];
    if (!text) return fail(400, "REQUEST_FAILED", "Trecho inválido.");
    const settings = await prisma.user.findUnique({
      where: { id: session.user.id }, select: { audioModel: true, audioVoice: true },
    });
    if (!settings || !isAudioModel(settings.audioModel) || !isVoiceForModel(settings.audioModel, settings.audioVoice)) return fail(400, "CONFIGURATION", "Revise o modelo e a voz em Configurações.");
    model = settings.audioModel;
    const address = { noteId: note.id, cacheKey: audioCacheKey(text, model, settings.audioVoice) };
    function respond(audio: Uint8Array, cache: "HIT" | "SAVED" | "UNSAVED") {
      return new Response(new Uint8Array(audio), { headers: {
        "Content-Type": "audio/wav", "Cache-Control": "private, no-store",
        "X-Audio-Parts": String(parts.length), "X-Note-Revision": revision,
        "X-Request-Id": requestId, "X-Audio-Cache": cache,
      } });
    }
    const regenerate = body.regenerate === true && body.cacheOnly !== true;
    const cached = regenerate ? null : await readCachedAudio(address);
    if (cached) {
      log("info", "cache_hit", { bytes: cached.byteLength });
      return respond(cached, "HIT");
    }
    if (body.cacheOnly === true) return fail(404, "CACHE_MISS", "Este trecho ainda não tem áudio salvo.");
    const candidate = { ...address, leaseToken: requestId };
    if (!await claimAudio(candidate, regenerate, model === PIPER_MODEL ? PIPER_CACHE_LEASE_MS : 180000)) {
      const ready = regenerate ? null : await readCachedAudio(address);
      if (ready) {
        log("info", "cache_hit", { bytes: ready.byteLength });
        return respond(ready, "HIT");
      }
      return fail(409, "GENERATION_IN_PROGRESS", "Este trecho está sendo gerado em outra sessão. Tente novamente em instantes.", { retryAfterSeconds: 5 });
    }
    lease = candidate;
    log("info", "cache_miss");
    if (model === PIPER_MODEL) {
      log("info", "started", { total: parts.length, characters: text.length, provider: "piper" });
      try {
        log("info","piper_budget",{timeoutMs:piperTimeout(process.env.PIPER_TTS_TIMEOUT_MS)});
        const wav = await synthesizePiper(text, progress => {
          if (progress.completed === 0 || progress.completed % 5 === 0 || progress.completed === progress.total) log("info","piper_progress",progress);
        });
        let saved = false;
        try { saved = await storeAudio(candidate, session.user.id, wav); } catch { log("warn", "cache_write_failed"); }
        log("info", "completed", { bytes: wav.length, total: parts.length, cacheSaved: saved, provider: "piper" });
        return respond(wav, saved ? "SAVED" : "UNSAVED");
      } catch (error) {
        if (!(error instanceof PiperError)) throw error;
        log("warn","piper_error",{code:error.kind,detail:error.message});
        const status = error.kind === "GENERATION_IN_PROGRESS" ? 409 : error.kind === "TIMEOUT" ? 504 : error.kind === "CONFIGURATION" || error.kind === "PROVIDER_UNAVAILABLE" ? 503 : 502;
        return fail(status,error.kind,error.message,{retryAfterSeconds: error.kind === "GENERATION_IN_PROGRESS" ? 5 : error.kind === "PROVIDER_UNAVAILABLE" ? 15 : undefined});
      }
    }
    const cloud = model === WAVENET_MODEL;
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(100000)]);
    let upstream: Response;
    log("info", "started", { total: parts.length, characters: text.length, provider: cloud ? "google-cloud" : "gemini" });
    if (cloud) {
      if (process.env.GOOGLE_CLOUD_TTS_ENABLED !== "true") return fail(503, "CONFIGURATION", "Google Cloud TTS não habilitado no servidor.");
      const project = process.env.GOOGLE_CLOUD_TTS_QUOTA_PROJECT;
      if (!project) return fail(503, "CONFIGURATION", "Projeto de cobrança Cloud TTS não configurado.");
      let token: string | null | undefined;
      try {
        const { google } = await import("googleapis");
        const auth = new google.auth.GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
        token = await auth.getAccessToken();
      } catch {
        return fail(503, "CONFIGURATION", "Credenciais do Google Cloud TTS indisponíveis.");
      }
      if (!token) return fail(503, "CONFIGURATION", "Credenciais do Google Cloud TTS indisponíveis.");
      upstream = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
        method: "POST", signal, cache: "no-store",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token, "x-goog-user-project": project },
        body: JSON.stringify({ input: { text }, voice: { languageCode: "pt-BR", name: settings.audioVoice }, audioConfig: { audioEncoding: "LINEAR16" } }),
      });
    } else {
      const key = process.env.GEMINI_API_KEY;
      if (!key) return fail(503, "CONFIGURATION", "GEMINI_API_KEY não configurada.");
      upstream = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
        method: "POST", signal, cache: "no-store",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          model, input: [{ type: "user_input", content: [{
            type: "text", text,
            annotations: [{ type: "speech_metadata", style: NARRATION_STYLE }],
          }] }],
          response_format: { type: "audio" },
          generation_config: { speech_config: [{ voice: settings.audioVoice }] },
        }),
      });
    }
    if (!upstream.ok) {
      const quota = readQuota(await upstream.json().catch(() => null), upstream.headers.get("Retry-After"));
      const code: AudioErrorCode = upstream.status === 429 ? quota.daily ? "DAILY_QUOTA" : "RATE_LIMIT" :
        upstream.status >= 500 ? "PROVIDER_UNAVAILABLE" : upstream.status === 401 || upstream.status === 403 ? "CONFIGURATION" : "PROVIDER_REJECTED";
      const message = code === "DAILY_QUOTA" ? "O Google informou que a cota diária foi atingida. Consulte os limites do projeto antes de tentar novamente." :
        code === "RATE_LIMIT" ? "O Google limitou temporariamente a geração ou esgotou uma cota. Aguarde e tente este trecho novamente; confira os limites se persistir." :
        code === "PROVIDER_UNAVAILABLE" ? "O serviço de áudio do Google está indisponível. Tente novamente." :
        code === "CONFIGURATION" ? "O Google recusou as credenciais ou permissões. Verifique a configuração da API." : "O Google recusou a geração. Verifique o modelo e a voz.";
      const delay = audioRetrySeconds(code, quota.retryAfterSeconds);
      return fail(upstream.status === 429 ? 429 : 502, code, message, { upstreamStatus: upstream.status, quotaMetrics: quota.quotaMetrics, retryAfterSeconds: delay || undefined });
    }
    const result = await upstream.json();
    const interaction = result as Interaction;
    const data: unknown = cloud ? result.audioContent : interaction.steps?.filter(step => step.type === "model_output").flatMap(step => step.content || []).filter(p => p.type === "audio" && p.data).pop()?.data;
    if (typeof data !== "string" || (!cloud && interaction.status && interaction.status !== "completed")) return fail(502, "INVALID_AUDIO", "Áudio incompleto ou indisponível.");
    const wav = Buffer.from(data, "base64");
    if (!isWav(wav)) return fail(502, "INVALID_AUDIO", "Formato de áudio inesperado.");
    let saved = false;
    try { saved = await storeAudio(candidate, session.user.id, wav); }
    catch { log("warn", "cache_write_failed"); }
    log("info", "completed", { bytes: wav.length, total: parts.length, cacheSaved: saved });
    return respond(wav, saved ? "SAVED" : "UNSAVED");
  } catch (error) {
    if (request.signal.aborted) return fail(499, "REQUEST_FAILED", "Solicitação cancelada.");
    if (error instanceof Error && error.name === "TimeoutError") return fail(504, "TIMEOUT", "O Google demorou demais para gerar o áudio. Tente novamente.");
    return fail(502, "REQUEST_FAILED", "Falha ao gerar áudio. Tente novamente.");
  } finally {
    if (lease) await releaseAudio(lease).catch(() => log("warn", "cache_release_failed"));
  }
}
