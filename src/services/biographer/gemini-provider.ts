import { GoogleGenAI } from '@google/genai';
import { withRetry } from '../../utils/retry.js';
import { BIOGRAPHER_SYSTEM_PROMPT, buildBiographerUserPrompt } from './prompt.js';
import {
  BiographerAnalysisSchema,
  type BiographerAnalysis,
  type BiographerInput,
  type BiographerProvider,
  type BiographerResult,
} from './types.js';

export function parseBiographerJson(rawJson: string): BiographerAnalysis {
  const cleaned = rawJson
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '');

  const parsed: unknown = JSON.parse(cleaned);
  return BiographerAnalysisSchema.parse(parsed);
}

export class GeminiBiographerProvider implements BiographerProvider {
  readonly name = 'gemini';
  private readonly client: GoogleGenAI;

  constructor(
    apiKey: string,
    private readonly model: string = 'gemini-2.5-flash',
  ) {
    this.client = new GoogleGenAI({ apiKey });
  }

  async analyze(input: BiographerInput): Promise<BiographerResult> {
    const response = await withRetry(() =>
      this.client.models.generateContent({
        model: this.model,
        config: {
          systemInstruction: BIOGRAPHER_SYSTEM_PROMPT,
          responseMimeType: 'application/json',
          temperature: 0.4,
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: buildBiographerUserPrompt(input) }],
          },
        ],
      }),
    );

    const rawText = response.text?.trim() ?? '';
    if (!rawText) {
      throw new Error('Gemini returned an empty biographer response');
    }

    return {
      analysis: parseBiographerJson(rawText),
      provider: this.name,
      model: this.model,
    };
  }
}
