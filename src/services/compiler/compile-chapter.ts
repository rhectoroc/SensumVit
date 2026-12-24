import type { AuthorProfile, MemoryRepository, NarrativeDraftRecord } from '../../db/repository.js';
import {
  consolidateEntriesForCompilation,
  type ChapterCompilerProvider,
} from './types.js';

export interface CompileChapterParams {
  author: AuthorProfile;
  chapterQuery?: string;
}

export interface CompileChapterDeps {
  repository: MemoryRepository;
  compilerProvider: ChapterCompilerProvider;
}

export interface CompileChapterResult {
  found: boolean;
  chapterTitle?: string;
  draft?: NarrativeDraftRecord;
  message: string;
}

export async function compileChapter(
  params: CompileChapterParams,
  deps: CompileChapterDeps,
): Promise<CompileChapterResult> {
  const chapter = await deps.repository.findChapterByTitleOrSlug(
    params.author.id,
    params.chapterQuery,
  );

  if (!chapter) {
    return {
      found: false,
      message: params.chapterQuery
        ? `No encontré ningún capítulo parecido a "${params.chapterQuery}". Usa /capitulos para ver los que tienes.`
        : 'Aún no tienes capítulos creados. Envíame primero algún recuerdo en texto o nota de voz.',
    };
  }

  const rawEntries = await deps.repository.listChapterEntriesForCompilation(chapter.id);
  if (rawEntries.length === 0) {
    return {
      found: false,
      chapterTitle: chapter.title,
      message: `El capítulo "${chapter.title}" todavía no tiene recuerdos asignados.`,
    };
  }

  const { items, sourceEntryIds } = consolidateEntriesForCompilation(rawEntries);
  const compiled = await deps.compilerProvider.compile({
    chapterTitle: chapter.title,
    eraLabel: chapter.eraLabel,
    author: params.author,
    entries: items,
  });

  const draft = await deps.repository.insertNarrativeDraft({
    chapterId: chapter.id,
    title: compiled.title,
    content: compiled.content,
    sourceEntryIds,
  });

  return {
    found: true,
    chapterTitle: chapter.title,
    draft,
    message: `Borrador v${draft.version} de "${chapter.title}" compilado.`,
  };
}
