import OpenAI, { toFile } from 'openai';
import type {
  TranscriptionInput,
  TranscriptionProvider,
  TranscriptionResult,
} from './types.js';

export class OpenAITranscriptionProvider implements TranscriptionProvider {
  readonly name = 'openai';
  private readonly client: OpenAI;

  constructor(
    apiKey: string,
    private readonly model: string = 'whisper-1',
  ) {
    this.client = new OpenAI({ apiKey });
  }

  async transcribe(input: TranscriptionInput): Promise<TranscriptionResult> {
    const file = await toFile(
      input.audioBuffer,
      input.fileName ?? 'voice-note.ogg',
      { type: input.mimeType },
    );

    const hints = input.contextHints?.filter((h) => h.trim().length > 0).slice(0, 30) ?? [];
    const response = await this.client.audio.transcriptions.create({
      file,
      model: this.model,
      ...(input.languageHint ? { language: input.languageHint } : {}),
      ...(hints.length > 0 ? { prompt: hints.join(', ') } : {}),
      response_format: 'text',
    });

    const text = (typeof response === 'string' ? response : String(response)).trim();
    if (!text) {
      throw new Error('OpenAI Whisper returned an empty transcription');
    }

    return {
      text,
      provider: this.name,
      model: this.model,
    };
  }
}
