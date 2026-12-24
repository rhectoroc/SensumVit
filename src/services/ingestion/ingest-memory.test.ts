import { describe, expect, it } from 'vitest';
import type {
  AuthorProfile,
  CreateEntryAnalysisInput,
  CreateRawEntryInput,
  MemoryRepository,
  UpdateAuthorContextInput,
} from '../../db/repository.js';
import { ingestMemory } from './ingest-memory.js';

function createInMemoryRepo() {
  const rawEntries: Array<CreateRawEntryInput & { id: string }> = [];
  const analyses: Array<CreateEntryAnalysisInput & { id: string }> = [];
  const chapters: Array<{ id: string; authorId: string; title: string }> = [];
  const authorUpdates: UpdateAuthorContextInput[] = [];
  const authors = new Map<string, AuthorProfile>();

  const repo: MemoryRepository = {
    async findAuthorByTelegram(chatId) {
      return authors.get(chatId) ?? null;
    },
    async findOrCreateAuthorByTelegram(chatId, displayName) {
      const existing = authors.get(chatId);
      if (existing) return existing;
      const created: AuthorProfile = {
        id: `author-${chatId}`,
        displayName,
        preferredName: null,
        bioSummary: null,
        knownContext: {
          personas_conocidas: [],
          lugares_frecuentes: [],
          notas_biograficas: [],
        },
      };
      authors.set(chatId, created);
      return created;
    },
    async findRawEntryByChannelMessage(channel, channelMessageId) {
      const found = rawEntries.find(
        (e) => e.channel === channel && e.channelMessageId === channelMessageId,
      );
      return found ? { id: found.id } : null;
    },
    async insertRawEntry(input) {
      const id = `raw-${rawEntries.length + 1}`;
      rawEntries.push({ ...input, id });
      return { id };
    },
    async findOrCreateChapter(authorId, title) {
      const existing = chapters.find((c) => c.authorId === authorId && c.title === title);
      if (existing) return existing;
      const created = { id: `chap-${chapters.length + 1}`, authorId, title };
      chapters.push(created);
      return created;
    },
    async insertEntryAnalysis(input) {
      const id = `analysis-${analyses.length + 1}`;
      analyses.push({ ...input, id });
      return { id };
    },
    async listChapterTitles(authorId) {
      return chapters.filter((c) => c.authorId === authorId).map((c) => c.title);
    },
    async listChaptersWithCounts(authorId) {
      return chapters
        .filter((c) => c.authorId === authorId)
        .map((c) => ({
          id: c.id,
          slug: c.title.toLowerCase(),
          title: c.title,
          eraLabel: null,
          entryCount: 0,
          updatedAt: new Date(),
        }));
    },
    async findChapterByTitleOrSlug() {
      return null;
    },
    async listChapterEntriesForCompilation() {
      return [];
    },
    async insertNarrativeDraft(input) {
      return {
        id: 'draft-1',
        chapterId: input.chapterId,
        version: 1,
        title: input.title,
        content: input.content,
        sourceEntryIds: input.sourceEntryIds,
        status: 'draft',
        createdAt: new Date(),
      };
    },
    async getLatestNarrativeDraft() {
      return null;
    },
    async listRecentMemories(authorId) {
      return rawEntries
        .filter((e) => e.authorId === authorId)
        .map((e) => {
          const analysis = analyses.find((a) => a.rawEntryId === e.id);
          return {
            rawEntryId: e.id,
            text: e.transcriptText ?? e.rawText ?? '',
            entryKind: analysis?.entryKind ?? null,
            chapterTitle: analysis?.suggestedChapterTitle ?? null,
            consolidatedNote: analysis?.consolidatedNote ?? null,
            followUpQuestion: analysis?.followUpQuestion ?? null,
            capturedAt: e.capturedAt,
          };
        });
    },
    async searchRelatedMemories() {
      return [];
    },
    async updateAuthorContext(_authorId, update) {
      authorUpdates.push(update);
    },
  };

  return { repo, rawEntries, analyses, chapters, authorUpdates };
}

describe('ingestMemory pipeline', () => {
  it('stores voice audio immutably, transcribes faithfully, and creates derived analysis', async () => {
    const { repo, rawEntries, analyses } = createInMemoryRepo();

    const result = await ingestMemory(
      {
        channel: 'telegram',
        channelMessageId: '100:1',
        authorChannelId: '100',
        authorDisplayName: 'Héctor',
        capturedAt: new Date('2026-12-23T20:00:00Z'),
        audio: {
          buffer: Buffer.from('fake-ogg-bytes'),
          mimeType: 'audio/ogg',
          fileName: 'voice.ogg',
          durationSec: 12,
        },
      },
      {
        repository: repo,
        audioStorageDir: './tmp-test-audio',
        persistAudio: async (_dir, authorId) => ({
          audioUri: `/immutable/${authorId}/123.ogg`,
          fileName: '123.ogg',
        }),
        transcriptionProvider: {
          name: 'gemini',
          async transcribe() {
            return {
              text: 'Me acuerdo clarito cuando nos íbamos en bici al río.',
              provider: 'gemini',
              model: 'gemini-2.5-flash',
            };
          },
        },
        biographerProvider: {
          name: 'gemini',
          async analyze() {
            return {
              provider: 'gemini',
              model: 'gemini-2.5-flash',
              analysis: {
                entry_kind: 'memoria',
                entities: {
                  personas: [],
                  lugares: ['el río'],
                  epoca_aproximada: 'Infancia',
                },
                suggested_chapter_title: 'Tardes en bicicleta',
                relation_type: 'nueva',
                related_entry_id: null,
                consolidated_note: null,
                follow_up_question: '¿Con quién solías ir hasta el río?',
                bot_reply: 'Guardé ese recuerdo de las tardes en bici tal como lo contaste.',
                intent: 'relato',
                author_profile_updates: {
                  preferred_name: null,
                  new_context_notes: [],
                  corrections: [],
                },
              },
            };
          },
        },
      },
    );

    expect(result.duplicate).toBe(false);
    expect(result.replyText).toBe(
      'Guardé ese recuerdo de las tardes en bici tal como lo contaste.\n\n¿Con quién solías ir hasta el río?',
    );
    expect(rawEntries).toHaveLength(1);
    expect(rawEntries[0]?.transcriptText).toBe(
      'Me acuerdo clarito cuando nos íbamos en bici al río.',
    );
    expect(rawEntries[0]?.audioUri).toBe('/immutable/author-100/123.ogg');
    expect(analyses).toHaveLength(1);
    expect(analyses[0]?.entryKind).toBe('memoria');
  });

  it('skips duplicate channel messages idempotently', async () => {
    const { repo, rawEntries } = createInMemoryRepo();
    await repo.insertRawEntry({
      authorId: 'author-100',
      channel: 'telegram',
      channelMessageId: '100:2',
      inputType: 'text',
      rawText: 'Ya existo',
      capturedAt: new Date(),
    });

    const result = await ingestMemory(
      {
        channel: 'telegram',
        channelMessageId: '100:2',
        authorChannelId: '100',
        authorDisplayName: 'Héctor',
        capturedAt: new Date(),
        text: 'Ya existo',
      },
      {
        repository: repo,
        audioStorageDir: './tmp-test-audio',
        transcriptionProvider: {
          name: 'gemini',
          async transcribe() {
            throw new Error('Should not be called');
          },
        },
        biographerProvider: {
          name: 'gemini',
          async analyze() {
            throw new Error('Should not be called');
          },
        },
      },
    );

    expect(result.duplicate).toBe(true);
    expect(rawEntries).toHaveLength(1);
  });

  it('links and consolidates a complementary memory without modifying raw_entries', async () => {
    const { repo, rawEntries, analyses } = createInMemoryRepo();
    await repo.findOrCreateAuthorByTelegram('100', 'Héctor');
    const first = await repo.insertRawEntry({
      authorId: 'author-100',
      channel: 'telegram',
      channelMessageId: '100:10',
      inputType: 'text',
      rawText: 'Íbamos en bici al río por las tardes.',
      capturedAt: new Date('2026-12-23T19:00:00Z'),
    });

    await ingestMemory(
      {
        channel: 'telegram',
        channelMessageId: '100:11',
        authorChannelId: '100',
        authorDisplayName: 'Héctor',
        capturedAt: new Date('2026-12-23T19:05:00Z'),
        text: 'Se me olvidó decir que siempre iba con mi primo Luis.',
      },
      {
        repository: repo,
        audioStorageDir: './tmp-test-audio',
        transcriptionProvider: {
          name: 'gemini',
          async transcribe() {
            throw new Error('unused');
          },
        },
        biographerProvider: {
          name: 'gemini',
          async analyze() {
            return {
              provider: 'gemini',
              model: 'gemini-4-hydrogen',
              analysis: {
                entry_kind: 'memoria',
                entities: {
                  personas: ['Luis'],
                  lugares: ['el río'],
                  epoca_aproximada: 'Infancia',
                },
                suggested_chapter_title: 'Tardes en bicicleta',
                relation_type: 'complemento',
                related_entry_id: first.id,
                consolidated_note:
                  'Íbamos en bici al río por las tardes, siempre acompañado de mi primo Luis.',
                follow_up_question: null,
                bot_reply: 'Ya tenía ese recuerdo del río; sumé que ibas con tu primo Luis.',
                intent: 'respuesta',
                author_profile_updates: {
                  preferred_name: null,
                  new_context_notes: [],
                  corrections: [],
                },
              },
            };
          },
        },
      },
    );

    expect(rawEntries).toHaveLength(2);
    expect(rawEntries[0]?.rawText).toBe('Íbamos en bici al río por las tardes.');
    expect(analyses[0]?.relationType).toBe('complemento');
    expect(analyses[0]?.relatedRawEntryId).toBe(first.id);
    expect(analyses[0]?.consolidatedNote).toContain('primo Luis');
  });
});
