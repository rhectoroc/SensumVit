import { Hono } from 'hono';
import { createTelegramRoutes } from './channels/telegram/webhook.js';
import type { TelegramClient } from './channels/telegram/client.js';
import { createWhatsAppPlaceholderRoutes } from './channels/whatsapp/webhook.js';
import type { ChapterCompilerProvider } from './services/compiler/index.js';
import type { IngestionDeps } from './services/ingestion/ingest-memory.js';

export interface AppDependencies {
  ingestionDeps: IngestionDeps;
  compilerProvider?: ChapterCompilerProvider;
  telegramClient?: TelegramClient;
  telegramWebhookSecret?: string;
}

export function createApp(deps: AppDependencies): Hono {
  const app = new Hono();

  app.get('/health', (c) => {
    return c.json({
      status: 'ok',
      service: 'sensumvit',
    });
  });

  app.get('/api/chapters', async (c) => {
    const telegramChatId = c.req.query('telegramChatId');
    if (!telegramChatId) {
      return c.json({ ok: false, error: 'telegramChatId query param is required' }, 400);
    }

    const author = await deps.ingestionDeps.repository.findAuthorByTelegram(telegramChatId);
    if (!author) {
      return c.json({ ok: true, chapters: [] });
    }

    const chapters = await deps.ingestionDeps.repository.listChaptersWithCounts(author.id);
    return c.json({ ok: true, authorId: author.id, chapters });
  });

  app.get('/api/chapters/:chapterId/draft', async (c) => {
    const chapterId = c.req.param('chapterId');
    const format = c.req.query('format') ?? 'json';

    const draft = await deps.ingestionDeps.repository.getLatestNarrativeDraft(chapterId);
    if (!draft) {
      return c.json({ ok: false, error: 'No compiled draft found for this chapter' }, 404);
    }

    if (format === 'markdown' || format === 'md') {
      return c.text(`# ${draft.title}\n\n${draft.content}\n`, 200, {
        'Content-Type': 'text/markdown; charset=utf-8',
      });
    }

    return c.json({ ok: true, draft });
  });

  if (deps.telegramClient) {
    app.route(
      '/webhooks/telegram',
      createTelegramRoutes({
        webhookSecret: deps.telegramWebhookSecret,
        telegramClient: deps.telegramClient,
        ingestionDeps: deps.ingestionDeps,
        compilerProvider: deps.compilerProvider,
      }),
    );
  }

  app.route('/webhooks/whatsapp', createWhatsAppPlaceholderRoutes());

  return app;
}
