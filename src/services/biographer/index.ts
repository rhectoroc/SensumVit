import type { Env } from '../../config/env.js';
import { GeminiBiographerProvider } from './gemini-provider.js';
import { OpenAIBiographerProvider } from './openai-provider.js';
import type { BiographerProvider } from './types.js';

export * from './types.js';
export * from './prompt.js';
export { GeminiBiographerProvider, parseBiographerJson } from './gemini-provider.js';
export { OpenAIBiographerProvider } from './openai-provider.js';

export function createBiographerProvider(env: Env): BiographerProvider {
  if (env.BIOGRAPHER_PROVIDER === 'gemini') {
    if (!env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY is required when BIOGRAPHER_PROVIDER=gemini');
    }
    return new GeminiBiographerProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL);
  }

  if (!env.OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY is required when BIOGRAPHER_PROVIDER=openai');
  }
  return new OpenAIBiographerProvider(env.OPENAI_API_KEY, env.OPENAI_BIOGRAPHER_MODEL);
}
