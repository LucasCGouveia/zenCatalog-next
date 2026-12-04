ALTER TABLE "User"
ADD COLUMN "audioModel" TEXT NOT NULL DEFAULT 'gemini-3.8-flash-lite-tts',
ADD COLUMN "audioVoice" TEXT NOT NULL DEFAULT 'Kore';
