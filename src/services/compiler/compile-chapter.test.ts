import { describe, expect, it } from 'vitest';
import type {
  AuthorProfile,
  ChapterEntryForCompilation,
  MemoryRepository,
  NarrativeDraftRecord,
} from '../../db/repository.js';
import { compileChapter } from './compile-chapter.js';
import { consolidateEntriesForCompilation } from './types.js';

describe('Chapter compiler', () => {
  it('merges complementary entries via consolidatedNote without duplicating threads', () => {
    const entries: ChapterEntryForCompilation[] = [
      {
        rawEntryId: 'raw-1',
        text: 'Íbamos en bici al río.',
        consolidatedNote: null,
        entryKind: 'memoria',
        relatedRawEntryId: null,
        capturedAt: new Date('2026-12-23T18:00:00Z'),
      },
      {
        rawEntryId: 'raw-2',
        text: 'Siempre iba con mi primo Luis.',
        consolidatedNote: 'Íbamos en bici al río, siempre acompañado de mi primo Luis.',
        entryKind: 'memoria',
        relatedRawEntryId: 'raw-1',
        capturedAt: new Date('2026-12-23T18:05:00Z'),
      },
    ];

    const { items, sourceEntryIds } = consolidateEntriesForCompilation(entries);
    expect(sourceEntryIds).toEqual(['raw-1', 'raw-2']);
    expect(items).toHaveLength(1);
    expect(items[0]?.narrativeMaterial).toBe(
      'Íbamos en bici al río, siempre acompañado de mi primo Luis.',
    );
  });

  it('creates an incremented narrative draft version for the matching chapter', async () => {
    const drafts: NarrativeDraftRecord[] = [];
    const author: AuthorProfile = {
      id: 'author-1',
      displayName: 'Héctor',
      preferredName: 'Héctor',
      bioSummary: null,
      knownContext: {
        personas_conocidas: ['Luis'],
        lugares_frecuentes: ['el río'],
        notas_biograficas: [],
      },
    };

    const repo = {
      async findChapterByTitleOrSlug() {
        return {
          id: 'chap-1',
          slug: 'tardes-en-bicicleta',
          title: 'Tardes en bicicleta',
          eraLabel: 'Infancia',
          entryCount: 1,
          updatedAt: new Date(),
        };
      },
      async listChapterEntriesForCompilation() {
        return [
          {
            rawEntryId: 'raw-1',
            text: 'Íbamos en bici al río.',
            consolidatedNote: null,
            entryKind: 'memoria',
            relatedRawEntryId: null,
            capturedAt: new Date('2026-12-23T18:00:00Z'),
          },
        ];
      },
      async insertNarrativeDraft(input: {
        chapterId: string;
        title: string;
        content: string;
        sourceEntryIds: string[];
      }) {
        const record: NarrativeDraftRecord = {
          id: `draft-${drafts.length + 1}`,
          chapterId: input.chapterId,
          version: drafts.length + 1,
          title: input.title,
          content: input.content,
          sourceEntryIds: input.sourceEntryIds,
          status: 'draft',
          createdAt: new Date(),
        };
        drafts.push(record);
        return record;
      },
    } as unknown as MemoryRepository;

    const result = await compileChapter(
      { author, chapterQuery: 'bicicleta' },
      {
        repository: repo,
        compilerProvider: {
          name: 'gemini',
          async compile(input) {
            return {
              title: input.chapterTitle,
              content: 'Por las tardes agarrábamos las bicicletas rumbo al río.',
              provider: 'gemini',
              model: 'gemini-4-hydrogen',
            };
          },
        },
      },
    );

    expect(result.found).toBe(true);
    expect(result.draft?.version).toBe(1);
    expect(result.draft?.content).toContain('bicicletas rumbo al río');
  });
});
