import { mkdir, writeFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { randomUUID } from 'node:crypto';

export interface StoredAudio {
  audioUri: string;
  fileName: string;
}

const MIME_TO_EXT: Record<string, string> = {
  'audio/ogg': '.ogg',
  'audio/opus': '.opus',
  'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a',
  'audio/wav': '.wav',
  'audio/webm': '.webm',
};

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
