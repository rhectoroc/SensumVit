import { mkdir, writeFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { randomUUID } from 'node:crypto';

export interface StoredAudio {
  audioUri: string;
  fileName: string;
}

export interface StoreAudioInput {
  authorId: string;
  audioBuffer: Buffer;
  mimeType: string;
  originalFileName?: string;
}

/**
 * Abstracción para almacenar audios originales de forma inmutable.
 * Permite intercambiar almacenamiento local por Cloudflare R2 / AWS S3.
 */
export interface AudioStorageProvider {
  readonly name: string;
  store(input: StoreAudioInput): Promise<StoredAudio>;
}

const MIME_TO_EXT: Record<string, string> = {
  'audio/ogg': '.ogg',
  'audio/opus': '.opus',
  'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a',
  'audio/wav': '.wav',
  'audio/webm': '.webm',
};

export class LocalAudioStorageProvider implements AudioStorageProvider {
  readonly name = 'local';

  constructor(private readonly storageDir: string) {}

  async store(input: StoreAudioInput): Promise<StoredAudio> {
    return persistOriginalAudio(
      this.storageDir,
      input.authorId,
      input.audioBuffer,
      input.mimeType,
      input.originalFileName,
    );
  }
}

/**
 * Guarda el archivo de audio original en disco de forma inmutable (nombre con UUID).
 * Regla de Oro #1: El archivo de audio original nunca se modifica ni sobrescribe.
 */
export async function persistOriginalAudio(
  storageDir: string,
  authorId: string,
  audioBuffer: Buffer,
  mimeType: string,
  originalFileName?: string,
): Promise<StoredAudio> {
  const authorDir = join(storageDir, authorId);
  await mkdir(authorDir, { recursive: true });

  const extFromName = originalFileName ? extname(originalFileName) : '';
  const ext = extFromName || MIME_TO_EXT[mimeType] || '.ogg';
  const fileName = `${Date.now()}-${randomUUID()}${ext}`;
  const fullPath = join(authorDir, fileName);

  await writeFile(fullPath, audioBuffer, { flag: 'wx' });

  return {
    audioUri: fullPath,
    fileName,
  };
}
