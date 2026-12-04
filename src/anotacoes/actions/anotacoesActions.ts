"use server";

import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";

async function requireUserId() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new Error("Não autorizado");
  return session.user.id;
}

export async function getFolders() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return [];
  return prisma.folder.findMany({
    where: { userId: session.user.id }, include: { notes: true }, orderBy: { createdAt: "desc" },
  });
}
export async function createFolder(name: string) {
  const userId = await requireUserId();
  await prisma.folder.create({ data: { name, userId } });
  revalidatePath("/anotacoes");
}
export async function deleteFolder(id: string) {
  const userId = await requireUserId();
  await prisma.folder.delete({ where: { id, userId } });
  revalidatePath("/anotacoes");
}
export async function createNote(folderId: string, title: string, content: string) {
  const userId = await requireUserId();
  const folder = await prisma.folder.findFirst({ where: { id: folderId, userId }, select: { id: true } });
  if (!folder) throw new Error("Pasta não encontrada");
  const note = await prisma.note.create({ data: { title, content, folderId: folder.id } });
  revalidatePath("/anotacoes");
  return note;
}
export async function updateNote(id: string, title: string, content: string) {
  const userId = await requireUserId();
  await prisma.note.update({ where: { id, folder: { userId } }, data: { title, content } });
  revalidatePath("/anotacoes");
}
export async function deleteNote(id: string) {
  const userId = await requireUserId();
  await prisma.note.delete({ where: { id, folder: { userId } } });
  revalidatePath("/anotacoes");
}
