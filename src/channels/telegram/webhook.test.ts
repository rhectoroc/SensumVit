import { describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import type { MemoryRepository } from '../../db/repository.js';
import type { TelegramClient } from './client.js';

describe('Telegram webhook route', () => {
  it('rejects requests with invalid secret token', async () => {
    const sentMessages: Array<{ chatId: string; text: string }> = [];
    const telegramClient: TelegramClient = {
      async downloadFile() {
        return { buffer: Buffer.from(''), filePath: 'voice.ogg' };
      },
      async sendMessage(chatId, text) {
        sentMessages.push({ chatId, text });
      },
    };

    const dummyRepo = {} as MemoryRepository;
    const app = createApp({
      telegramClient,
      telegramWebhookSecret: 'secret-123',
      ingestionDeps: {
        repository: dummyRepo,
        audioStorageDir: './tmp',
        transcriptionProvider: {
          name: 'gemini',
          async transcribe() {
            return { text: '', provider: 'gemini', model: 'gemini-2.5-flash' };
          },
        },
        biographerProvider: {
          name: 'gemini',
          async analyze() {
            throw new Error('unused');
          },
        },
      },
    });

    const res = await app.request('/webhooks/telegram/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-telegram-bot-api-secret-token': 'wrong-secret',
      },
      body: JSON.stringify({ update_id: 1 }),
    });

    expect(res.status).toBe(401);
    expect(sentMessages).toHaveLength(0);
  });
});
