import { and, desc, eq } from 'drizzle-orm';
import type { Database } from './index.js';
import {
  authors,
  chapters,
  entryAnalyses,
  rawEntries,
  type ExtractedEntities,
} from './schema.js';

export type ChannelType = 'telegram' | 'whatsapp' | 'api';
export type InputType = 'voice' | 'text';
export type EntryKind = 'memoria' | 'reflexion' | 'hito' | 'idea';

export interface CreateRawEntryInput {
  authorId: string;
  channel: ChannelType;
  channelMessageId: string;
  inputType: InputType;
  rawText?: string | null;
  transcriptText?: string | null;
  audioUri?: string | null;
  audioMimeType?: string | null;
  audioDurationSec?: number | null;
  transcriptionProvider?: string | null;
  capturedAt: Date;
}

export interface CreateEntryAnalysisInput {
  rawEntryId: string;
  entryKind: EntryKind;
  entities: ExtractedEntities;
  suggestedChapterTitle: string;
  chapterId?: string | null;
  followUpQuestion?: string | null;
  botReply: string;
  provider: string;
  model: string;
}

export interface MemoryRepository {
  findOrCreateAuthorByTelegram(chatId: string, displayName: string): Promise<{ id: string; displayName: string }>;
  findRawEntryByChannelMessage(channel: ChannelType, channelMessageId: string): Promise<{ id: string } | null>;
  insertRawEntry(input: CreateRawEntryInput): Promise<{ id: string }>;
  findOrCreateChapter(authorId: string, title: string, eraLabel?: string | null): Promise<{ id: string; title: string }>;
  insertEntryAnalysis(input: CreateEntryAnalysisInput): Promise<{ id: string }>;
  listChapterTitles(authorId: string): Promise<string[]>;
}

export function slugifyChapterTitle(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'sin-capitulo';
}

export class DrizzleMemoryRepository implements MemoryRepository {
  constructor(private readonly db: Database) {}

  async findOrCreateAuthorByTelegram(
    chatId: string,
    displayName: string,
  ): Promise<{ id: string; displayName: string }> {
    const existing = await this.db
      .select({ id: authors.id, displayName: authors.displayName })
      .from(authors)
      .where(eq(authors.telegramChatId, chatId))
      .limit(1);

    if (existing[0]) {
      return existing[0];
    }

    const inserted = await this.db
      .insert(authors)
      .values({
        displayName,
        telegramChatId: chatId,
      })
      .returning({ id: authors.id, displayName: authors.displayName });

    if (!inserted[0]) {
      throw new Error('Failed to create author');
    }

    return inserted[0];
  }

  async findRawEntryByChannelMessage(
    channel: ChannelType,
    channelMessageId: string,
  ): Promise<{ id: string } | null> {
    const existing = await this.db
      .select({ id: rawEntries.id })
      .from(rawEntries)
      .where(
        and(
          eq(rawEntries.channel, channel),
          eq(rawEntries.channelMessageId, channelMessageId),
        ),
      )
      .limit(1);

    return existing[0] ?? null;
  }

  /**
   * Inserta una entrada cruda inmutable. No existen métodos de actualización
   * para rawText, transcriptText o audioUri (Regla de Oro #1).
   */
  async insertRawEntry(input: CreateRawEntryInput): Promise<{ id: string }> {
    const inserted = await this.db
      .insert(rawEntries)
      .values({
        authorId: input.authorId,
        channel: input.channel,
        channelMessageId: input.channelMessageId,
        inputType: input.inputType,
        rawText: input.rawText ?? null,
        transcriptText: input.transcriptText ?? null,
        audioUri: input.audioUri ?? null,
        audioMimeType: input.audioMimeType ?? null,
        audioDurationSec: input.audioDurationSec ?? null,
        transcriptionProvider: input.transcriptionProvider ?? null,
        capturedAt: input.capturedAt,
      })
      .returning({ id: rawEntries.id });

    if (!inserted[0]) {
      throw new Error('Failed to insert raw entry');
    }

    return inserted[0];
  }

  async findOrCreateChapter(
    authorId: string,
    title: string,
    eraLabel?: string | null,
  ): Promise<{ id: string; title: string }> {
    const slug = slugifyChapterTitle(title);

    const existing = await this.db
      .select({ id: chapters.id, title: chapters.title })
      .from(chapters)
      .where(and(eq(chapters.authorId, authorId), eq(chapters.slug, slug)))
      .limit(1);

    if (existing[0]) {
      return existing[0];
    }

    const inserted = await this.db
      .insert(chapters)
      .values({
        authorId,
        slug,
        title: title.trim() || 'Sin capítulo',
        eraLabel: eraLabel ?? null,
      })
      .returning({ id: chapters.id, title: chapters.title });

    if (!inserted[0]) {
      throw new Error('Failed to create chapter');
    }

    return inserted[0];
  }

  async insertEntryAnalysis(input: CreateEntryAnalysisInput): Promise<{ id: string }> {
    const inserted = await this.db
      .insert(entryAnalyses)
      .values({
        rawEntryId: input.rawEntryId,
        entryKind: input.entryKind,
        entities: input.entities,
        suggestedChapterTitle: input.suggestedChapterTitle,
        chapterId: input.chapterId ?? null,
        followUpQuestion: input.followUpQuestion ?? null,
        botReply: input.botReply,
        provider: input.provider,
        model: input.model,
      })
      .returning({ id: entryAnalyses.id });

    if (!inserted[0]) {
      throw new Error('Failed to insert entry analysis');
    }

    return inserted[0];
  }

  async listChapterTitles(authorId: string): Promise<string[]> {
    const rows = await this.db
      .select({ title: chapters.title })
      .from(chapters)
      .where(eq(chapters.authorId, authorId))
      .orderBy(desc(chapters.updatedAt));

    return rows.map((r) => r.title);
  }
}
