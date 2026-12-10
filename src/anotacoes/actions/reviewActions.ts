"use server";
import { effectivePlan, replaceNarratedSelection } from "../audio/stableParts";
import { versionOf, remapStoredReviews } from "../audio/planPersistence";
import { revalidatePath } from "next/cache";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { narrationText, isNarrationMode, relocateReview, type NarrationMode } from "../audio/narration";

async function ownedNote(noteId: string, mode: NarrationMode = "classic") {
  if (!isNarrationMode(mode)) throw new Error("Modo inválido");
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new Error("Não autorizado");
  const note = await prisma.note.findFirst({ where: { id: noteId, folder: { userId: session.user.id } }, select: { title: true, content: true, narrationPlan: true } });
  if (!note) throw new Error("Nota não encontrada");
  const text = narrationText(note.title, note.content);
  const plan = effectivePlan(text,note.narrationPlan);
  const parts = plan[mode];
  const other = plan[mode === "classic" ? "continuous" : "classic"];
  const version = versionOf(parts);
  return { text, parts, other, version, otherVersion: versionOf(other), userId: session.user.id };
}
export async function getReviewMarks(noteId: string, mode: NarrationMode = "classic") {
  const { version, text, parts, other, otherVersion } = await ownedNote(noteId, mode);
  const marks = await prisma.noteReviewMark.findMany({ where: { noteId }, orderBy: { createdAt: "asc" }, take: 500 });
  return { version, marks: marks.map(mark => {
    if (mark.version === version || mark.version !== otherVersion) return mark;
    const relocated = relocateReview(text, other, parts, mark);
    return relocated ? { ...mark, ...relocated, version } : mark;
  }) };
}
export async function addReviewMark(noteId: string, version: string, partIndex: number, start: number, end: number, quote: string, mode: NarrationMode = "classic") {
  const current = await ownedNote(noteId, mode);
  if (version !== current.version) throw new Error("A anotação mudou.");
  const part = current.parts[partIndex];
  if (!Number.isInteger(partIndex) || !Number.isInteger(start) || !Number.isInteger(end) || typeof quote !== "string" || !part || start < 0 || end > part.length || end <= start || !quote.trim() || part.slice(start,end) !== quote) throw new Error("Seleção inválida");
  const where = { noteId_version_partIndex_start_end: { noteId, version, partIndex, start, end } };
  const existing = await prisma.noteReviewMark.findUnique({ where });
  if (existing) return existing;
  if (await prisma.noteReviewMark.count({ where: { noteId } }) >= 500) throw new Error("Limite de marcações atingido");
  return prisma.noteReviewMark.upsert({ where, create: { noteId, version, partIndex, start, end, quote }, update: {} });
}
export async function removeReviewMark(noteId: string, id: string) {
  const { userId } = await ownedNote(noteId);
  await prisma.noteReviewMark.deleteMany({ where: { id, noteId, note: { folder: { userId } } } });
}

export async function editNarrationSelection(input: { noteId: string; mode: NarrationMode; version: string; partIndex: number; start: number; end: number; quote: string; replacement: string; expectedTitle: string; expectedContent: string }) {
  if (!input || !isNarrationMode(input.mode) || typeof input.noteId !== "string" || typeof input.quote !== "string" || typeof input.replacement !== "string" || input.quote.length > 2400 || input.replacement.length > 2400 || !Number.isInteger(input.partIndex)) throw new Error("Edição inválida.");
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new Error("Não autorizado.");
  const userId = session.user.id;
  const note = await prisma.note.findFirst({ where: { id: input.noteId, folder: { userId } } });
  if (!note || note.title !== input.expectedTitle || note.content !== input.expectedContent || note.title.length + note.content.length > 60000) throw new Error("Nota alterada ou indisponível.");
  const before = effectivePlan(narrationText(note.title,note.content),note.narrationPlan);
  if (versionOf(before[input.mode]) !== input.version) throw new Error("A divisão mudou.");
  const edited = replaceNarratedSelection(note.title,note.content,before,input.mode,input.partIndex,input.start,input.end,input.quote,input.replacement);
  if (!edited || edited.content.length + note.title.length > 60000) throw new Error("Não foi possível localizar a seleção com segurança.");
  const updated = await prisma.$transaction(async tx => {
    const changed = await tx.note.updateMany({ where: { id: note.id, updatedAt: note.updatedAt, title: note.title, content: note.content, folder: { userId } }, data: { content: edited.content, narrationPlan: { ...edited.plan } } });
    if (!changed.count) throw new Error("Nota alterada em outra sessão.");
    await remapStoredReviews(tx,note.id,before,edited.plan,edited.change);
    return tx.note.findUniqueOrThrow({ where: { id: note.id }, select: { id:true,title:true,content:true,folderId:true,position:true,narrationPlan:true } });
  }, { timeout: 15000 });
  revalidatePath("/anotacoes");
  return { note: updated, partIndex: Math.min(input.partIndex,Math.max(0,edited.plan[input.mode].length-1)) };
}
