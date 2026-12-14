"use server";

import { getServerSession } from "next-auth";
import { revalidatePath } from "next/cache";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { narrationText } from "../audio/narration";
import { effectivePlan, findChange, preservePlan } from "../audio/stableParts";
import { remapStoredReviews } from "../audio/planPersistence";
import { assertFolderDestination } from "../utils/folderHierarchy";

async function getUserId() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new Error("Não autorizado");
  return session.user.id;
}

async function assertOwnedFolder(folderId: string, userId: string) {
  const folder = await prisma.folder.findFirst({
    where: { id: folderId, userId },
    select: { id: true },
  });
  if (!folder) throw new Error("Pasta inválida");
  return folder;
}

async function nextNotePosition(folderId: string) {
  const max = await prisma.note.aggregate({
    where: { folderId },
    _max: { position: true },
  });
  return (max._max.position ?? -1) + 1;
}

export async function getFolders() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return [];

  return await prisma.folder.findMany({
    where: { userId: session.user.id },
    include: {
      notes: {
        orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      },
    },
    orderBy: { createdAt: "desc" },
  });
}
// Serialize hierarchy mutations per owner to prevent concurrent cyclic moves.
async function lockFolders(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${"note-folders:" + userId})::bigint)`;
}
export async function createFolder(name: string, parentId: string | null = null) {
  const userId = await getUserId();
  const clean = name.trim();
  if (!clean || clean.length > 120) throw new Error("Informe um nome de pasta de até 120 caracteres.");
  const folder = await prisma.$transaction(async tx => {
    await lockFolders(tx,userId);
    const folders = await tx.folder.findMany({where:{userId},select:{id:true,parentId:true}});
    assertFolderDestination(folders,null,parentId);
    return tx.folder.create({data:{name:clean,userId,parentId}});
  });
  revalidatePath("/anotacoes");
  return folder;
}
export async function moveFolder(id:string,parentId:string|null) {
  const userId=await getUserId();
  await prisma.$transaction(async tx => {
    await lockFolders(tx,userId);
    const folders=await tx.folder.findMany({where:{userId},select:{id:true,parentId:true}});
    assertFolderDestination(folders,id,parentId);
    const changed=await tx.folder.updateMany({where:{id,userId},data:{parentId}});
    if(!changed.count)throw new Error("Pasta inválida.");
  });
  revalidatePath("/anotacoes");
}
export async function deleteFolder(id: string) {
  const userId = await getUserId();
  await prisma.$transaction(async tx => {
    await lockFolders(tx,userId);
    if(await tx.folder.count({where:{userId,parentId:id}}))throw new Error("Mova ou remova as subpastas antes de excluir esta pasta.");
    const deleted=await tx.folder.deleteMany({where:{id,userId}});
    if(!deleted.count)throw new Error("Pasta inválida.");
  });
  revalidatePath("/anotacoes");
}

export async function createNote(folderId: string, title: string, content: string) {
  const userId = await getUserId();
  await assertOwnedFolder(folderId, userId);

  const note = await prisma.note.create({
    data: {
      title,
      content,
      folderId,
      position: await nextNotePosition(folderId),
    },
  });
  revalidatePath("/anotacoes");
  return note;
}
export async function updateNote(id: string, title: string, content: string, expected?: { title: string; content: string }) {
  const userId = await getUserId();
  const note = await prisma.note.findFirst({ where: { id, folder: { userId } } });
  if (!note) throw new Error("Nota inválida");
  if (expected && (note.title !== expected.title || note.content !== expected.content)) throw new Error("Nota alterada em outra sessão. Reabra antes de salvar.");
  if (note.title === title && note.content === content) return;
  const bounded = note.title.length + note.content.length <= 60000 && title.length + content.length <= 60000;
  const before = bounded ? effectivePlan(narrationText(note.title,note.content),note.narrationPlan) : null;
  const source = bounded ? narrationText(title,content) : "";
  const change = before ? findChange(before.source,source) : null;
  const plan = before && change ? preservePlan(before,source,change) : null;
  await prisma.$transaction(async tx => {
    const updated = await tx.note.updateMany({ where: { id, updatedAt: note.updatedAt, title: note.title, content: note.content, folder: { userId } },
      data: { title, content, narrationPlan: plan ? { ...plan } : Prisma.DbNull } });
    if (!updated.count) throw new Error("Nota alterada em outra sessão.");
    if (before && plan && change) await remapStoredReviews(tx,id,before,plan,change);
  }, { timeout: 15000 });
  revalidatePath("/anotacoes");
}
export async function deleteNote(id: string) {
  const userId = await getUserId();
  await prisma.note.deleteMany({ where: { id, folder: { userId } } });
  revalidatePath("/anotacoes");
}

export async function updateNotesOrder(
  folders: Array<{ folderId: string; noteIds: string[] }>,
) {
  const userId = await getUserId();
  const folderIds = folders.map((folder) => folder.folderId);
  const noteIds = folders.flatMap((folder) => folder.noteIds);

  const ownedFolders = await prisma.folder.findMany({
    where: { id: { in: folderIds }, userId },
    select: { id: true },
  });
  if (ownedFolders.length !== new Set(folderIds).size) {
    throw new Error("Pasta inválida");
  }

  const ownedNotes = await prisma.note.findMany({
    where: { id: { in: noteIds }, folder: { userId } },
    select: { id: true },
  });
  if (ownedNotes.length !== new Set(noteIds).size) {
    throw new Error("Nota inválida");
  }

  await prisma.$transaction(
    folders.flatMap((folder) =>
      folder.noteIds.map((noteId, position) =>
        prisma.note.update({
          where: { id: noteId },
          data: {
            folderId: folder.folderId,
            position,
          },
        }),
      ),
    ),
  );

  revalidatePath("/anotacoes");
}
