"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import NoteAudioPlayer, { type NoteAudioHandle } from "./NoteAudioPlayer";
import { narrationText, splitNarration } from "../audio/narration";
import { paintRanges, sentenceAt, type Playback, type TextRange } from "../audio/review";
import { addReviewMark, getReviewMarks, removeReviewMark } from "../actions/reviewActions";

type Mark = Awaited<ReturnType<typeof getReviewMarks>>["marks"][number];
type Selection = TextRange & { partIndex: number; quote: string };

export default function NoteStudyView({ note, enabled, compactSpacing = false, children }: { note: { id: string; title: string; content: string }; enabled: boolean; compactSpacing?: boolean; children: ReactNode }) {
  const parts = useMemo(() => splitNarration(narrationText(note.title, note.content)), [note.title, note.content]);
  const [reading, setReading] = useState(false);
  const [position, setPosition] = useState<Playback | null>(null);
  const [follow, setFollow] = useState(true);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [version, setVersion] = useState("");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [saving, setSaving] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const player = useRef<NoteAudioHandle>(null);
  const [audioBusy, setAudioBusy] = useState(false);
  function playFrom(index: number) {
    if (audioBusy) return;
    setSelection(null);
    window.getSelection()?.removeAllRanges();
    setFollow(true);
    player.current?.playFrom(index);
  }
  const active = position ? sentenceAt(parts[position.part] || "", position.fraction) : undefined;
  const activePart = position?.part, activeStart = active?.start;
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    getReviewMarks(note.id).then(result => { if (live) { setMarks(result.marks); setVersion(result.version); } })
      .catch(() => { if (live) toast.error("Não foi possível carregar as marcações."); });
    return () => { live = false; };
  }, [enabled, note.id]);
  useEffect(() => {
    if (!reading || !follow || activePart === undefined || selection || !window.getSelection()?.isCollapsed) return;
    panel.current?.querySelector('[data-active-sentence="true"]')?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [activePart, activeStart, follow, reading, selection]);

  useEffect(() => {
    if (!reading) return;
    function capture() {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount !== 1) return;
      const range = sel.getRangeAt(0);
      if (!panel.current?.contains(range.commonAncestorContainer)) return;
      const element = (node: Node) => (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>("[data-part]");
      const first = element(range.startContainer), last = element(range.endContainer);
      if (!first || first !== last) { setSelection(null); return; }
      const partIndex = Number(first.dataset.part);
      const before = document.createRange();
      before.selectNodeContents(first);
      before.setEnd(range.startContainer, range.startOffset);
      const start = before.toString().length;
      before.setEnd(range.endContainer, range.endOffset);
      const end = before.toString().length;
      const quote = parts[partIndex]?.slice(start,end);
      if (quote?.trim()) {
        setSelection(old => old?.partIndex === partIndex && old.start === start && old.end === end ? old : { partIndex, start, end, quote });
        setFollow(false);
      }
    }
    document.addEventListener("selectionchange", capture);
    return () => document.removeEventListener("selectionchange", capture);
  }, [reading, parts]);

  async function mark(target: Selection | null) {
    if (!target || !version || saving) return;
    setSaving(true);
    try {
      const saved = await addReviewMark(note.id, version, target.partIndex, target.start, target.end, target.quote);
      setMarks(old => old.some(m => m.id === saved.id) ? old : [...old, saved]);
      setSelection(null);
      window.getSelection()?.removeAllRanges();
      toast.success("Trecho marcado para revisão.");
    } catch { toast.error("Não foi possível salvar a marcação. Reabra a nota se ela foi editada."); }
    finally { setSaving(false); }
  }
  async function remove(id: string) {
    setSaving(true);
    try { await removeReviewMark(note.id, id); setMarks(old => old.filter(m => m.id !== id)); }
    catch { toast.error("Não foi possível remover a marcação."); }
    finally { setSaving(false); }
  }
  if (!enabled) return <>{children}</>;
  const currentMarks = marks.filter(m => m.version === version);
  const currentTarget = active && activePart !== undefined && parts[activePart] && active.end > active.start ? { ...active, partIndex: activePart, quote: parts[activePart].slice(active.start, active.end) } : null;
  return <>
    <NoteAudioPlayer ref={player} noteId={note.id} partCount={parts.length} onStart={() => setReading(true)} onProgress={setPosition} onBusyChange={setAudioBusy} />
    <div className="flex flex-wrap gap-2 items-center px-4 py-2 border-b border-slate-100 text-sm text-slate-700">
      <button onClick={() => {setReading(false); setSelection(null);}} aria-pressed={!reading} className="px-2 py-1 rounded hover:bg-slate-100">Markdown</button>
      <button onClick={() => setReading(true)} aria-pressed={reading} className="px-2 py-1 rounded hover:bg-blue-50">Leitura acompanhada</button>
      <button onClick={() => setReading(true)} className="px-2 py-1 text-amber-800">Revisões ({marks.length})</button>
    </div>
    {reading ? <>
      <div className="border-b border-slate-100 p-3 flex flex-wrap items-center gap-2 text-sm text-slate-700">
        <button onMouseDown={e => e.preventDefault()} disabled={!version || !selection || saving} onClick={() => mark(selection)} className="bg-yellow-200 text-yellow-950 rounded px-3 py-2 disabled:opacity-40">Marcar seleção</button>
        <button disabled={!version || !currentTarget || saving} onClick={() => mark(currentTarget)} className="bg-yellow-100 text-yellow-950 rounded px-3 py-2 disabled:opacity-40">Marcar frase atual</button>
        <label className="flex items-center gap-1"><input type="checkbox" checked={follow} onChange={e => {setFollow(e.target.checked); if(e.target.checked) {setSelection(null); window.getSelection()?.removeAllRanges();}}} /> Acompanhar rolagem</label>
        {selection && <button onClick={() => {setSelection(null); window.getSelection()?.removeAllRanges();}} className="text-blue-700">Limpar seleção</button>}
        <p className="w-full text-xs text-slate-500">Azul: frase estimada pelo tempo do áudio. Amarelo: revisão salva. Selecione texto dentro de um único trecho.</p>
        {selection && <p className="w-full text-xs text-slate-700 truncate">Selecionado: {selection.quote}</p>}
      </div>
      <div ref={panel} className={"min-h-0 flex-1 overflow-y-auto p-4 sm:p-8 text-slate-800 " + (compactSpacing ? "space-y-2" : "space-y-5")}>
        {parts.map((text,index) => <div key={index} className={"max-w-3xl mx-auto rounded-xl border p-4 " + (activePart === index ? "border-blue-400 bg-blue-50/40" : "border-slate-200")}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2 select-none">
            <span className="text-xs font-semibold text-slate-500">Trecho {index+1} de {parts.length}{activePart === index ? " · Trecho atual" : ""}</span>
            <button disabled={audioBusy} onClick={() => playFrom(index)} aria-label={"Ouvir do trecho " + (index+1)} className="text-sm font-semibold text-blue-700 rounded-lg px-2 py-1 hover:bg-blue-100 disabled:opacity-40">▶ Ouvir daqui</button>
          </div>
          <div data-part={index} className={"whitespace-pre-wrap break-words " + (compactSpacing ? "leading-snug" : "leading-relaxed")}>{paintRanges(text, currentMarks.filter(m => m.partIndex === index), activePart === index ? active : undefined).map(piece => <span key={piece.start} data-active-sentence={piece.active ? "true" : undefined}
            className={(piece.marked ? "bg-yellow-200 text-slate-900 " : piece.active ? "bg-blue-200 text-slate-900 " : "") + (piece.active ? "underline decoration-blue-500 decoration-2 underline-offset-4" : "")}>{piece.text}</span>)}</div>
        </div>)}
        <section className="max-w-3xl mx-auto border-t pt-4 space-y-3">
          <h3 className="font-bold">Marcações para revisar ({marks.length})</h3>
          {!marks.length && <p className="text-sm text-slate-500">Nenhuma marcação ainda.</p>}
          {marks.map(m => <div key={m.id} className="flex items-start gap-2 bg-yellow-50 rounded-lg p-3">
            <div className="flex-1 min-w-0">
              {m.version !== version ? <p className="text-xs text-amber-800 font-bold">Versão anterior — confira após editar</p> :
                <button onClick={() => {setFollow(false); panel.current?.querySelector('[data-part="' + m.partIndex + '"]')?.scrollIntoView({block:"center",behavior:"smooth"});}} className="text-xs text-blue-700 font-bold">Ir ao trecho {m.partIndex+1}</button>}
              <p className="text-sm whitespace-pre-wrap break-words">{m.quote}</p>
            </div>
            <button disabled={saving} onClick={() => remove(m.id)} className="p-2 text-slate-600 hover:text-red-600">Remover</button>
          </div>)}
        </section>
      </div>
    </> : children}
  </>;
}
