import { z } from 'zod';
import type { AuthorProfile, RecentMemoryContext } from '../../db/repository.js';

export const EntryKindSchema = z.enum(['memoria', 'reflexion', 'hito', 'idea']);
export const EntryRelationSchema = z.enum(['nueva', 'complemento', 'repeticion']);

export const ExtractedEntitiesSchema = z.object({
  personas: z.array(z.string().trim().min(1)).default([]),
  lugares: z.array(z.string().trim().min(1)).default([]),
  epoca_aproximada: z.string().trim().min(1).nullable().default(null),
});

export const AuthorProfileUpdatesSchema = z
  .object({
    preferred_name: z.string().trim().min(1).max(80).nullable().optional(),
    new_context_notes: z.array(z.string().trim().min(1).max(160)).default([]),
  })
  .default({ new_context_notes: [] });

export const BiographerAnalysisSchema = z.object({
  entry_kind: EntryKindSchema,
  entities: ExtractedEntitiesSchema,
  suggested_chapter_title: z.string().trim().min(1).max(120),
  relation_type: EntryRelationSchema.default('nueva'),
  related_entry_id: z.string().trim().min(1).nullable().default(null),
  consolidated_note: z.string().trim().min(1).max(2000).nullable().default(null),
  follow_up_question: z.string().trim().min(1).max(240).nullable().default(null),
  bot_reply: z.string().trim().min(1).max(500),
  author_profile_updates: AuthorProfileUpdatesSchema,
});

export type BiographerAnalysis = z.infer<typeof BiographerAnalysisSchema>;

export interface BiographerInput {
  entryText: string;
  author: Pick<AuthorProfile, 'displayName' | 'preferredName' | 'bioSummary' | 'knownContext'>;
  existingChapters: string[];
  recentMemories: RecentMemoryContext[];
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
