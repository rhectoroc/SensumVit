import { and, asc, desc, eq, max, notInArray, or, sql } from 'drizzle-orm';
import type { Database } from './index.js';
import {
  authors,
  chapters,
  entryAnalyses,
  narrativeDrafts,
  rawEntries,
  type AuthorKnownContext,
  type ExtractedEntities,
} from './schema.js';

export type ChannelType = 'telegram' | 'whatsapp' | 'api';
export type InputType = 'voice' | 'text';
export type EntryKind = 'memoria' | 'reflexion' | 'hito' | 'idea';
export type EntryRelationType = 'nueva' | 'complemento' | 'repeticion';

export interface AuthorProfile {
  id: string;
  displayName: string;
  preferredName: string | null;
  bioSummary: string | null;
  knownContext: AuthorKnownContext;
}

export interface RecentMemoryContext {
  rawEntryId: string;
  text: string;
  entryKind: EntryKind | null;
  chapterTitle: string | null;
  consolidatedNote: string | null;
  followUpQuestion: string | null;
  capturedAt: Date;
}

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
  relationType: EntryRelationType;
  relatedRawEntryId?: string | null;
  consolidatedNote?: string | null;
  followUpQuestion?: string | null;
  botReply: string;
  provider: string;
  model: string;
}

export interface ContextCorrection {
  old_value: string;
  new_value: string;
}

export interface UpdateAuthorContextInput {
  preferredName?: string | null;
  bioSummary?: string | null;
  personas?: string[];
  lugares?: string[];
  notasBiograficas?: string[];
  corrections?: ContextCorrection[];
}

export interface ChapterSummary {
  id: string;
  slug: string;
  title: string;
  eraLabel: string | null;
  entryCount: number;
  updatedAt: Date;
}

export interface ChapterEntryForCompilation {
  rawEntryId: string;
  text: string;
  consolidatedNote: string | null;
  entryKind: EntryKind;
  relatedRawEntryId: string | null;
  capturedAt: Date;
}

export interface NarrativeDraftRecord {
  id: string;
  chapterId: string;
  version: number;
  title: string;
  content: string;
  sourceEntryIds: string[];
  status: 'draft' | 'reviewed' | 'published';
  createdAt: Date;
}

export interface CreateNarrativeDraftInput {
  chapterId: string;
  title: string;
  content: string;
  sourceEntryIds: string[];
}

export interface MemoryRepository {
  findOrCreateAuthorByTelegram(chatId: string, displayName: string): Promise<AuthorProfile>;
  findAuthorByTelegram(chatId: string): Promise<AuthorProfile | null>;
  findRawEntryByChannelMessage(channel: ChannelType, channelMessageId: string): Promise<{ id: string } | null>;
  insertRawEntry(input: CreateRawEntryInput): Promise<{ id: string }>;
  findOrCreateChapter(authorId: string, title: string, eraLabel?: string | null): Promise<{ id: string; title: string }>;
  insertEntryAnalysis(input: CreateEntryAnalysisInput): Promise<{ id: string }>;
  listChapterTitles(authorId: string): Promise<string[]>;
  listChaptersWithCounts(authorId: string): Promise<ChapterSummary[]>;
  findChapterByTitleOrSlug(authorId: string, query?: string): Promise<ChapterSummary | null>;
  listChapterEntriesForCompilation(chapterId: string): Promise<ChapterEntryForCompilation[]>;
  insertNarrativeDraft(input: CreateNarrativeDraftInput): Promise<NarrativeDraftRecord>;
  getLatestNarrativeDraft(chapterId: string): Promise<NarrativeDraftRecord | null>;
  listRecentMemories(authorId: string, limit?: number): Promise<RecentMemoryContext[]>;
  searchRelatedMemories(
    authorId: string,
    queryText: string,
    excludeRawEntryIds: string[],
    limit?: number,
  ): Promise<RecentMemoryContext[]>;
  updateAuthorContext(authorId: string, update: UpdateAuthorContextInput): Promise<void>;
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

function applyCorrections(items: string[], corrections: ContextCorrection[] | undefined): string[] {
  if (!corrections || corrections.length === 0) {
    return items;
  }
  return items.map((item) => {
    let updated = item;
    for (const corr of corrections) {
      const oldTrimmed = corr.old_value.trim();
      const newTrimmed = corr.new_value.trim();
      if (!oldTrimmed || !newTrimmed) continue;
      if (updated.toLowerCase() === oldTrimmed.toLowerCase()) {
        updated = newTrimmed;
      } else if (updated.toLowerCase().includes(oldTrimmed.toLowerCase())) {
        const escaped = oldTrimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        updated = updated.replace(new RegExp(escaped, 'gi'), newTrimmed);
      }
    }
    return updated;
  });
}

const SPANISH_STOPWORDS = new Set([
  'para', 'como', 'pero', 'cuando', 'donde', 'sobre', 'entre', 'porque',
  'tiene', 'habia', 'tenia', 'esta', 'esto', 'estos', 'estas', 'ellos',
  'ellas', 'nosotros', 'ustedes', 'tambien', 'siempre', 'nunca', 'mucho',
  'poco', 'todo', 'toda', 'todos', 'todas', 'desde', 'hasta', 'hacia',
  'algo', 'alguien', 'ninguno', 'bueno', 'buena', 'hola', 'gracias',
]);

export function extractSearchKeywords(text: string, maxKeywords = 8): string[] {
  const words = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !SPANISH_STOPWORDS.has(w));

  return Array.from(new Set(words)).slice(0, maxKeywords);
}

function mergeUniqueStrings(existing: string[], incoming: string[] | undefined, maxItems = 50): string[] {
  if (!incoming || incoming.length === 0) {
    return existing;
  }
  const seen = new Set(existing.map((s) => s.toLowerCase()));
  const merged = [...existing];
  for (const item of incoming) {
    const trimmed = item.trim();
    if (trimmed && !seen.has(trimmed.toLowerCase())) {
      seen.add(trimmed.toLowerCase());
      merged.push(trimmed);
    }
  }
  return merged.slice(-maxItems);
}

export class DrizzleMemoryRepository implements MemoryRepository {
  constructor(private readonly db: Database) {}

  async findAuthorByTelegram(chatId: string): Promise<AuthorProfile | null> {
    const rows = await this.db
      .select({
        id: authors.id,
        displayName: authors.displayName,
        preferredName: authors.preferredName,
        bioSummary: authors.bioSummary,
        knownContext: authors.knownContext,
      })
      .from(authors)
      .where(eq(authors.telegramChatId, chatId))
      .limit(1);

    return rows[0] ?? null;
  }

  async findOrCreateAuthorByTelegram(
    chatId: string,
    displayName: string,
  ): Promise<AuthorProfile> {
    const existing = await this.findAuthorByTelegram(chatId);
    if (existing) {
      return existing;
    }

    const inserted = await this.db
      .insert(authors)
      .values({
        displayName,
        telegramChatId: chatId,
      })
      .returning({
        id: authors.id,
        displayName: authors.displayName,
        preferredName: authors.preferredName,
        bioSummary: authors.bioSummary,
        knownContext: authors.knownContext,
      });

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
        relationType: input.relationType,
        relatedRawEntryId: input.relatedRawEntryId ?? null,
        consolidatedNote: input.consolidatedNote ?? null,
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

  async listChaptersWithCounts(authorId: string): Promise<ChapterSummary[]> {
    const rows = await this.db
      .select({
        id: chapters.id,
        slug: chapters.slug,
        title: chapters.title,
        eraLabel: chapters.eraLabel,
        updatedAt: chapters.updatedAt,
        entryCount: sql<number>`count(${entryAnalyses.id})::int`,
      })
      .from(chapters)
      .leftJoin(entryAnalyses, eq(entryAnalyses.chapterId, chapters.id))
      .where(eq(chapters.authorId, authorId))
      .groupBy(chapters.id)
      .orderBy(desc(chapters.updatedAt));

    return rows;
  }

  async findChapterByTitleOrSlug(
    authorId: string,
    query?: string,
  ): Promise<ChapterSummary | null> {
    const all = await this.listChaptersWithCounts(authorId);
    if (all.length === 0) {
      return null;
    }

    if (!query || !query.trim()) {
      return all[0] ?? null;
    }

    const normalized = slugifyChapterTitle(query);
    const exact = all.find(
      (c) => c.slug === normalized || c.title.toLowerCase() === query.trim().toLowerCase(),
    );
    if (exact) {
      return exact;
    }

    const partial = all.find(
      (c) =>
        c.slug.includes(normalized) ||
        c.title.toLowerCase().includes(query.trim().toLowerCase()),
    );
    return partial ?? null;
  }

  async listChapterEntriesForCompilation(
    chapterId: string,
  ): Promise<ChapterEntryForCompilation[]> {
    const rows = await this.db
      .select({
        rawEntryId: rawEntries.id,
        rawText: rawEntries.rawText,
        transcriptText: rawEntries.transcriptText,
        consolidatedNote: entryAnalyses.consolidatedNote,
        entryKind: entryAnalyses.entryKind,
        relatedRawEntryId: entryAnalyses.relatedRawEntryId,
        capturedAt: rawEntries.capturedAt,
      })
      .from(entryAnalyses)
      .innerJoin(rawEntries, eq(entryAnalyses.rawEntryId, rawEntries.id))
      .where(eq(entryAnalyses.chapterId, chapterId))
      .orderBy(asc(rawEntries.capturedAt));

    return rows.map((r) => ({
      rawEntryId: r.rawEntryId,
      text: r.transcriptText ?? r.rawText ?? '',
      consolidatedNote: r.consolidatedNote ?? null,
      entryKind: r.entryKind,
      relatedRawEntryId: r.relatedRawEntryId ?? null,
      capturedAt: r.capturedAt,
    }));
  }

  async insertNarrativeDraft(
    input: CreateNarrativeDraftInput,
  ): Promise<NarrativeDraftRecord> {
    const maxRows = await this.db
      .select({ maxVersion: max(narrativeDrafts.version) })
      .from(narrativeDrafts)
      .where(eq(narrativeDrafts.chapterId, input.chapterId));

    const nextVersion = (maxRows[0]?.maxVersion ?? 0) + 1;

    const inserted = await this.db
      .insert(narrativeDrafts)
      .values({
        chapterId: input.chapterId,
        version: nextVersion,
        title: input.title,
        content: input.content,
        sourceEntryIds: input.sourceEntryIds,
        status: 'draft',
      })
      .returning();

    if (!inserted[0]) {
      throw new Error('Failed to insert narrative draft');
    }

    return inserted[0];
  }

  async getLatestNarrativeDraft(
    chapterId: string,
  ): Promise<NarrativeDraftRecord | null> {
    const rows = await this.db
      .select()
      .from(narrativeDrafts)
      .where(eq(narrativeDrafts.chapterId, chapterId))
      .orderBy(desc(narrativeDrafts.version))
      .limit(1);

    return rows[0] ?? null;
  }

  async listRecentMemories(authorId: string, limit = 5): Promise<RecentMemoryContext[]> {
    const rows = await this.db
      .select({
        rawEntryId: rawEntries.id,
        rawText: rawEntries.rawText,
        transcriptText: rawEntries.transcriptText,
        capturedAt: rawEntries.capturedAt,
        entryKind: entryAnalyses.entryKind,
        suggestedChapterTitle: entryAnalyses.suggestedChapterTitle,
        consolidatedNote: entryAnalyses.consolidatedNote,
        followUpQuestion: entryAnalyses.followUpQuestion,
      })
      .from(rawEntries)
      .leftJoin(entryAnalyses, eq(entryAnalyses.rawEntryId, rawEntries.id))
      .where(eq(rawEntries.authorId, authorId))
      .orderBy(desc(rawEntries.capturedAt))
      .limit(limit);

    return rows.map((r) => ({
      rawEntryId: r.rawEntryId,
      text: r.transcriptText ?? r.rawText ?? '',
      entryKind: r.entryKind ?? null,
      chapterTitle: r.suggestedChapterTitle ?? null,
      consolidatedNote: r.consolidatedNote ?? null,
      followUpQuestion: r.followUpQuestion ?? null,
      capturedAt: r.capturedAt,
    }));
  }

  async searchRelatedMemories(
    authorId: string,
    queryText: string,
    excludeRawEntryIds: string[],
    limit = 4,
  ): Promise<RecentMemoryContext[]> {
    const keywords = extractSearchKeywords(queryText);
    if (keywords.length === 0) {
      return [];
    }

    const keywordConditions = keywords.map((kw) => {
      const pattern = `%${kw}%`;
      return or(
        sql`coalesce(${rawEntries.rawText}, '') ILIKE ${pattern}`,
        sql`coalesce(${rawEntries.transcriptText}, '') ILIKE ${pattern}`,
        sql`coalesce(${entryAnalyses.consolidatedNote}, '') ILIKE ${pattern}`,
        sql`coalesce(${entryAnalyses.entities}::text, '') ILIKE ${pattern}`,
      );
    });

    const baseConditions = [
      eq(rawEntries.authorId, authorId),
      or(...keywordConditions),
    ];

    if (excludeRawEntryIds.length > 0) {
      baseConditions.push(notInArray(rawEntries.id, excludeRawEntryIds));
    }

    const rows = await this.db
      .select({
        rawEntryId: rawEntries.id,
        rawText: rawEntries.rawText,
        transcriptText: rawEntries.transcriptText,
        capturedAt: rawEntries.capturedAt,
        entryKind: entryAnalyses.entryKind,
        suggestedChapterTitle: entryAnalyses.suggestedChapterTitle,
        consolidatedNote: entryAnalyses.consolidatedNote,
        followUpQuestion: entryAnalyses.followUpQuestion,
      })
      .from(rawEntries)
      .leftJoin(entryAnalyses, eq(entryAnalyses.rawEntryId, rawEntries.id))
      .where(and(...baseConditions))
      .orderBy(desc(rawEntries.capturedAt))
      .limit(limit);

    return rows.map((r) => ({
      rawEntryId: r.rawEntryId,
      text: r.transcriptText ?? r.rawText ?? '',
      entryKind: r.entryKind ?? null,
      chapterTitle: r.suggestedChapterTitle ?? null,
      consolidatedNote: r.consolidatedNote ?? null,
      followUpQuestion: r.followUpQuestion ?? null,
      capturedAt: r.capturedAt,
    }));
  }

  async updateAuthorContext(
    authorId: string,
    update: UpdateAuthorContextInput,
  ): Promise<void> {
    const current = await this.db
      .select({
        preferredName: authors.preferredName,
        bioSummary: authors.bioSummary,
        knownContext: authors.knownContext,
      })
      .from(authors)
      .where(eq(authors.id, authorId))
      .limit(1);

    const row = current[0];
    if (!row) {
      return;
    }

    const nextContext: AuthorKnownContext = {
      personas_conocidas: mergeUniqueStrings(
        applyCorrections(row.knownContext.personas_conocidas, update.corrections),
        update.personas,
      ),
      lugares_frecuentes: mergeUniqueStrings(
        applyCorrections(row.knownContext.lugares_frecuentes, update.corrections),
        update.lugares,
      ),
      notas_biograficas: mergeUniqueStrings(
        applyCorrections(row.knownContext.notas_biograficas, update.corrections),
        update.notasBiograficas,
      ),
    };

    await this.db
      .update(authors)
      .set({
        preferredName:
          update.preferredName !== undefined ? update.preferredName : row.preferredName,
        bioSummary:
          update.bioSummary !== undefined && update.bioSummary !== null
            ? update.bioSummary
            : row.bioSummary,
        knownContext: nextContext,
        updatedAt: new Date(),
      })
      .where(eq(authors.id, authorId));
  }
}
