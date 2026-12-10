import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { locateReviewAfterEdit, type NarrationPlan, type TextChange } from "./stableParts";
export function versionOf(parts: string[]) { return createHash("sha256").update(JSON.stringify(parts)).digest("hex"); }
export async function remapStoredReviews(tx: Prisma.TransactionClient, noteId: string, before: NarrationPlan, after: NarrationPlan, change: TextChange) {
  const old = [before.classic,before.continuous], next = [after.classic,after.continuous];
  const oldVersions = old.map(versionOf), nextVersions = next.map(versionOf);
  const marks = await tx.noteReviewMark.findMany({ where: { noteId }, orderBy: { createdAt: "asc" } });
  const key = (version: string, partIndex: number, start: number, end: number) => JSON.stringify([version,partIndex,start,end]);
  const occupied = new Set(marks.map(m => key(m.version,m.partIndex,m.start,m.end)));
  for (const mark of marks) {
    const i = oldVersions.indexOf(mark.version);
    if (i < 0 || mark.version === nextVersions[i]) continue;
    const mapped = locateReviewAfterEdit(before.source,old[i],after.source,next[i],change,mark);
    if (!mapped) continue;
    const target = key(nextVersions[i],mapped.partIndex,mapped.start,mapped.end);
    if (occupied.has(target)) continue;
    await tx.noteReviewMark.update({ where: { id: mark.id }, data: { ...mapped, version: nextVersions[i] } });
    occupied.delete(key(mark.version,mark.partIndex,mark.start,mark.end)); occupied.add(target);
  }
}
