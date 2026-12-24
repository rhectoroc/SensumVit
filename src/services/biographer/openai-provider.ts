import OpenAI from 'openai';
import { parseBiographerJson } from './gemini-provider.js';
import { BIOGRAPHER_SYSTEM_PROMPT, buildBiographerUserPrompt } from './prompt.js';
import type {
  BiographerInput,
  BiographerProvider,
  BiographerResult,
} from './types.js';

export class OpenAIBiographerProvider implements BiographerProvider {
  readonly name = 'openai';
  private readonly client: OpenAI;

  constructor(
    apiKey: string,
    private readonly model: string = 'gpt-4o-mini',
  ) {
    this.client = new OpenAI({ apiKey });
  }

  async analyze(input: BiographerInput): Promise<BiographerResult> {
    const completion = await this.client.chat.completions.create({
      model: this.model,
      temperature: 0.4,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: BIOGRAPHER_SYSTEM_PROMPT },
        { role: 'user', content: buildBiographerUserPrompt(input) },
      ],
    });

    const rawText = completion.choices[0]?.message?.content?.trim() ?? '';
    if (!rawText) {
      throw new Error('OpenAI returned an empty biographer response');
    }

    return {
      analysis: parseBiographerJson(rawText),
      provider: this.name,
      model: this.model,
    };
  }
}
