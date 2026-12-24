import type { Env } from '../../config/env.js';
import { GeminiTranscriptionProvider } from './gemini-provider.js';
import { OpenAITranscriptionProvider } from './openai-provider.js';
import type { TranscriptionProvider } from './types.js';

export * from './types.js';
export * from './audio-storage.js';
export { GeminiTranscriptionProvider } from './gemini-provider.js';
export { OpenAITranscriptionProvider } from './openai-provider.js';

export function createTranscriptionProvider(env: Env): TranscriptionProvider {
  if (env.TRANSCRIPTION_PROVIDER === 'gemini') {
    if (!env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY is required when TRANSCRIPTION_PROVIDER=gemini');
    }
    return new GeminiTranscriptionProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL);
  }

  if (!env.OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY is required when TRANSCRIPTION_PROVIDER=openai');
  }
  return new OpenAITranscriptionProvider(
    env.OPENAI_API_KEY,
    env.OPENAI_TRANSCRIPTION_MODEL,
  );
}
