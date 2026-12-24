import { Hono } from 'hono';
import {
  compileChapter,
  type ChapterCompilerProvider,
} from '../../services/compiler/index.js';
import {
  ingestMemory,
  type IngestionDeps,
} from '../../services/ingestion/ingest-memory.js';
import type { TelegramClient, TelegramMessage, TelegramUpdate } from './client.js';

export interface TelegramWebhookConfig {
  webhookSecret?: string;
  telegramClient: TelegramClient;
  ingestionDeps: IngestionDeps;
  compilerProvider?: ChapterCompilerProvider;
}

function splitTelegramText(text: string, maxLen = 3800): string[] {
  if (text.length <= maxLen) {
    return [text];
  }
  const chunks: string[] = [];
  let remaining = text;
  while (remaining.length > maxLen) {
    let splitIdx = remaining.lastIndexOf('\n\n', maxLen);
    if (splitIdx < maxLen * 0.4) {
      splitIdx = remaining.lastIndexOf('\n', maxLen);
    }
    if (splitIdx < maxLen * 0.4) {
      splitIdx = maxLen;
    }
    chunks.push(remaining.slice(0, splitIdx).trim());
    remaining = remaining.slice(splitIdx).trim();
  }
  if (remaining.length > 0) {
    chunks.push(remaining);
  }
  return chunks;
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

    if (message.text?.startsWith('/capitulos')) {
      const author = await config.ingestionDeps.repository.findAuthorByTelegram(chatId);
      if (!author) {
        await config.telegramClient.sendMessage(
          chatId,
          'Todavía no tengo recuerdos tuyos. Envíame tu primera anécdota o nota de voz.',
        );
        return c.json({ ok: true, command: 'capitulos' });
      }

      const chapters = await config.ingestionDeps.repository.listChaptersWithCounts(author.id);
      if (chapters.length === 0) {
        await config.telegramClient.sendMessage(
          chatId,
          'Aún no hay capítulos formados. Cuando me cuentes algunos recuerdos irán apareciendo aquí.',
        );
        return c.json({ ok: true, command: 'capitulos' });
      }

      const listText = chapters
        .map((ch, idx) => `${idx + 1}. ${ch.title} (${ch.entryCount} ${ch.entryCount === 1 ? 'recuerdo' : 'recuerdos'})`)
        .join('\n');

      await config.telegramClient.sendMessage(
        chatId,
        `Tus capítulos hasta ahora:\n\n${listText}\n\nEscribe /compilar seguido del nombre del capítulo para leer su borrador.`,
      );
      return c.json({ ok: true, command: 'capitulos' });
    }

    if (message.text?.startsWith('/compilar')) {
      if (!config.compilerProvider) {
        await config.telegramClient.sendMessage(
          chatId,
          'El compilador de capítulos no está habilitado en este servidor.',
        );
        return c.json({ ok: true, command: 'compilar' });
      }

      const author = await config.ingestionDeps.repository.findAuthorByTelegram(chatId);
      if (!author) {
        await config.telegramClient.sendMessage(
          chatId,
          'Aún no tienes recuerdos guardados para compilar.',
        );
        return c.json({ ok: true, command: 'compilar' });
      }

      const chapterQuery = message.text.replace(/^\/compilar(@\S+)?\s*/i, '').trim() || undefined;
      const result = await compileChapter(
        { author, chapterQuery },
        {
          repository: config.ingestionDeps.repository,
          compilerProvider: config.compilerProvider,
        },
      );

      if (!result.found || !result.draft) {
        await config.telegramClient.sendMessage(chatId, result.message);
        return c.json({ ok: true, command: 'compilar', found: false });
      }

      const header = `📖 ${result.draft.title} (borrador v${result.draft.version})\n\n`;
      const parts = splitTelegramText(`${header}${result.draft.content}`);
      for (const part of parts) {
        await config.telegramClient.sendMessage(chatId, part);
      }

      return c.json({
        ok: true,
        command: 'compilar',
        draftId: result.draft.id,
        version: result.draft.version,
      });
    }

    if (message.voice || message.audio) {
      const media = message.voice ?? message.audio!;
      void (async () => {
        try {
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
        } catch (err) {
          console.error('[telegram-webhook] voice ingestion failed:', err);
          await config.telegramClient
            .sendMessage(chatId, 'Tuve un problema técnico al procesar tu nota de voz. Ya quedó registrado en los logs para revisarlo.')
            .catch(() => {});
        }
      })();

      return c.json({ ok: true, queued: 'voice' });
    }

    if (message.text && message.text.trim().length > 0) {
      const text = message.text;
      void (async () => {
        try {
          const result = await ingestMemory(
            {
              channel: 'telegram',
              channelMessageId,
              authorChannelId: chatId,
              authorDisplayName,
              capturedAt,
              text,
            },
            config.ingestionDeps,
          );

          if (!result.duplicate) {
            await config.telegramClient.sendMessage(chatId, result.replyText);
          }
        } catch (err) {
          console.error('[telegram-webhook] text ingestion failed:', err);
          await config.telegramClient
            .sendMessage(chatId, 'Tuve un problema técnico al guardar tu mensaje. Intenta de nuevo en un momento.')
            .catch(() => {});
        }
      })();

      return c.json({ ok: true, queued: 'text' });
    }

    await config.telegramClient.sendMessage(
      chatId,
      'Por ahora solo puedo guardar recuerdos en texto o nota de voz.',
    );
    return c.json({ ok: true, ignored: true });
  });

  return router;
}
