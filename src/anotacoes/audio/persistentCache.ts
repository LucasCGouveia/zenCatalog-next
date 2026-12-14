import { prisma } from "@/lib/prisma";
import { cacheBudget, isWav } from "./cacheKey";

type Address = { noteId: string; cacheKey: string };
type Lease = Address & { leaseToken: string };
export async function readCachedAudio(address: Address): Promise<Uint8Array | null> {
  const row = await prisma.noteAudioCache.findUnique({ where: { noteId_cacheKey: address }, select: { audio: true } });
  if (!row?.audio) return null;
  if (!isWav(row.audio)) {
    // Discard corrupt data without deleting a subsequently replaced ready value.
    await prisma.noteAudioCache.deleteMany({ where: { ...address, audio: row.audio } });
    return null;
  }
  await prisma.noteAudioCache.updateMany({ where: address, data: { lastAccessedAt: new Date() } }).catch(() => {});
  return row.audio;
}
export async function claimAudio(lease: Lease, replace = false, leaseMs = 180000): Promise<boolean> {
  const now = new Date();
  const leaseUntil = new Date(now.getTime() + leaseMs);
  const { noteId, cacheKey, leaseToken } = lease;
  const created = await prisma.noteAudioCache.createMany({ data: [{ noteId, cacheKey, leaseToken, leaseUntil }], skipDuplicates: true });
  if (created.count) return true;
  const claimed = await prisma.noteAudioCache.updateMany({
    where: { noteId, cacheKey, ...(replace ? {} : { audio: null }), OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }] },
    data: { leaseToken, leaseUntil },
  });
  return claimed.count > 0;
}
export async function releaseAudio(lease: Lease) {
  await prisma.noteAudioCache.deleteMany({ where: { ...lease, audio: null } });
  await prisma.noteAudioCache.updateMany({where:{...lease},data:{leaseToken:null,leaseUntil:null}});
}
export async function storeAudio(lease: Lease, userId: string, audio: Uint8Array): Promise<boolean> {
  const max = cacheBudget(process.env.NOTE_AUDIO_CACHE_MAX_BYTES);
  if (audio.byteLength > max || !isWav(audio)) return false;
  return prisma.$transaction(async tx => {
    // Serialize storage quota changes; never hold a transaction while calling TTS.
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${"note-audio:" + userId})::bigint)`;
    const owned = { note: { folder: { userId } } };
    const current = await tx.noteAudioCache.findFirst({ where: { ...lease, ...owned }, select: { id: true, sizeBytes: true } });
    if (!current) return false;
    const used = await tx.noteAudioCache.aggregate({ where: { ...owned, audio: { not: null } }, _sum: { sizeBytes: true } });
    let excess = (used._sum.sizeBytes ?? 0) - current.sizeBytes + audio.byteLength - max;
    if (excess > 0) {
      const victims = await tx.noteAudioCache.findMany({ where: { ...owned, id: { not: current.id }, audio: { not: null }, OR: [{leaseUntil:null},{leaseUntil:{lte:new Date()}}] }, orderBy: [{ lastAccessedAt: "asc" }, { id: "asc" }], select: { id: true, sizeBytes: true } });
      const ids: string[] = [];
      for (const victim of victims) {
        if (excess <= 0) break;
        ids.push(victim.id);
        excess -= victim.sizeBytes;
      }
      if (excess > 0) return false;
      if (ids.length) await tx.noteAudioCache.deleteMany({ where: { id: { in: ids }, ...owned, audio: { not: null } } });
    }
    const saved = await tx.noteAudioCache.updateMany({ where: { ...lease, ...owned }, data: { audio: Buffer.from(audio), sizeBytes: audio.byteLength, lastAccessedAt: new Date(), leaseToken: null, leaseUntil: null } });
    if (!saved.count) throw new Error("Audio cache lease lost");
    return true;
  }, { timeout: 10000 });
}
