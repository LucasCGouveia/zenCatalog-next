"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import NoteAudioPlayer, { type NoteAudioHandle } from "./NoteAudioPlayer";
import { narrationText, type NarrationMode } from "../audio/narration";
import { effectivePlan } from "../audio/stableParts";
import { paintRanges, sentenceAt, type Playback, type TextRange } from "../audio/review";
import { addReviewMark, getReviewMarks, removeReviewMark, editNarrationSelection } from "../actions/reviewActions";

type Mark = Awaited<ReturnType<typeof getReviewMarks>>["marks"][number];
type Selection = TextRange & { partIndex: number; quote: string };

type SavedNote = Awaited<ReturnType<typeof editNarrationSelection>>["note"];
type StudyProps = { note: { id: string; title: string; content: string; narrationPlan?: unknown }; onNoteEdited?: (note: SavedNote) => void; enabled: boolean; compactSpacing?: boolean; onCompactSpacingChange?: (value: boolean) => void; readingSize?: number; children: ReactNode };
export default function NoteStudyView(props: StudyProps) {
  const [mode, setMode] = useState<NarrationMode>("continuous");
  const [focus, setFocus] = useState<number | null>(null);
  return <StudySession key={JSON.stringify([mode,props.note.title,props.note.content])} {...props} mode={mode} setMode={value => {setFocus(null); setMode(value);}} focus={focus} onEdited={(note,index) => {setFocus(index); props.onNoteEdited?.(note);}} />;
}
function StudySession({ note, enabled, compactSpacing = false, onCompactSpacingChange, readingSize = 18, children, mode, setMode, focus, onEdited, onNoteEdited }: StudyProps & { mode: NarrationMode; setMode: (value: NarrationMode) => void; focus: number | null; onEdited: (note: SavedNote,index: number) => void }) {
  const parts = useMemo(() => effectivePlan(narrationText(note.title,note.content),note.narrationPlan)[mode], [note.title, note.content, note.narrationPlan, mode]);
  const [reading, setReading] = useState(focus !== null);
  const [edit, setEdit] = useState<Selection | null>(null);
  const [replacement, setReplacement] = useState("");
  const [editError, setEditError] = useState("");
  const [editingBusy, setEditingBusy] = useState(false);
  const [position, setPosition] = useState<Playback | null>(null);
  const [follow, setFollow] = useState(true);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [version, setVersion] = useState("");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [saving, setSaving] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const reviews = useRef<HTMLElement>(null);
  const [jumpToReviews, setJumpToReviews] = useState(false);
  useEffect(() => {
    if (reading && jumpToReviews) {
      reviews.current?.scrollIntoView({ block: "start", behavior: "smooth" });
      setJumpToReviews(false);
    }
  }, [reading, jumpToReviews]);
  const player = useRef<NoteAudioHandle>(null);
  const [audioBusy, setAudioBusy] = useState(false);
  useEffect(() => {
    if (focus !== null) panel.current?.querySelector('[data-part="' + focus + '"]')?.scrollIntoView({ block: "start" });
  }, [focus]);
  function playFrom(index: number) {
    if (audioBusy || edit) return;
    setSelection(null);
    window.getSelection()?.removeAllRanges();
    setFollow(true);
    player.current?.playFrom(index);
  }
  const active = position ? position.range && position.range.end <= (parts[position.part]?.length ?? 0) ? position.range : sentenceAt(parts[position.part] || "", position.fraction) : undefined;
  const activePart = position?.part, activeStart = active?.start;
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    getReviewMarks(note.id, mode).then(result => { if (live) { setMarks(result.marks); setVersion(result.version); } })
      .catch(() => { if (live) toast.error("Não foi possível carregar as marcações."); });
    return () => { live = false; };
  }, [enabled, note.id, mode]);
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
      const saved = await addReviewMark(note.id, version, target.partIndex, target.start, target.end, target.quote, mode);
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
  function beginEdit(target: Selection) {
    if (audioBusy || saving || edit || !version || !onNoteEdited) return;
    player.current?.pause(); setFollow(false); setEdit(target); setReplacement(target.quote); setEditError("");
  }
  async function saveEdit() {
    if (!edit || editingBusy || replacement === edit.quote) return;
    setEditingBusy(true); setEditError("");
    try {
      const result = await editNarrationSelection({ noteId: note.id, mode, version, ...edit, replacement, expectedTitle: note.title, expectedContent: note.content });
      toast.success("Correção salva. Áudios não alterados serão reaproveitados.");
      onEdited(result.note,result.partIndex);
    } catch { setEditError("Não foi possível salvar com segurança. Tente uma seleção menor ou reabra a nota se ela mudou."); }
    finally { setEditingBusy(false); }
  }
  if (!enabled) return <>{children}</>;
  const currentMarks = marks.filter(m => m.version === version);
  const currentTarget = active && activePart !== undefined && parts[activePart] && active.end > active.start ? { ...active, partIndex: activePart, quote: parts[activePart].slice(active.start, active.end) } : null;
  return <>
    <NoteAudioPlayer ref={player} noteId={note.id} mode={mode} partCount={parts.length} initialPart={focus ?? 0} onStart={() => setReading(true)} onProgress={setPosition} onBusyChange={setAudioBusy} />
    <div className="shrink-0 border-b border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <div className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5" role="group" aria-label="Modo de leitura">
          <button onClick={() => {setReading(false); setSelection(null);}} aria-pressed={!reading} className={"rounded-md px-2.5 py-1.5 font-medium " + (!reading ? "bg-white shadow-sm text-blue-700" : "hover:bg-white/70")}>Markdown</button>
          <button onClick={() => setReading(true)} aria-pressed={reading} className={"rounded-md px-2.5 py-1.5 font-medium " + (reading ? "bg-white shadow-sm text-blue-700" : "hover:bg-white/70")}>Leitura acompanhada</button>
        </div>
        <label className="flex items-center gap-1.5 whitespace-nowrap" title="Trocar o modo encerra a reprodução atual; os arquivos salvos continuam disponíveis.">
          Narração
          <select aria-label="Modo de narração" disabled={audioBusy || !!edit || saving} value={mode} onChange={e => setMode(e.target.value === "classic" ? "classic" : "continuous")} className="rounded-md border border-slate-200 bg-white px-2 py-1">
            <option value="continuous">Contínua (até 2.400)</option>
            <option value="classic">Clássica (até 1.000)</option>
          </select>
        </label>
        <button onClick={() => {setFollow(false); setReading(true); setJumpToReviews(true);}} className="rounded px-2 py-1.5 font-medium text-amber-800 hover:bg-amber-50">Revisões ({marks.length})</button>
        {reading && <>
          <button title="Marcar o texto selecionado em um único trecho" onMouseDown={e => e.preventDefault()} disabled={!version || !selection || saving} onClick={() => mark(selection)} className="rounded bg-yellow-200 px-2.5 py-1.5 font-medium text-yellow-950 disabled:opacity-40">Marcar seleção</button>
          <button title="Marcar a frase atual (sincronizada quando houver tempos reais)" disabled={!version || !currentTarget || saving} onClick={() => mark(currentTarget)} className="rounded bg-yellow-100 px-2.5 py-1.5 font-medium text-yellow-950 disabled:opacity-40">Marcar frase</button>
          {onNoteEdited && <button onMouseDown={e => e.preventDefault()} disabled={!selection || !version || audioBusy || saving || !!edit} onClick={() => selection && beginEdit(selection)} className="rounded border border-blue-200 px-2.5 py-1.5 font-medium text-blue-700 disabled:opacity-40">Editar seleção</button>}
          <label className="flex items-center gap-1.5 whitespace-nowrap"><input type="checkbox" checked={follow} onChange={e => {setFollow(e.target.checked); if(e.target.checked) {setSelection(null); window.getSelection()?.removeAllRanges();}}} /> Seguir leitura</label>
          {selection && <button onClick={() => {setSelection(null); window.getSelection()?.removeAllRanges();}} className="text-blue-700">Limpar seleção</button>}
        </>}
        {onCompactSpacingChange && <label className="flex items-center gap-1.5 whitespace-nowrap" title="Reduz o espaçamento visual sem modificar a anotação"><input type="checkbox" checked={compactSpacing} onChange={e => onCompactSpacingChange(e.target.checked)} /> Espaçamento compacto</label>}
        {reading && <span className="ml-auto flex items-center gap-2 text-[11px] text-slate-500" title="Azul: frase atual; áudios sem mapa de tempo usam estimativa. Amarelo: revisão salva."><span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-blue-300"/>{position?.range ? "Leitura sincronizada" : "Leitura estimada"}</span><span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-yellow-300"/>Revisão</span></span>}
      </div>
      {reading && selection && <p className="mt-1 truncate text-slate-600" title={selection.quote}>Selecionado: {selection.quote}</p>}
    </div>
    {edit && <div className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/60 p-3" role="dialog" aria-modal="true" aria-label="Editar trecho">
      <section className="w-full max-w-4xl rounded-xl bg-white p-4 text-slate-800 shadow-xl space-y-3">
        <h3 className="text-lg font-bold">Editar texto do trecho {edit.partIndex + 1}</h3>
        <p className="text-sm text-slate-600">Corrige a anotação original e mantém a divisão dos demais trechos. O novo áudio será gerado apenas ao ouvir novamente.</p>
        <textarea aria-label="Texto corrigido" autoFocus value={replacement} onChange={e => setReplacement(e.target.value)} disabled={editingBusy} maxLength={2400} rows={Math.min(12,Math.max(4,Math.ceil(edit.quote.length/100)))} className="w-full resize-y rounded border border-slate-300 p-3 text-base leading-relaxed" />
        {editError && <p role="alert" className="text-sm text-red-700">{editError}</p>}
        <div className="flex justify-end gap-2 text-sm"><button disabled={editingBusy} onClick={() => setEdit(null)} className="rounded px-3 py-2 text-slate-600">Cancelar</button><button disabled={editingBusy || replacement === edit.quote} onClick={saveEdit} className="rounded bg-blue-600 px-3 py-2 font-medium text-white disabled:opacity-40">{editingBusy ? "Salvando..." : "Salvar correção"}</button></div>
      </section>
    </div>}
    {reading ? <>
      <div ref={panel} className={"min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2 sm:px-5 text-slate-800 " + (compactSpacing ? "space-y-2" : "space-y-3")} style={{ fontSize: readingSize }}>
        {parts.map((text,index) => <div key={index} className={"mx-auto w-full max-w-7xl rounded-lg border px-3 py-2 sm:px-5 sm:py-3 " + (activePart === index ? "border-blue-400 bg-blue-50/40" : "border-slate-200")}>
          <div className="flex flex-wrap items-center justify-between gap-1 mb-1 select-none">
            <span className="text-xs font-semibold text-slate-500">Trecho {index+1} de {parts.length}{activePart === index ? " · Trecho atual" : ""}</span>
            <div className="flex gap-1 items-center">{onNoteEdited && <button disabled={audioBusy || saving || !!edit || !version} onClick={() => beginEdit({partIndex:index,start:0,end:text.length,quote:text})} className="rounded px-2 py-1 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-40">Editar trecho</button>}<button disabled={audioBusy || !!edit} onClick={() => playFrom(index)} aria-label={"Ouvir do trecho " + (index+1)} className="text-sm font-semibold text-blue-700 rounded-lg px-2 py-1 hover:bg-blue-100 disabled:opacity-40">▶ Ouvir daqui</button><button disabled={audioBusy || !!edit} onClick={() => player.current?.recreate(index)} className="rounded px-2 py-1 text-sm font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-40">Recriar áudio</button></div>
          </div>
          <div data-part={index} className="whitespace-pre-wrap break-words" style={{ lineHeight: compactSpacing ? 1.35 : 1.55 }}>{paintRanges(text, currentMarks.filter(m => m.partIndex === index), activePart === index ? active : undefined).map(piece => <span key={piece.start} data-active-sentence={piece.active ? "true" : undefined}
            className={(piece.marked ? "bg-yellow-200 text-slate-900 " : piece.active ? "bg-blue-200 text-slate-900 " : "") + (piece.active ? "underline decoration-blue-500 decoration-2 underline-offset-4" : "")}>{piece.text}</span>)}</div>
        </div>)}
        <section ref={reviews} className="mx-auto w-full max-w-7xl border-t pt-3 space-y-3">
          <h3 className="font-bold">Marcações para revisar ({marks.length})</h3>
          {!marks.length && <p className="text-sm text-slate-500">Nenhuma marcação ainda.</p>}
          {marks.map(m => <div key={m.id} className="flex items-start gap-2 bg-yellow-50 rounded-lg p-3">
            <div className="flex-1 min-w-0">
              {m.version !== version ? <p className="text-xs text-amber-800 font-bold">Outra versão ou divisão — confira no modo original</p> :
                <button onClick={() => {setFollow(false); panel.current?.querySelector('[data-part="' + m.partIndex + '"]')?.scrollIntoView({block:"center",behavior:"smooth"});}} className="text-xs text-blue-700 font-bold">Ir ao trecho {m.partIndex+1}</button>}
              <p className="text-sm whitespace-pre-wrap break-words">{m.quote}</p>
            </div>
            {onNoteEdited && m.version === version && <button disabled={audioBusy || saving || !!edit} onClick={() => beginEdit({partIndex:m.partIndex,start:m.start,end:m.end,quote:m.quote})} className="p-2 text-blue-700 hover:text-blue-900 disabled:opacity-40">Corrigir</button>}
            <button disabled={saving || !!edit} onClick={() => remove(m.id)} className="p-2 text-slate-600 hover:text-red-600">Remover</button>
          </div>)}
        </section>
      </div>
    </> : children}
  </>;
}
