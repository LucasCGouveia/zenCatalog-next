CREATE TABLE "NoteAudioCache" (
  "id" TEXT NOT NULL,
  "noteId" TEXT NOT NULL,
  "cacheKey" TEXT NOT NULL,
  "audio" BYTEA,
  "sizeBytes" INTEGER NOT NULL DEFAULT 0,
  "leaseToken" TEXT,
  "leaseUntil" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastAccessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NoteAudioCache_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "NoteAudioCache_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "Note"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "NoteAudioCache_noteId_cacheKey_key" ON "NoteAudioCache"("noteId", "cacheKey");
CREATE INDEX "NoteAudioCache_noteId_lastAccessedAt_idx" ON "NoteAudioCache"("noteId", "lastAccessedAt");
