"use server";
import { createHash } from "node:crypto";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { narrationText, splitNarration } from "../audio/narration";

async function ownedNote(noteId: string) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new Error("Não autorizado");
  const note = await prisma.note.findFirst({ where: { id: noteId, folder: { userId: session.user.id } }, select: { title: true, content: true } });
  if (!note) throw new Error("Nota não encontrada");
  const parts = splitNarration(narrationText(note.title, note.content));
  const version = createHash("sha256").update(JSON.stringify(parts)).digest("hex");
  return { parts, version, userId: session.user.id };
}
export async function getReviewMarks(noteId: string) {
  const { version } = await ownedNote(noteId);
  return { version, marks: await prisma.noteReviewMark.findMany({ where: { noteId }, orderBy: { createdAt: "asc" }, take: 500 }) };
}
export async function addReviewMark(noteId: string, version: string, partIndex: number, start: number, end: number, quote: string) {
  const current = await ownedNote(noteId);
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
