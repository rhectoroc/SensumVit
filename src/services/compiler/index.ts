import type { Env } from '../../config/env.js';
import { GeminiChapterCompilerProvider } from './gemini-provider.js';
import { OpenAIChapterCompilerProvider } from './openai-provider.js';
import type { ChapterCompilerProvider } from './types.js';

export * from './types.js';
export * from './prompt.js';
export * from './compile-chapter.js';
export { GeminiChapterCompilerProvider } from './gemini-provider.js';
export { OpenAIChapterCompilerProvider } from './openai-provider.js';

export function createChapterCompilerProvider(env: Env): ChapterCompilerProvider {
  if (env.BIOGRAPHER_PROVIDER === 'gemini') {
    if (!env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY is required when BIOGRAPHER_PROVIDER=gemini');
    }
    return new GeminiChapterCompilerProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL);
  }

  if (!env.OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY is required when BIOGRAPHER_PROVIDER=openai');
  }
  return new OpenAIChapterCompilerProvider(env.OPENAI_API_KEY, env.OPENAI_BIOGRAPHER_MODEL);
}
