"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Headphones, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import type { Playback } from "../audio/review";
import type { NarrationMode } from "../audio/narration";
import { readTiming, rangeAtTime, type TimedRange } from "../audio/timing";
import { AUDIO_BROWSER_TIMEOUT_MS } from "../audio/budgets";
import { WAVENET_MODEL } from "../audio/options";

export type NoteAudioHandle = { playFrom: (index: number) => void; pause: () => void; recreate: (index: number) => void };
type Props = {
  noteId: string;
  partCount: number;
  mode?: NarrationMode;
  initialPart?: number;
  onStart?: () => void;
  onProgress?: (position: Playback) => void;
  onBusyChange?: (busy: boolean) => void;
};

const NoteAudioPlayer = forwardRef<NoteAudioHandle, Props>(function NoteAudioPlayer({ noteId, partCount, mode = "classic", initialPart = 0, onStart, onProgress, onBusyChange }, ref) {
  const [source, setSource] = useState("");
  const [part, setPart] = useState(0);
  const [total, setTotal] = useState(partCount);
  const [chosenPart, setChosenPart] = useState(Math.min(initialPart,Math.max(0,partCount-1)));
  const [busy, setBusy] = useState(false);
  const [cacheState, setCacheState] = useState<"HIT" | "SAVED" | "UNSAVED" | "MEMORY" | null>(null);
  const cacheOrigins = useRef(new Map<number, "HIT" | "SAVED" | "UNSAVED">());
  type Failure = { index: number; regenerate?: boolean; message: string; status?: number; code?: string; requestId?: string; model?: string; retryAt: number };
  const [failure, setFailure] = useState<Failure | null>(null);
  const [clock, setClock] = useState(0);
  const cooldown = useRef(0);
  const cacheHas = (index: number) => cache.current.has(index);
  useEffect(() => {
    if (!failure?.retryAt) return;
    const tick = () => setClock(Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [failure?.retryAt]);
  const remaining = Math.max(0, Math.ceil(((failure?.retryAt || 0) - clock) / 1000));
  const cache = useRef(new Map<number, string>());
  const timings = useRef(new Map<number,TimedRange[]>());
  const revision = useRef("");
  const pending = useRef<AbortController | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const urls = cache.current;
    return () => {
      pending.current?.abort();
      pending.current = null;
      urls.forEach(url => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  function report(index:number,seconds:number,duration:number) {
    onProgress?.({part:index,fraction:duration>0?seconds/duration:0,range:rangeAtTime(timings.current.get(index),seconds)});
  }
  function recreate(index:number) {
    if(pending.current || Date.now()<cooldown.current) {toast.warning("Aguarde a geração ou o prazo para tentar novamente.");return;}
    if(window.confirm("Recriar somente o trecho "+(index+1)+"? O provedor selecionado será chamado novamente. O áudio anterior será preservado se a geração falhar.")) void load(index,true);
  }
  async function load(index: number, regenerate = false) {
    if (pending.current || !Number.isInteger(index) || index < 0 || index >= total) return;
    const cacheOnly = Date.now() < cooldown.current;
    if(regenerate && cacheOnly) return;
    if ((!cacheHas(index) || regenerate) && !cacheOnly) setFailure(null);
    setChosenPart(index);
    onStart?.();
    audio.current?.pause();
    const cached = cache.current.get(index);
    if (cached && !regenerate) {
      setCacheState(cacheOrigins.current.get(index) === "UNSAVED" ? "UNSAVED" : "MEMORY");
      setPart(index);
      setSource(cached);
      if (source === cached && audio.current) {
        audio.current.currentTime = 0;
        void audio.current.play().catch(() => toast.info("Pressione reproduzir para continuar."));
      }
      report(index,0,0);
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    onBusyChange?.(true);
    try {
      const response = await fetch("/api/anotacoes/audio", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ noteId, part: index, mode, revision: revision.current || undefined, cacheOnly, regenerate }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(AUDIO_BROWSER_TIMEOUT_MS)]),
      });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        if (cacheOnly && error?.code === "CACHE_MISS") {
          toast.warning("Este trecho ainda não está salvo. Aguarde o prazo indicado para gerar.");
          return;
        }
        const status = response.status;
        const seconds = typeof error?.retryAfterSeconds === "number" && Number.isFinite(error.retryAfterSeconds) ? Math.max(0, error.retryAfterSeconds) : status === 429 && error?.code !== "DAILY_QUOTA" ? 60 : 0;
        const retryAt = seconds ? Date.now() + seconds * 1000 : 0;
        cooldown.current = Math.max(cooldown.current, retryAt);
        if (controller.signal.aborted) return;
        const issue: Failure = { index, regenerate, status, code: error?.code, model: typeof error?.model === "string" ? error.model : undefined, message: typeof error?.error === "string" ? error.error : "Erro ao gerar áudio.", requestId: response.headers.get("X-Request-Id") || undefined, retryAt };
        setClock(Date.now());
        setFailure(issue);
        toast.error(issue.message);
        console.warn("note_audio.failed", { status, part: index + 1, code: issue.code, requestId: issue.requestId });
        return;
      }
      const blob = await response.blob();
      const timing = readTiming(new Uint8Array(await blob.arrayBuffer()));
      if (controller.signal.aborted) return;
      if(timing) timings.current.set(index,timing); else timings.current.delete(index);
      const url = URL.createObjectURL(blob);
      cache.current.set(index, url);
      if(cached && cached!==url) URL.revokeObjectURL(cached);
      const header = response.headers.get("X-Audio-Cache");
      const origin = header === "HIT" || header === "SAVED" ? header : "UNSAVED";
      cacheOrigins.current.set(index, origin);
      setCacheState(origin);
      if (origin === "UNSAVED") toast.warning("Áudio disponível nesta sessão, mas não foi salvo no cache permanente.");
      revision.current = response.headers.get("X-Note-Revision") || "";
      setTotal(Number(response.headers.get("X-Audio-Parts")) || 1);
      setPart(index);
      setSource(url);
      report(index,0,0);
      if(regenerate && origin==="SAVED") toast.success("Áudio do trecho "+(index+1)+" recriado e salvo.");
    } catch (error) {
      if (!controller.signal.aborted) {
        const message = error instanceof Error && error.name === "TimeoutError" ? "O tempo limite para geração do áudio foi atingido. Tente novamente." : "Falha de conexão ao gerar áudio. Verifique a rede e tente novamente.";
        setFailure({ index, regenerate, message, retryAt: 0 });
        toast.error(message);
        console.warn("note_audio.network_error", { part: index + 1 });
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
        onBusyChange?.(false);
      }
    }
  }
  useImperativeHandle(ref, () => ({ playFrom: index => { void load(index); }, pause: () => audio.current?.pause(), recreate }));
  return (
    <div className="shrink-0 border-b border-slate-100 bg-blue-50/40 px-3 py-1.5 text-slate-700">
      {failure && <div role="alert" className="mb-2 max-h-40 overflow-y-auto rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950">
        <p className="font-bold">Reprodução interrompida no trecho {failure.index + 1}{failure.status ? " · HTTP " + failure.status : ""}</p>
        <p className="mt-1">{failure.message}</p>
        {failure.requestId && <p className="text-xs mt-1 break-all">Código de suporte: {failure.requestId}</p>}
        <div className="flex flex-wrap gap-3 items-center mt-2">
          <button disabled={busy || remaining > 0} onClick={() => load(failure.index, failure.regenerate)} className="rounded bg-amber-800 px-3 py-2 text-white font-semibold disabled:opacity-50">{remaining > 0 ? "Tentar novamente em " + remaining + "s" : "Tentar novamente"}</button>
          {failure.status === 429 && <a href={failure.model === WAVENET_MODEL ? "https://console.cloud.google.com/apis/api/texttospeech.googleapis.com/quotas" : "https://aistudio.google.com/rate-limit"} target="_blank" rel="noreferrer" className="underline">Consultar limites do Google</a>}
        </div>
        <p className="mt-1 text-xs">Os áudios salvos podem ser reutilizados sem chamar o provedor. Nenhuma nova geração automática é feita após uma falha.</p>
      </div>}
      <div className="flex flex-col gap-1.5 xl:flex-row xl:items-center">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs shrink-0">
          {total > 1 && <label className="flex items-center gap-1.5 whitespace-nowrap">Trecho
            <select aria-label="Começar pelo trecho" disabled={busy} value={chosenPart} onChange={e => setChosenPart(Number(e.target.value))} className="border border-slate-200 bg-white rounded-md px-2 py-1">
              {Array.from({ length: total }, (_, i) => <option key={i} value={i}>{i + 1} de {total}</option>)}
            </select>
          </label>}
          <button disabled={busy || remaining>0} onClick={() => recreate(chosenPart)} title="Gerar novamente o trecho selecionado, sem apagar os demais" className="rounded border border-blue-200 px-2 py-1 font-medium text-blue-700 disabled:opacity-40">Recriar áudio</button>
          {!source ? (
            <button disabled={busy} onClick={() => load(chosenPart)} className="flex items-center gap-1.5 rounded-md px-2 py-1.5 font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-60">
              {busy ? <LoaderCircle className="animate-spin" size={16} /> : <Headphones size={16} />}
              {busy ? "Gerando áudio..." : chosenPart > 0 ? "Ouvir do trecho " + (chosenPart + 1) : "Ouvir anotação"}
            </button>
          ) : <>
            <button disabled={busy} onClick={() => load(chosenPart)} className="rounded-md px-2 py-1.5 font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50">Ouvir daqui</button>
            <button title="Trecho anterior" disabled={busy || part === 0} onClick={() => load(part - 1)} className="rounded-md px-1.5 py-1 text-blue-700 hover:bg-blue-100 disabled:opacity-40">Anterior</button>
            <button title="Próximo trecho" disabled={busy || part + 1 >= total} onClick={() => load(part + 1)} className="rounded-md px-1.5 py-1 text-blue-700 hover:bg-blue-100 disabled:opacity-40">Próximo</button>
            <span className="font-medium tabular-nums whitespace-nowrap" aria-live="polite">{part + 1}/{total}</span>
            {cacheState && <span title={cacheState === "SAVED" ? "Áudio gerado e salvo" : cacheState === "UNSAVED" ? "Áudio não salvo · apenas nesta sessão" : "Áudio reaproveitado · sem nova geração"} className={cacheState === "UNSAVED" ? "text-amber-700 whitespace-nowrap" : "text-emerald-700 whitespace-nowrap"}>{cacheState === "SAVED" ? "Salvo" : cacheState === "UNSAVED" ? "Não salvo" : "Reaproveitado"}</span>}
            {busy && <span role="status">Carregando {chosenPart + 1}...</span>}
          </>}
        </div>
        {source && <div className="min-w-0 w-full flex-1">
          {/* Preserve the media element across parts so volume and mute are not reset. */}
          <audio ref={audio} src={source} controls autoPlay preload="metadata"
            className="block h-9 w-full"
            onPlay={e => { const a = e.currentTarget; onStart?.(); report(part,a.currentTime,a.duration); }}
            onTimeUpdate={e => { const a = e.currentTarget; if (a.duration > 0 && Number.isFinite(a.duration)) report(part,a.currentTime,a.duration); }}
            onError={() => { if (source && !busy) { cache.current.delete(part); cacheOrigins.current.delete(part); timings.current.delete(part); URL.revokeObjectURL(source); setFailure({ index: part, message: "O navegador não conseguiu reproduzir este áudio.", retryAt: 0 }); } }}
            onEnded={() => { if (part + 1 < total && (!failure || cacheHas(part + 1))) void load(part + 1); }} />
        </div>}
      </div>
    </div>
  );
});

export default NoteAudioPlayer;
