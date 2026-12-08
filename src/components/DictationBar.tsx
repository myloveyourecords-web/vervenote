import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  Square,
  Upload,
  Globe,
  Radio,
  FileAudio,
  Trash2,
  Sparkles,
  CloudUpload,
  Download,
  CheckCircle2,
  Cpu,
} from 'lucide-react';
import type { DictationMode, RecordedAudioClip } from '../hooks/useDictationEngine';
import { SUPPORTED_LANGUAGES } from '../lib/languages';
import { WHISPER_MODELS } from '../lib/whisperModels';

export interface UploadBatchStatus {
  total: number;
  completed: number;
  currentFileName: string;
}

interface DictationBarProps {
  isRecording: boolean;
  selectedMode: DictationMode;
  onSelectMode: (mode: DictationMode) => void;
  language: string;
  onSelectLanguage: (lang: string) => void;
  isOnline: boolean;
  isBrowserSpeechSupported: boolean;
  elapsedSeconds: number;
  waveform: number[];
  statusLabel: string;
  interimText: string;
  isUploadingAudio: boolean;
  uploadBatchStatus: UploadBatchStatus | null;
  recordedClip: RecordedAudioClip | null;
  isTranscribingClip: boolean;
  selectedWhisperModelId: string;
  onSelectWhisperModelId: (modelId: string) => void;
  downloadedModels: string[];
  loadedModelId: string | null;
  downloadingModelId: string | null;
  downloadProgress: number;
  downloadFile: string;
  activeDevice: 'webgpu' | 'wasm' | null;
  onDownloadWhisperModel: () => void;
  onTranscribeClipWithWhisper: () => void;
  onTranscribeClipWithCloud: () => void;
  onQueueClip: () => void;
  onDiscardClip: () => void;
  onStart: () => void;
  onStop: () => void;
  onUploadFiles: (files: File[]) => void;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const DictationBar: React.FC<DictationBarProps> = ({
  isRecording,
  selectedMode,
  onSelectMode,
  language,
  onSelectLanguage,
  isOnline,
  isBrowserSpeechSupported,
  elapsedSeconds,
  waveform,
  statusLabel,
  interimText,
  isUploadingAudio,
  uploadBatchStatus,
  recordedClip,
  isTranscribingClip,
  selectedWhisperModelId,
  onSelectWhisperModelId,
  downloadedModels,
  loadedModelId,
  downloadingModelId,
  downloadProgress,
  downloadFile,
  activeDevice,
  onDownloadWhisperModel,
  onTranscribeClipWithWhisper,
  onTranscribeClipWithCloud,
  onQueueClip,
  onDiscardClip,
  onStart,
  onStop,
  onUploadFiles,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  useEffect(() => {
    if (!recordedClip) {
      setClipUrl(null);
      return;
    }
    const url = URL.createObjectURL(recordedClip.blob);
    setClipUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [recordedClip]);

  const clipSizeKb = recordedClip ? Math.max(1, Math.round(recordedClip.blob.size / 1024)) : 0;
  const isModelDownloaded = downloadedModels.includes(selectedWhisperModelId);
  const isModelLoaded = loadedModelId === selectedWhisperModelId;
  const isDownloadingSelected = downloadingModelId === selectedWhisperModelId;
  const isDownloadingAny = Boolean(downloadingModelId);
  const selectedModelMeta = WHISPER_MODELS.find((m) => m.id === selectedWhisperModelId);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (isRecording || isUploadingAudio || isTranscribingClip) return;
    const dropped = Array.from(e.dataTransfer.files || []);
    if (dropped.length > 0) {
      onUploadFiles(dropped);
    }
  };

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          if (!isRecording && !isUploadingAudio && !isTranscribingClip) {
            setIsDragOver(true);
          }
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsDragOver(false);
        }
      }}
      onDrop={handleDrop}
      className={`bg-white dark:bg-black border rounded-xl p-4 space-y-3.5 transition-colors ${
        isDragOver
          ? 'border-blue-500 dark:border-white ring-1 ring-blue-500 dark:ring-white'
          : 'border-slate-200 dark:border-neutral-800'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Engine Selector Segmented Control */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-neutral-900 rounded-lg border border-transparent dark:border-neutral-800">
          <button
            type="button"
            disabled={isRecording}
            onClick={() => onSelectMode('record-clip')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              selectedMode === 'record-clip' || !isOnline
                ? 'bg-white dark:bg-black text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white disabled:opacity-40'
            }`}
          >
            <FileAudio className="w-3.5 h-3.5" />
            Whisper Audio
          </button>

          <button
            type="button"
            disabled={isRecording || !isOnline}
            onClick={() => onSelectMode('gemini-live')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              selectedMode === 'gemini-live' && isOnline
                ? 'bg-white dark:bg-black text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white disabled:opacity-40'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            Live Stream
          </button>

          {isBrowserSpeechSupported && (
            <button
              type="button"
              disabled={isRecording || !isOnline}
              onClick={() => onSelectMode('browser-speech')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                selectedMode === 'browser-speech' && isOnline
                  ? 'bg-white dark:bg-black text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white disabled:opacity-40'
              }`}
            >
              Browser Speech
            </button>
          )}
        </div>

        {/* Language & Upload Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-white bg-slate-50 dark:bg-black border border-slate-200 dark:border-neutral-800 rounded-lg px-2.5 py-1.5">
            <Globe className="w-3.5 h-3.5 text-slate-500 dark:text-neutral-400 shrink-0" />
            <span className="sr-only">Dictation Language</span>
            <select
              value={language}
              disabled={isRecording}
              onChange={(e) => onSelectLanguage(e.target.value)}
              className="bg-transparent text-xs font-medium text-slate-900 dark:text-white focus:outline-none disabled:opacity-60"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option
                  key={lang.code}
                  value={lang.code}
                  className="bg-white dark:bg-black text-slate-900 dark:text-white"
                >
                  {lang.name} ({lang.nativeName})
                </option>
              ))}
            </select>
          </label>

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              if (files.length > 0) {
                onUploadFiles(files);
                e.target.value = '';
              }
            }}
          />
          <button
            type="button"
            disabled={isRecording || isUploadingAudio || isTranscribingClip}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-neutral-900 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            {uploadBatchStatus
              ? `Transcribing ${Math.min(uploadBatchStatus.completed + 1, uploadBatchStatus.total)}/${uploadBatchStatus.total}...`
              : isUploadingAudio
                ? 'Transcribing...'
                : 'Upload Audio Files'}
          </button>
        </div>
      </div>

      {/* Whisper Model Selector & Download Bar */}
      {(selectedMode === 'record-clip' || !isOnline) && (
        <div className="pt-2.5 border-t border-slate-200 dark:border-neutral-800 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-wrap min-w-0 flex-1">
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-white bg-slate-50 dark:bg-black border border-slate-200 dark:border-neutral-800 rounded-lg px-2.5 py-1.5 min-w-0 max-w-full">
                <Cpu className="w-3.5 h-3.5 text-slate-500 dark:text-neutral-300 shrink-0" />
                <span className="text-slate-500 dark:text-neutral-400 whitespace-nowrap shrink-0">
                  Whisper Model:
                </span>
                <select
                  value={selectedWhisperModelId}
                  disabled={isDownloadingAny || isTranscribingClip}
                  onChange={(e) => onSelectWhisperModelId(e.target.value)}
                  aria-label="Select multilingual Whisper model"
                  className="bg-transparent text-xs font-medium text-slate-900 dark:text-white focus:outline-none disabled:opacity-60 truncate"
                >
                  {WHISPER_MODELS.map((m) => (
                    <option
                      key={m.id}
                      value={m.id}
                      className="bg-white dark:bg-black text-slate-900 dark:text-white"
                    >
                      {m.name} ({m.sizeLabel})
                      {downloadedModels.includes(m.id) ? ' — Cached' : ''}
                    </option>
                  ))}
                </select>
              </label>

              {selectedModelMeta && (
                <span className="text-[11px] text-slate-500 dark:text-neutral-400 hidden md:inline">
                  {selectedModelMeta.summary}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isModelLoaded ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-medium whitespace-nowrap">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Ready ({activeDevice === 'webgpu' ? 'WebGPU' : 'WASM'})
                </span>
              ) : (
                <button
                  type="button"
                  disabled={isDownloadingAny || (!isOnline && !isModelDownloaded)}
                  onClick={onDownloadWhisperModel}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-neutral-700 bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isDownloadingSelected
                    ? `Downloading ${downloadProgress}%`
                    : isModelDownloaded
                      ? 'Load Cached Model'
                      : 'Download Model'}
                </button>
              )}
            </div>
          </div>

          {isDownloadingSelected && (
            <div className="space-y-1">
              <div className="h-1.5 w-full bg-slate-200 dark:bg-neutral-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-600 dark:bg-white transition-all duration-150"
                  style={{ width: `${Math.max(4, downloadProgress)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-neutral-400">
                <span className="truncate">{downloadFile || 'Fetching ONNX weights...'}</span>
                <span className="font-mono tabular-nums">{downloadProgress}%</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Waveform + Primary Action Row */}
      <div className="flex items-center justify-between gap-4 pt-1">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <button
            type="button"
            disabled={isTranscribingClip}
            onClick={isRecording ? onStop : onStart}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
              isRecording
                ? 'bg-red-600 text-white hover:bg-red-700'
                : 'bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            {isRecording ? (
              <>
                <Square className="w-4 h-4 fill-current" />
                Stop Recording
              </>
            ) : (
              <>
                <Mic className="w-4 h-4" />
                {selectedMode === 'record-clip' || !isOnline
                  ? 'Record Audio'
                  : 'Start Dictation'}
              </>
            )}
          </button>

          {/* Acoustic Spectrum Bars */}
          <div
            className="flex items-center gap-1 h-9 flex-1 max-w-xs px-2"
            aria-label="Audio input level"
          >
            {waveform.map((level, idx) => (
              <span
                key={idx}
                className={`w-1 rounded-full transition-transform duration-75 ${
                  isRecording
                    ? 'bg-red-500 dark:bg-red-400'
                    : 'bg-slate-200 dark:bg-neutral-800'
                }`}
                style={{
                  height: `${Math.max(4, Math.round(level * 32))}px`,
                }}
              />
            ))}
          </div>
        </div>

        {/* Status & Tabular Timer */}
        <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-neutral-300 shrink-0">
          <span className="hidden sm:inline">{statusLabel}</span>
          <span className="hidden sm:inline" aria-hidden="true">
            ·
          </span>
          <span className="font-mono tabular-nums text-sm font-medium text-slate-900 dark:text-white">
            {formatDuration(elapsedSeconds)}
          </span>
        </div>
      </div>

      {/* Recorded Audio Review Bar (Record-First Workflow) */}
      {recordedClip && clipUrl && !isRecording && (
        <div className="pt-3 border-t border-slate-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap min-w-0">
            <audio controls src={clipUrl} className="h-9 max-w-[260px]" preload="metadata" />
            <div className="text-xs text-slate-600 dark:text-neutral-300 flex items-center gap-2">
              <span className="font-mono tabular-nums">{formatDuration(recordedClip.durationSeconds)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{clipSizeKb} KB</span>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={isTranscribingClip || (!isOnline && !isModelDownloaded)}
              onClick={onTranscribeClipWithWhisper}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isTranscribingClip
                ? isDownloadingSelected
                  ? `Downloading (${downloadProgress}%)...`
                  : 'Transcribing with Whisper...'
                : 'Transcribe with Whisper'}
            </button>

            {isOnline && (
              <button
                type="button"
                disabled={isTranscribingClip}
                onClick={onTranscribeClipWithCloud}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-neutral-900 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                Cloud Transcribe (Gemini Flash)
              </button>
            )}

            <button
              type="button"
              disabled={isTranscribingClip}
              onClick={onQueueClip}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-neutral-900 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              Queue
            </button>

            <button
              type="button"
              disabled={isTranscribingClip}
              onClick={onDiscardClip}
              className="p-2 text-slate-500 dark:text-neutral-400 hover:text-red-500 rounded-lg transition-colors disabled:opacity-40"
              aria-label="Discard recorded audio"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Drag & Drop Hint / Batch Upload Progress */}
      {isDragOver && (
        <div className="pt-2 border-t border-slate-200 dark:border-neutral-800 text-xs font-medium text-blue-600 dark:text-white">
          Drop one or more audio files to transcribe or queue for offline processing.
        </div>
      )}

      {uploadBatchStatus && (
        <div className="pt-2.5 border-t border-slate-200 dark:border-neutral-800 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-neutral-300 gap-3">
            <span className="truncate">
              Transcribing file {Math.min(uploadBatchStatus.completed + 1, uploadBatchStatus.total)} of{' '}
              {uploadBatchStatus.total}: {uploadBatchStatus.currentFileName}
            </span>
            <span className="font-mono tabular-nums shrink-0">
              {Math.round((uploadBatchStatus.completed / uploadBatchStatus.total) * 100)}%
            </span>
          </div>
          <div className="h-1.5 w-full bg-slate-200 dark:bg-neutral-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-600 dark:bg-white transition-all duration-200"
              style={{
                width: `${Math.max(
                  6,
                  Math.round((uploadBatchStatus.completed / uploadBatchStatus.total) * 100)
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Live Interim Transcript Preview */}
      {interimText && (
        <div className="pt-2 border-t border-slate-100 dark:border-neutral-800 text-sm text-slate-500 dark:text-neutral-300 italic">
          {interimText}
        </div>
      )}
    </div>
  );
};
