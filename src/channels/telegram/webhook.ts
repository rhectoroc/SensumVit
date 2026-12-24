import { Hono } from 'hono';
import {
  ingestMemory,
  type IngestionDeps,
} from '../../services/ingestion/ingest-memory.js';
import type { TelegramClient, TelegramMessage, TelegramUpdate } from './client.js';

export interface TelegramWebhookConfig {
  webhookSecret?: string;
  telegramClient: TelegramClient;
  ingestionDeps: IngestionDeps;
}

function resolveAuthorName(message: TelegramMessage): string {
  const first = message.from?.first_name?.trim() ?? '';
  const last = message.from?.last_name?.trim() ?? '';
  const full = `${first} ${last}`.trim();
  if (full) {
    return full;
  }
  return message.from?.username ?? `Telegram ${message.chat.id}`;
}

export function createTelegramRoutes(config: TelegramWebhookConfig): Hono {
  const router = new Hono();

  router.post('/webhook', async (c) => {
    if (config.webhookSecret) {
      const headerSecret = c.req.header('x-telegram-bot-api-secret-token');
      if (headerSecret !== config.webhookSecret) {
        return c.json({ ok: false, error: 'Unauthorized' }, 401);
      }
    }

    const update = (await c.req.json()) as TelegramUpdate;
    const message = update.message;
    if (!message) {
      return c.json({ ok: true, ignored: true });
    }

    const chatId = String(message.chat.id);
    const channelMessageId = `${chatId}:${message.message_id}`;
    const capturedAt = new Date(message.date * 1000);
    const authorDisplayName = resolveAuthorName(message);

    if (message.text?.startsWith('/start')) {
      const existingAuthor = await config.ingestionDeps.repository.findAuthorByTelegram(chatId);
      const greetingName = existingAuthor?.preferredName ?? existingAuthor?.displayName ?? authorDisplayName;
      const greeting = existingAuthor
        ? `¡Hola de nuevo, ${greetingName}! Qué gusto leerte. Cuéntame cuando quieras guardar otro recuerdo, anécdota o reflexión.`
        : `Hola, ${greetingName}. Soy SensumVit, tu biógrafo personal. Envíame una nota de voz o un texto cuando quieras guardar un recuerdo, anécdota o reflexión.`;

      await config.telegramClient.sendMessage(chatId, greeting);
      return c.json({ ok: true, command: 'start' });
    }

    if (message.voice || message.audio) {
      const media = message.voice ?? message.audio!;
      const downloaded = await config.telegramClient.downloadFile(media.file_id);

      const result = await ingestMemory(
        {
          channel: 'telegram',
          channelMessageId,
          authorChannelId: chatId,
          authorDisplayName,
          capturedAt,
          audio: {
            buffer: downloaded.buffer,
            mimeType: media.mime_type ?? 'audio/ogg',
            fileName: downloaded.filePath.split('/').pop(),
            durationSec: media.duration,
          },
        },
        config.ingestionDeps,
      );

      if (!result.duplicate) {
        await config.telegramClient.sendMessage(chatId, result.replyText);
      }

      return c.json({ ok: true, rawEntryId: result.rawEntryId, duplicate: result.duplicate });
    }

    if (message.text && message.text.trim().length > 0) {
      const result = await ingestMemory(
        {
          channel: 'telegram',
          channelMessageId,
          authorChannelId: chatId,
          authorDisplayName,
          capturedAt,
          text: message.text,
        },
        config.ingestionDeps,
      );

      if (!result.duplicate) {
        await config.telegramClient.sendMessage(chatId, result.replyText);
      }

      return c.json({ ok: true, rawEntryId: result.rawEntryId, duplicate: result.duplicate });
    }

    await config.telegramClient.sendMessage(
      chatId,
      'Por ahora solo puedo guardar recuerdos en texto o nota de voz.',
    );
    return c.json({ ok: true, ignored: true });
  });

  return router;
}
