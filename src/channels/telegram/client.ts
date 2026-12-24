export interface TelegramUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
}

export interface TelegramVoice {
  file_id: string;
  duration: number;
  mime_type?: string;
}

export interface TelegramAudio {
  file_id: string;
  duration: number;
  mime_type?: string;
  file_name?: string;
}

export interface TelegramMessage {
  message_id: number;
  date: number;
  chat: {
    id: number;
    type: string;
  };
  from?: TelegramUser;
  text?: string;
  voice?: TelegramVoice;
  audio?: TelegramAudio;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
}

export interface TelegramClient {
  downloadFile(fileId: string): Promise<{ buffer: Buffer; filePath: string }>;
  sendMessage(chatId: string, text: string): Promise<void>;
}

export class HttpTelegramClient implements TelegramClient {
  private readonly baseUrl: string;

  constructor(private readonly botToken: string) {
    this.baseUrl = `https://api.telegram.org/bot${botToken}`;
  }

  async downloadFile(fileId: string): Promise<{ buffer: Buffer; filePath: string }> {
    const metaRes = await fetch(`${this.baseUrl}/getFile?file_id=${encodeURIComponent(fileId)}`);
    if (!metaRes.ok) {
      throw new Error(`Telegram getFile failed with status ${metaRes.status}`);
    }

    const metaJson = (await metaRes.json()) as {
      ok: boolean;
      result?: { file_path?: string };
    };

    const filePath = metaJson.result?.file_path;
    if (!metaJson.ok || !filePath) {
      throw new Error('Telegram getFile response did not include file_path');
    }

    const fileRes = await fetch(
      `https://api.telegram.org/file/bot${this.botToken}/${filePath}`,
    );
    if (!fileRes.ok) {
      throw new Error(`Telegram file download failed with status ${fileRes.status}`);
    }

    const arrayBuffer = await fileRes.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      filePath,
    };
  }

  async sendMessage(chatId: string, text: string): Promise<void> {
    const res = await fetch(`${this.baseUrl}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
      }),
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Telegram sendMessage failed (${res.status}): ${body}`);
    }
  }
}
