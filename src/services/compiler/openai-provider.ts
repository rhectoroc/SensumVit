import OpenAI from 'openai';
import { buildCompilerUserPrompt, COMPILER_SYSTEM_PROMPT } from './prompt.js';
import type {
  ChapterCompilerProvider,
  CompileChapterInput,
  CompileChapterOutput,
} from './types.js';

export class OpenAIChapterCompilerProvider implements ChapterCompilerProvider {
  readonly name = 'openai';
  private readonly client: OpenAI;

  constructor(
    apiKey: string,
    private readonly model: string = 'gpt-4o-mini',
  ) {
    this.client = new OpenAI({ apiKey });
  }

  async compile(input: CompileChapterInput): Promise<CompileChapterOutput> {
    const completion = await this.client.chat.completions.create({
      model: this.model,
      temperature: 0.5,
      messages: [
        { role: 'system', content: COMPILER_SYSTEM_PROMPT },
        { role: 'user', content: buildCompilerUserPrompt(input) },
      ],
    });

    const content = completion.choices[0]?.message?.content?.trim() ?? '';
    if (!content) {
      throw new Error('OpenAI returned an empty chapter compilation');
    }

    return {
      title: input.chapterTitle,
      content,
      provider: this.name,
      model: this.model,
    };
  }
}
