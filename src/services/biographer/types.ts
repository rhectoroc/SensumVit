import { z } from 'zod';

export const EntryKindSchema = z.enum(['memoria', 'reflexion', 'hito', 'idea']);

export const ExtractedEntitiesSchema = z.object({
  personas: z.array(z.string().trim().min(1)).default([]),
  lugares: z.array(z.string().trim().min(1)).default([]),
  epoca_aproximada: z.string().trim().min(1).nullable().default(null),
});

export const BiographerAnalysisSchema = z.object({
  entry_kind: EntryKindSchema,
  entities: ExtractedEntitiesSchema,
  suggested_chapter_title: z.string().trim().min(1).max(120),
  follow_up_question: z.string().trim().min(1).max(240).nullable().default(null),
  bot_reply: z.string().trim().min(1).max(500),
});

export type BiographerAnalysis = z.infer<typeof BiographerAnalysisSchema>;

export interface BiographerInput {
  entryText: string;
  authorName: string;
  existingChapters: string[];
  inputType: 'voice' | 'text';
}

export interface BiographerResult {
  analysis: BiographerAnalysis;
  provider: string;
  model: string;
}

export interface BiographerProvider {
  readonly name: string;
  analyze(input: BiographerInput): Promise<BiographerResult>;
}
