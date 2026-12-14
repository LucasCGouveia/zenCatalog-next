ALTER TABLE "Folder" ADD COLUMN "parentId" TEXT;
CREATE UNIQUE INDEX "Folder_id_userId_key" ON "Folder"("id", "userId");
CREATE INDEX "Folder_userId_parentId_idx" ON "Folder"("userId", "parentId");
ALTER TABLE "Folder" ADD CONSTRAINT "Folder_parentId_userId_fkey" FOREIGN KEY ("parentId", "userId") REFERENCES "Folder"("id", "userId") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "Folder" ADD CONSTRAINT "Folder_not_own_parent" CHECK ("parentId" IS NULL OR "parentId" <> "id");
