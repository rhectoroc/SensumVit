import type { ChannelType, MemoryRepository } from '../../db/repository.js';
import type { BiographerProvider } from '../biographer/types.js';
import { persistOriginalAudio } from '../transcription/audio-storage.js';
import type { TranscriptionProvider } from '../transcription/types.js';

export interface IngestMemoryInput {
  channel: ChannelType;
  channelMessageId: string;
  authorChannelId: string;
  authorDisplayName: string;
  capturedAt: Date;
  text?: string;
  audio?: {
    buffer: Buffer;
    mimeType: string;
    fileName?: string;
    durationSec?: number;
  };
}

export interface IngestMemoryResult {
  duplicate: boolean;
  rawEntryId: string;
  replyText: string;
}

export interface IngestionDeps {
  repository: MemoryRepository;
  transcriptionProvider: TranscriptionProvider;
  biographerProvider: BiographerProvider;
  audioStorageDir: string;
  persistAudio?: typeof persistOriginalAudio;
}

export function formatZeroFrictionReply(
  botReply: string,
  followUpQuestion: string | null,
): string {
  const base = botReply.trim();
  const question = followUpQuestion?.trim();
  if (!question) {
    return base;
  }
  return `${base}\n\n${question}`;
}

/**
 * Orquesta la captura de una memoria:
 * 1. Idempotencia por canal + messageId.
 * 2. Si es voz, guarda el audio original intacto y lo transcribe fielmente.
 * 3. Persiste `raw_entries` ANTES de invocar al biógrafo (Soberanía y Fidelidad).
 * 4. Clasifica, extrae entidades y sugiere capítulo con el biógrafo IA.
 * 5. Devuelve una respuesta breve, cálida y con máximo una pregunta opcional.
 */
export async function ingestMemory(
  input: IngestMemoryInput,
  deps: IngestionDeps,
): Promise<IngestMemoryResult> {
  const existing = await deps.repository.findRawEntryByChannelMessage(
    input.channel,
    input.channelMessageId,
  );
  if (existing) {
    return {
      duplicate: true,
      rawEntryId: existing.id,
      replyText: 'Ya tenía ese recuerdo guardado.',
    };
  }

  const author = await deps.repository.findOrCreateAuthorByTelegram(
    input.authorChannelId,
    input.authorDisplayName,
  );

  let inputType: 'voice' | 'text';
  let rawText: string | null = null;
  let transcriptText: string | null = null;
  let audioUri: string | null = null;
  let audioMimeType: string | null = null;
  let audioDurationSec: number | null = null;
  let transcriptionProviderName: string | null = null;

  if (input.audio) {
    inputType = 'voice';
    const saveAudio = deps.persistAudio ?? persistOriginalAudio;
    const stored = await saveAudio(
      deps.audioStorageDir,
      author.id,
      input.audio.buffer,
      input.audio.mimeType,
      input.audio.fileName,
    );
    audioUri = stored.audioUri;
    audioMimeType = input.audio.mimeType;
    audioDurationSec = input.audio.durationSec ?? null;

    const contextHints = Array.from(
      new Set([
        author.preferredName ?? author.displayName,
        ...author.knownContext.personas_conocidas,
        ...author.knownContext.lugares_frecuentes,
      ]),
    ).filter((v) => v.trim().length > 0);

    const transcription = await deps.transcriptionProvider.transcribe({
      audioBuffer: input.audio.buffer,
      mimeType: input.audio.mimeType,
      fileName: stored.fileName,
      languageHint: 'es',
      contextHints,
    });

    transcriptText = transcription.text;
    transcriptionProviderName = transcription.provider;
  } else if (input.text && input.text.trim().length > 0) {
    inputType = 'text';
    rawText = input.text.trim();
  } else {
    throw new Error('Incoming memory must contain either text or audio');
  }

  // Fuente de verdad persistida antes del análisis derivado
  const rawEntry = await deps.repository.insertRawEntry({
    authorId: author.id,
    channel: input.channel,
    channelMessageId: input.channelMessageId,
    inputType,
    rawText,
    transcriptText,
    audioUri,
    audioMimeType,
    audioDurationSec,
    transcriptionProvider: transcriptionProviderName,
    capturedAt: input.capturedAt,
  });

  const entryText = transcriptText ?? rawText ?? '';
  const [existingChapters, recentMemories] = await Promise.all([
    deps.repository.listChapterTitles(author.id),
    deps.repository.listRecentMemories(author.id, 4),
  ]);

  const relatedMemories = await deps.repository.searchRelatedMemories(
    author.id,
    entryText,
    [rawEntry.id, ...recentMemories.map((m) => m.rawEntryId)],
    4,
  );

  const biographerResult = await deps.biographerProvider.analyze({
    entryText,
    author,
    existingChapters,
    recentMemories,
    relatedMemories,
    inputType,
  });

  const { analysis } = biographerResult;
  const knownIds = new Set([
    ...recentMemories.map((m) => m.rawEntryId),
    ...relatedMemories.map((m) => m.rawEntryId),
  ]);
  const validRelatedId =
    analysis.related_entry_id && knownIds.has(analysis.related_entry_id)
      ? analysis.related_entry_id
      : null;
  const relationType = validRelatedId ? analysis.relation_type : 'nueva';

  const chapter = await deps.repository.findOrCreateChapter(
    author.id,
    analysis.suggested_chapter_title,
    analysis.entities.epoca_aproximada,
  );

  const replyText = formatZeroFrictionReply(
    analysis.bot_reply,
    analysis.follow_up_question,
  );

  await Promise.all([
    deps.repository.insertEntryAnalysis({
      rawEntryId: rawEntry.id,
      entryKind: analysis.entry_kind,
      entities: analysis.entities,
      suggestedChapterTitle: analysis.suggested_chapter_title,
      chapterId: chapter.id,
      relationType,
      relatedRawEntryId: validRelatedId,
      consolidatedNote: validRelatedId ? analysis.consolidated_note : null,
      followUpQuestion: analysis.follow_up_question,
      botReply: replyText,
      provider: biographerResult.provider,
      model: biographerResult.model,
    }),
    deps.repository.updateAuthorContext(author.id, {
      preferredName: analysis.author_profile_updates?.preferred_name ?? undefined,
      bioSummary: analysis.author_profile_updates?.bio_summary_update ?? undefined,
      personas: analysis.entities.personas,
      lugares: analysis.entities.lugares,
      notasBiograficas: analysis.author_profile_updates?.new_context_notes ?? [],
      corrections: analysis.author_profile_updates?.corrections ?? [],
    }),
  ]);

  return {
    duplicate: false,
    rawEntryId: rawEntry.id,
    replyText,
  };
}
