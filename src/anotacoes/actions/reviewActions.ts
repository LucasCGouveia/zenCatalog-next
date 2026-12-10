"use server";
import { createHash } from "node:crypto";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { narrationText, narrationParts, isNarrationMode, relocateReview, type NarrationMode } from "../audio/narration";

function versionOf(parts: string[]) { return createHash("sha256").update(JSON.stringify(parts)).digest("hex"); }

async function ownedNote(noteId: string, mode: NarrationMode = "classic") {
  if (!isNarrationMode(mode)) throw new Error("Modo inválido");
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new Error("Não autorizado");
  const note = await prisma.note.findFirst({ where: { id: noteId, folder: { userId: session.user.id } }, select: { title: true, content: true } });
  if (!note) throw new Error("Nota não encontrada");
  const text = narrationText(note.title, note.content);
  const parts = narrationParts(text, mode);
  const other = narrationParts(text, mode === "classic" ? "continuous" : "classic");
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
