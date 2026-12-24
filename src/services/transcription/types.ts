export interface TranscriptionInput {
  audioBuffer: Buffer;
  mimeType: string;
  fileName?: string;
  languageHint?: string;
  contextHints?: string[];
}

export interface TranscriptionResult {
  text: string;
  provider: string;
  model: string;
}

export interface TranscriptionProvider {
  readonly name: string;
  transcribe(input: TranscriptionInput): Promise<TranscriptionResult>;
}
