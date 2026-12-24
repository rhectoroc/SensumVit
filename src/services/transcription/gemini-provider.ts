import { GoogleGenAI } from '@google/genai';
import { withRetry } from '../../utils/retry.js';
import type {
  TranscriptionInput,
  TranscriptionProvider,
  TranscriptionResult,
} from './types.js';

const FAITHFUL_TRANSCRIPTION_PROMPT = [
  'Transcribe este audio de forma absolutamente fiel y literal.',
  'Reglas estrictas:',
  '- NO resumas, NO corrijas el estilo ni reemplaces modismos o expresiones coloquiales.',
  '- Mantén el tono natural, pausas relevantes (con puntuación natural) y palabras exactas del hablante.',
  '- Devuelve únicamente la transcripción en texto plano, sin encabezados ni comentarios.',
].join('\n');

export class GeminiTranscriptionProvider implements TranscriptionProvider {
  readonly name = 'gemini';
  private readonly client: GoogleGenAI;

  constructor(
    apiKey: string,
    private readonly model: string = 'gemini-2.5-flash',
  ) {
    this.client = new GoogleGenAI({ apiKey });
  }

  async transcribe(input: TranscriptionInput): Promise<TranscriptionResult> {
    const prompt = input.languageHint
      ? `${FAITHFUL_TRANSCRIPTION_PROMPT}\nIdioma esperado: ${input.languageHint}.`
      : FAITHFUL_TRANSCRIPTION_PROMPT;

    const response = await withRetry(() =>
      this.client.models.generateContent({
        model: this.model,
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: input.mimeType,
                  data: input.audioBuffer.toString('base64'),
                },
              },
            ],
          },
        ],
      }),
    );

    const text = response.text?.trim() ?? '';
    if (!text) {
      throw new Error('Gemini returned an empty transcription');
    }

    return {
      text,
      provider: this.name,
      model: this.model,
    };
  }
}
