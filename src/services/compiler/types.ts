import type { AuthorProfile, ChapterEntryForCompilation } from '../../db/repository.js';

export interface CompileChapterInput {
  chapterTitle: string;
  eraLabel: string | null;
  author: Pick<AuthorProfile, 'displayName' | 'preferredName' | 'knownContext'>;
  entries: Array<{
    rawEntryId: string;
    entryKind: string;
    narrativeMaterial: string;
    capturedAt: Date;
  }>;
}

export interface CompileChapterOutput {
  title: string;
  content: string;
  provider: string;
  model: string;
}

export interface ChapterCompilerProvider {
  readonly name: string;
  compile(input: CompileChapterInput): Promise<CompileChapterOutput>;
}

export function consolidateEntriesForCompilation(
  entries: ChapterEntryForCompilation[],
): {
  items: CompileChapterInput['entries'];
  sourceEntryIds: string[];
} {
  const sourceEntryIds = entries.map((e) => e.rawEntryId);

  // Si una entrada posterior complementa/repite una anterior con consolidatedNote,
  // actualizamos el texto del hilo original y evitamos duplicar la entrada repetida.
  const byId = new Map<string, CompileChapterInput['entries'][number]>();
  const orderedIds: string[] = [];

  for (const entry of entries) {
    const material = entry.consolidatedNote ?? entry.text;
    if (entry.relatedRawEntryId && byId.has(entry.relatedRawEntryId)) {
      const target = byId.get(entry.relatedRawEntryId)!;
      if (entry.consolidatedNote) {
        target.narrativeMaterial = entry.consolidatedNote;
      } else if (entry.text && !target.narrativeMaterial.includes(entry.text)) {
        target.narrativeMaterial = `${target.narrativeMaterial}\n${entry.text}`;
      }
      continue;
    }

    byId.set(entry.rawEntryId, {
      rawEntryId: entry.rawEntryId,
      entryKind: entry.entryKind,
      narrativeMaterial: material,
      capturedAt: entry.capturedAt,
    });
    orderedIds.push(entry.rawEntryId);
  }

  return {
    items: orderedIds.map((id) => byId.get(id)!),
    sourceEntryIds,
  };
}
