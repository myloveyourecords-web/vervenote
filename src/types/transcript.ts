export type TranscriptionEngine =
  | 'whisper-local'
  | 'gemini-live'
  | 'gemini-file'
  | 'browser-speech'
  | 'manual';

export interface TranscriptDoc {
  id: string;
  ownerId: string;
  title: string;
  content: string;
  summary: string;
  translatedContent: string;
  translatedLanguage: string;
  language: string;
  engine: TranscriptionEngine;
  folder: string;
  wordCount: number;
  durationSeconds: number;
  isPinned: boolean;
  clientUpdatedAt: number;
  pendingSync?: boolean;
  fromCache?: boolean;
  isLocalOnly?: boolean;
}

export interface OfflineAudioQueueItem {
  id: string;
  transcriptId: string;
  transcriptTitle: string;
  language: string;
  mimeType: string;
  audioBlob: Blob;
  durationSeconds: number;
  createdAt: number;
  status: 'queued' | 'transcribing' | 'error';
  errorMessage?: string;
}

export interface UserPreferences {
  uid: string;
  displayName: string;
  email: string;
  preferredLanguage: string;
  preferredEngine: 'gemini-live' | 'browser-speech';
}
