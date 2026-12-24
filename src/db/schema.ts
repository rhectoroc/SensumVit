import {
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  jsonb,
  pgEnum,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const channelEnum = pgEnum('channel', ['telegram', 'whatsapp', 'api']);
export const inputTypeEnum = pgEnum('input_type', ['voice', 'text']);
export const entryKindEnum = pgEnum('entry_kind', ['memoria', 'reflexion', 'hito', 'idea']);
export const entryRelationEnum = pgEnum('entry_relation', ['nueva', 'complemento', 'repeticion']);
export const draftStatusEnum = pgEnum('draft_status', ['draft', 'reviewed', 'published']);

export interface ExtractedEntities {
  personas: string[];
  lugares: string[];
  epoca_aproximada: string | null;
}

export interface AuthorKnownContext {
  personas_conocidas: string[];
  lugares_frecuentes: string[];
  notas_biograficas: string[];
}

export const authors = pgTable('authors', {
  id: uuid('id').defaultRandom().primaryKey(),
  displayName: text('display_name').notNull(),
  preferredName: text('preferred_name'),
  bioSummary: text('bio_summary'),
  knownContext: jsonb('known_context')
    .$type<AuthorKnownContext>()
    .default({ personas_conocidas: [], lugares_frecuentes: [], notas_biograficas: [] })
    .notNull(),
  telegramChatId: text('telegram_chat_id').unique(),
  whatsappPhone: text('whatsapp_phone').unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Fuente de verdad inmutable.
 * Regla de Oro #1: rawText, transcriptText y audioUri nunca se modifican ni sobrescriben.
 */
export const rawEntries = pgTable(
  'raw_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    authorId: uuid('author_id')
      .notNull()
      .references(() => authors.id, { onDelete: 'cascade' }),
    channel: channelEnum('channel').notNull(),
    channelMessageId: text('channel_message_id').notNull(),
    inputType: inputTypeEnum('input_type').notNull(),
    rawText: text('raw_text'),
    transcriptText: text('transcript_text'),
    audioUri: text('audio_uri'),
    audioMimeType: text('audio_mime_type'),
    audioDurationSec: integer('audio_duration_sec'),
    transcriptionProvider: text('transcription_provider'),
    capturedAt: timestamp('captured_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('raw_entries_channel_msg_uidx').on(table.channel, table.channelMessageId),
  ],
);

/**
 * Capítulos de la biografía viva (capa derivada y editable).
 */
export const chapters = pgTable(
  'chapters',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    authorId: uuid('author_id')
      .notNull()
      .references(() => authors.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    eraLabel: text('era_label'),
    orderIndex: integer('order_index').default(0).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('chapters_author_slug_uidx').on(table.authorId, table.slug)],
);

/**
 * Análisis y metadatos extraídos por el biógrafo IA (capa derivada, re-procesable).
 */
export const entryAnalyses = pgTable('entry_analyses', {
  id: uuid('id').defaultRandom().primaryKey(),
  rawEntryId: uuid('raw_entry_id')
    .notNull()
    .references(() => rawEntries.id, { onDelete: 'cascade' }),
  entryKind: entryKindEnum('entry_kind').notNull(),
  entities: jsonb('entities').$type<ExtractedEntities>().notNull(),
  suggestedChapterTitle: text('suggested_chapter_title').notNull(),
  chapterId: uuid('chapter_id').references(() => chapters.id, { onDelete: 'set null' }),
  relationType: entryRelationEnum('relation_type').default('nueva').notNull(),
  relatedRawEntryId: uuid('related_raw_entry_id'),
  consolidatedNote: text('consolidated_note'),
  followUpQuestion: text('follow_up_question'),
  botReply: text('bot_reply').notNull(),
  provider: text('provider').notNull(),
  model: text('model').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Borradores narrativos editables de la biografía viva.
 */
export const narrativeDrafts = pgTable('narrative_drafts', {
  id: uuid('id').defaultRandom().primaryKey(),
  chapterId: uuid('chapter_id')
    .notNull()
    .references(() => chapters.id, { onDelete: 'cascade' }),
  version: integer('version').default(1).notNull(),
  title: text('title').notNull(),
  content: text('content').notNull(),
  sourceEntryIds: jsonb('source_entry_ids').$type<string[]>().default([]).notNull(),
  status: draftStatusEnum('status').default('draft').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
