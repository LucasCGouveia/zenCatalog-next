CREATE TABLE "NoteReviewMark" (
    "id" TEXT NOT NULL,
    "noteId" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "partIndex" INTEGER NOT NULL,
    "start" INTEGER NOT NULL,
    "end" INTEGER NOT NULL,
    "quote" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NoteReviewMark_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "NoteReviewMark_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "Note"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "NoteReviewMark_noteId_idx" ON "NoteReviewMark"("noteId");
CREATE UNIQUE INDEX "NoteReviewMark_noteId_version_partIndex_start_end_key" ON "NoteReviewMark"("noteId", "version", "partIndex", "start", "end");
