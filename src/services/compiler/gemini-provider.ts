import { GoogleGenAI } from '@google/genai';
import { withRetry } from '../../utils/retry.js';
import { buildCompilerUserPrompt, COMPILER_SYSTEM_PROMPT } from './prompt.js';
import type {
  ChapterCompilerProvider,
  CompileChapterInput,
  CompileChapterOutput,
} from './types.js';

export class GeminiChapterCompilerProvider implements ChapterCompilerProvider {
  readonly name = 'gemini';
  private readonly client: GoogleGenAI;

  constructor(
    apiKey: string,
    private readonly model: string = 'gemini-2.5-flash',
  ) {
    this.client = new GoogleGenAI({ apiKey });
  }

  async compile(input: CompileChapterInput): Promise<CompileChapterOutput> {
    const response = await withRetry(() =>
      this.client.models.generateContent({
        model: this.model,
        config: {
          systemInstruction: COMPILER_SYSTEM_PROMPT,
          temperature: 0.5,
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: buildCompilerUserPrompt(input) }],
          },
        ],
      }),
    );

    const content = response.text?.trim() ?? '';
    if (!content) {
      throw new Error('Gemini returned an empty chapter compilation');
    }

    return {
      title: input.chapterTitle,
      content,
      provider: this.name,
      model: this.model,
    };
  }
}
