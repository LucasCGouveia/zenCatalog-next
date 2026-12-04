"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Headphones, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import type { Playback } from "../audio/review";

export type NoteAudioHandle = { playFrom: (index: number) => void };
type Props = {
  noteId: string;
  partCount: number;
  onStart?: () => void;
  onProgress?: (position: Playback) => void;
  onBusyChange?: (busy: boolean) => void;
};

const NoteAudioPlayer = forwardRef<NoteAudioHandle, Props>(function NoteAudioPlayer({ noteId, partCount, onStart, onProgress, onBusyChange }, ref) {
  const [source, setSource] = useState("");
  const [part, setPart] = useState(0);
  const [total, setTotal] = useState(partCount);
  const [chosenPart, setChosenPart] = useState(0);
  const [busy, setBusy] = useState(false);
  const cache = useRef(new Map<number, string>());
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

  async function load(index: number) {
    if (pending.current || !Number.isInteger(index) || index < 0 || index >= total) return;
    setChosenPart(index);
    onStart?.();
    audio.current?.pause();
    const cached = cache.current.get(index);
    if (cached) {
      setPart(index);
      setSource(cached);
      if (source === cached && audio.current) {
        audio.current.currentTime = 0;
        void audio.current.play().catch(() => toast.info("Pressione reproduzir para continuar."));
      }
      onProgress?.({ part: index, fraction: 0 });
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    onBusyChange?.(true);
    try {
      const response = await fetch("/api/anotacoes/audio", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ noteId, part: index, revision: revision.current || undefined }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        throw new Error(error?.error || "Erro ao gerar áudio.");
      }
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      cache.current.set(index, url);
      revision.current = response.headers.get("X-Note-Revision") || "";
      setTotal(Number(response.headers.get("X-Audio-Parts")) || 1);
      setPart(index);
      setSource(url);
      onProgress?.({ part: index, fraction: 0 });
    } catch (error) {
      if (!controller.signal.aborted) toast.error(error instanceof Error ? error.message : "Erro ao gerar áudio.");
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
        onBusyChange?.(false);
      }
    }
  }
  useImperativeHandle(ref, () => ({ playFrom: index => { void load(index); } }));
  return (
    <div className="border-b border-slate-100 bg-blue-50/40 px-4 py-3 text-slate-700">
      {total > 1 && <div className="flex flex-wrap items-center gap-2 mb-2 text-sm">
        <label className="flex items-center gap-2">Começar pelo trecho
          <select aria-label="Começar pelo trecho" disabled={busy} value={chosenPart} onChange={e => setChosenPart(Number(e.target.value))} className="border border-slate-200 bg-white rounded-lg px-2 py-1.5">
            {Array.from({ length: total }, (_, i) => <option key={i} value={i}>{i + 1} de {total}</option>)}
          </select>
        </label>
        {source && <button disabled={busy} onClick={() => load(chosenPart)} className="text-blue-700 font-semibold rounded px-2 py-1 hover:bg-blue-100 disabled:opacity-50">Ouvir daqui</button>}
      </div>}
      {!source ? (
        <button disabled={busy} onClick={() => load(chosenPart)}
          className="flex items-center gap-2 rounded-lg px-3 py-2 text-blue-700 font-semibold hover:bg-blue-100 disabled:opacity-60">
          {busy ? <LoaderCircle className="animate-spin" size={18} /> : <Headphones size={18} />}
          {busy ? "Gerando áudio..." : chosenPart > 0 ? "Ouvir do trecho " + (chosenPart + 1) : "Ouvir anotação"}
        </button>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="font-semibold">Trecho {part + 1} de {total}</span>
            <button disabled={busy || part === 0} onClick={() => load(part - 1)} className="disabled:opacity-40 text-blue-700">Anterior</button>
            <button disabled={busy || part + 1 >= total} onClick={() => load(part + 1)} className="disabled:opacity-40 text-blue-700">Próximo</button>
            {busy && <span role="status">Gerando trecho {chosenPart + 1}...</span>}
          </div>
          {/* Preserve the media element across parts so volume and mute are not reset. */}
          <audio ref={audio} src={source} controls autoPlay preload="metadata"
            className="w-full"
            onPlay={e => { const a = e.currentTarget; onStart?.(); onProgress?.({ part, fraction: a.duration > 0 ? a.currentTime / a.duration : 0 }); }}
            onTimeUpdate={e => { const a = e.currentTarget; if (a.duration > 0 && Number.isFinite(a.duration)) onProgress?.({ part, fraction: a.currentTime / a.duration }); }}
            onEnded={() => { if (part + 1 < total) void load(part + 1); }} />
        </div>
      )}
    </div>
  );
});

export default NoteAudioPlayer;
