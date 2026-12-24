import { Hono } from 'hono';
import { createTelegramRoutes } from './channels/telegram/webhook.js';
import type { TelegramClient } from './channels/telegram/client.js';
import { createWhatsAppPlaceholderRoutes } from './channels/whatsapp/webhook.js';
import type { IngestionDeps } from './services/ingestion/ingest-memory.js';

export interface AppDependencies {
  ingestionDeps: IngestionDeps;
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

  if (deps.telegramClient) {
    app.route(
      '/webhooks/telegram',
      createTelegramRoutes({
        webhookSecret: deps.telegramWebhookSecret,
        telegramClient: deps.telegramClient,
        ingestionDeps: deps.ingestionDeps,
      }),
    );
  }

  app.route('/webhooks/whatsapp', createWhatsAppPlaceholderRoutes());

  return app;
}
