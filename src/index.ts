import { serve } from '@hono/node-server';
import { loadEnv } from './config/env.js';
import { createDb } from './db/index.js';
import { DrizzleMemoryRepository } from './db/repository.js';
import { createTranscriptionProvider } from './services/transcription/index.js';
import { createBiographerProvider } from './services/biographer/index.js';
import { createChapterCompilerProvider } from './services/compiler/index.js';
import { HttpTelegramClient } from './channels/telegram/client.js';
import { createApp } from './app.js';

const env = loadEnv();
const { db } = createDb(env.DATABASE_URL);
const repository = new DrizzleMemoryRepository(db);
const transcriptionProvider = createTranscriptionProvider(env);
const biographerProvider = createBiographerProvider(env);
const compilerProvider = createChapterCompilerProvider(env);

const telegramClient = env.TELEGRAM_BOT_TOKEN
  ? new HttpTelegramClient(env.TELEGRAM_BOT_TOKEN)
  : undefined;

const app = createApp({
  ingestionDeps: {
    repository,
    transcriptionProvider,
    biographerProvider,
    audioStorageDir: env.AUDIO_STORAGE_DIR,
  },
  compilerProvider,
  telegramClient,
  telegramWebhookSecret: env.TELEGRAM_WEBHOOK_SECRET,
});

serve(
  {
    fetch: app.fetch,
    port: env.PORT,
  },
  (info) => {
    const dbHost = (() => {
      try {
        return new URL(env.DATABASE_URL).host;
      } catch {
        return 'unknown';
      }
    })();
    console.log(`SensumVit listening on http://localhost:${info.port} (db=${dbHost})`);
  },
);
