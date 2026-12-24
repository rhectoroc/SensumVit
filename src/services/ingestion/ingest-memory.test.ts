import { describe, expect, it } from 'vitest';
import type {
  CreateEntryAnalysisInput,
  CreateRawEntryInput,
  MemoryRepository,
} from '../../db/repository.js';
import { ingestMemory } from './ingest-memory.js';

function createInMemoryRepo() {
  const rawEntries: Array<CreateRawEntryInput & { id: string }> = [];
  const analyses: Array<CreateEntryAnalysisInput & { id: string }> = [];
  const chapters: Array<{ id: string; authorId: string; title: string }> = [];

  const repo: MemoryRepository = {
    async findOrCreateAuthorByTelegram(chatId, displayName) {
      return { id: `author-${chatId}`, displayName };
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
  };

  return { repo, rawEntries, analyses, chapters };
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
                follow_up_question: '¿Con quién solías ir hasta el río?',
                bot_reply: 'Guardé ese recuerdo de las tardes en bici tal como lo contaste.',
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
});
