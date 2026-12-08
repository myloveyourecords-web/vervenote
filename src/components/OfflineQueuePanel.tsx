import React, { useEffect, useRef, useState } from 'react';
import { CloudUpload, Trash2, Play, WifiOff, RefreshCw, AlertCircle, Sparkles, Upload } from 'lucide-react';
import type { OfflineAudioQueueItem } from '../types/transcript';
import { getLanguageLabel } from '../lib/languages';

interface OfflineQueuePanelProps {
  items: OfflineAudioQueueItem[];
  isOnline: boolean;
  canTranscribeWhisperOffline: boolean;
  onAddFiles: (files: File[]) => Promise<void>;
  onTranscribeItemWithWhisper: (item: OfflineAudioQueueItem) => Promise<void>;
  onTranscribeItemWithCloud: (item: OfflineAudioQueueItem) => Promise<void>;
  onTranscribeAll: () => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
}

const AudioClipPlayer: React.FC<{ blob: Blob }> = ({ blob }) => {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(blob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [blob]);

  if (!url) return null;
  return <audio controls src={url} className="h-8 max-w-[220px]" preload="metadata" />;
};

export const OfflineQueuePanel: React.FC<OfflineQueuePanelProps> = ({
  items,
  isOnline,
  canTranscribeWhisperOffline,
  onAddFiles,
  onTranscribeItemWithWhisper,
  onTranscribeItemWithCloud,
  onTranscribeAll,
  onDeleteItem,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const queuedCount = items.filter((i) => i.status !== 'transcribing').length;
  const canTranscribeAny = isOnline || canTranscribeWhisperOffline;

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-neutral-800">
        <div>
          <h1 className="text-xl font-semibold font-display text-slate-900 dark:text-white">
            Offline Audio Queue
          </h1>
          <p className="text-sm text-slate-600 dark:text-neutral-300 mt-1">
            Voice recordings saved locally can be transcribed offline using your downloaded Whisper model or via Cloud when online.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              if (files.length > 0) {
                void onAddFiles(files);
                e.target.value = '';
              }
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-4 h-4" />
            Add Audio Files
          </button>

          <button
            type="button"
            disabled={!canTranscribeAny || queuedCount === 0}
            onClick={() => void onTranscribeAll()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <CloudUpload className="w-4 h-4" />
            Transcribe All ({queuedCount})
          </button>
        </div>
      </div>

      {!isOnline && (
        <div className="flex items-center gap-3 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-sm text-amber-900 dark:text-amber-200">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>
            {canTranscribeWhisperOffline
              ? 'You are offline. You can transcribe queued recordings right now using your cached Whisper model.'
              : 'You are currently offline. Download a Whisper model when online to enable offline transcription, or wait until connectivity returns.'}
          </span>
        </div>
      )}

      {items.length === 0 ? (
        <div className="bg-white dark:bg-black border border-slate-200 dark:border-neutral-800 rounded-xl p-10 text-center space-y-2">
          <Play className="w-8 h-8 text-slate-400 dark:text-neutral-400 mx-auto" />
          <h2 className="text-base font-semibold font-display text-slate-900 dark:text-white">
            No queued audio recordings
          </h2>
          <p className="text-sm text-slate-500 dark:text-neutral-300 max-w-md mx-auto">
            Record audio while disconnected or click Queue in the Studio to store recordings here.
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-black border border-slate-200 dark:border-neutral-800 rounded-xl divide-y divide-slate-200 dark:divide-neutral-800">
          {items.map((item) => {
            const sizeKb = Math.max(1, Math.round(item.audioBlob.size / 1024));
            return (
              <div
                key={item.id}
                className="p-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {item.transcriptTitle || 'Untitled Dictation'}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-neutral-300">
                    <span>{getLanguageLabel(item.language)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{item.durationSeconds}s</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{sizeKb} KB</span>
                    <span aria-hidden="true">·</span>
                    <span>{new Date(item.createdAt).toLocaleString()}</span>
                  </div>
                  {item.status === 'error' && item.errorMessage && (
                    <div className="flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400 pt-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{item.errorMessage}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2.5 flex-wrap">
                  <AudioClipPlayer blob={item.audioBlob} />

                  <button
                    type="button"
                    disabled={(!isOnline && !canTranscribeWhisperOffline) || item.status === 'transcribing'}
                    onClick={() => void onTranscribeItemWithWhisper(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Sparkles
                      className={`w-3.5 h-3.5 ${item.status === 'transcribing' ? 'animate-spin' : ''}`}
                    />
                    {item.status === 'transcribing' ? 'Transcribing...' : 'Whisper'}
                  </button>

                  {isOnline && (
                    <button
                      type="button"
                      disabled={item.status === 'transcribing'}
                      onClick={() => void onTranscribeItemWithCloud(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-neutral-900 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Cloud
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={item.status === 'transcribing'}
                    onClick={() => void onDeleteItem(item.id)}
                    className="p-2 text-slate-500 dark:text-neutral-400 hover:text-red-500 rounded-lg transition-colors disabled:opacity-40"
                    aria-label="Delete queued clip"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
