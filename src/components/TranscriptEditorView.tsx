import React, { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Check,
  Download,
  Languages,
  Sparkles,
  FileText,
  Folder,
  AlertCircle,
  X,
  Upload,
} from 'lucide-react';
import type { TranscriptDoc } from '../types/transcript';
import type { DictationMode, RecordedAudioClip } from '../hooks/useDictationEngine';
import {
  DEFAULT_FOLDERS,
  SUPPORTED_LANGUAGES,
  getLanguageLabel,
  isRtlLanguage,
} from '../lib/languages';
import { DictationBar, type UploadBatchStatus } from './DictationBar';

interface TranscriptEditorViewProps {
  doc: TranscriptDoc | null;
  isOnline: boolean;
  isRecording: boolean;
  selectedMode: DictationMode;
  onSelectMode: (mode: DictationMode) => void;
  isBrowserSpeechSupported: boolean;
  elapsedSeconds: number;
  waveform: number[];
  statusLabel: string;
  interimText: string;
  dictationError: string | null;
  onClearDictationError: () => void;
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
  onStartDictation: () => void;
  onStopDictation: () => void;
  onUploadFiles: (files: File[]) => void;
  onUpdateDoc: (id: string, patch: Partial<TranscriptDoc>) => Promise<void>;
  onCreateNew: () => void;
}

export const TranscriptEditorView: React.FC<TranscriptEditorViewProps> = ({
  doc,
  isOnline,
  isRecording,
  selectedMode,
  onSelectMode,
  isBrowserSpeechSupported,
  elapsedSeconds,
  waveform,
  statusLabel,
  interimText,
  dictationError,
  onClearDictationError,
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
  onStartDictation,
  onStopDictation,
  onUploadFiles,
  onUpdateDoc,
  onCreateNew,
}) => {
  const [titleDraft, setTitleDraft] = useState(doc?.title || '');
  const [contentDraft, setContentDraft] = useState(doc?.content || '');
  const [targetLang, setTargetLang] = useState('Spanish');
  const [refiningMode, setRefiningMode] = useState<'cleanup' | 'summarize' | 'translate' | null>(null);
  const [refineError, setRefineError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const saveTimerRef = useRef<number | null>(null);
  const lastSyncedDocIdRef = useRef<string | null>(null);
  const emptyFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!doc) {
      setTitleDraft('');
      setContentDraft('');
      lastSyncedDocIdRef.current = null;
      return;
    }
    if (lastSyncedDocIdRef.current !== doc.id) {
      lastSyncedDocIdRef.current = doc.id;
      setTitleDraft(doc.title);
      setContentDraft(doc.content);
      setRefineError(null);
    } else {
      setContentDraft((prev) => (prev !== doc.content ? doc.content : prev));
      setTitleDraft((prev) => (prev !== doc.title ? doc.title : prev));
    }
  }, [doc]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  if (!doc) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-16 text-center space-y-4">
        <FileText className="w-10 h-10 text-slate-400 dark:text-neutral-400 mx-auto" />
        <h1 className="text-2xl font-semibold font-display text-slate-900 dark:text-white text-balance">
          Record audio and transcribe with multilingual Whisper
        </h1>
        <p className="text-sm text-slate-600 dark:text-neutral-300 max-w-md mx-auto leading-relaxed">
          Select and download a Whisper model directly in your browser, record voice clips or upload multiple audio files to transcribe, work offline, and sync across devices.
        </p>

        <input
          ref={emptyFileInputRef}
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

        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={isUploadingAudio}
            onClick={onCreateNew}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            New Recording Session
          </button>

          <button
            type="button"
            disabled={isUploadingAudio}
            onClick={() => emptyFileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-neutral-900 disabled:opacity-50 transition-colors"
          >
            <Upload className="w-4 h-4" />
            {uploadBatchStatus
              ? `Transcribing ${Math.min(uploadBatchStatus.completed + 1, uploadBatchStatus.total)}/${uploadBatchStatus.total}...`
              : isUploadingAudio
                ? 'Transcribing...'
                : 'Upload Audio Files'}
          </button>
        </div>

        {uploadBatchStatus && (
          <div className="max-w-md mx-auto pt-3 space-y-1.5 text-left">
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-neutral-300 gap-3">
              <span className="truncate">
                Transcribing {Math.min(uploadBatchStatus.completed + 1, uploadBatchStatus.total)} of{' '}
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

        {dictationError && (
          <div className="max-w-md mx-auto flex items-center justify-between gap-3 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-200 text-left">
            <span>{dictationError}</span>
            <button
              type="button"
              onClick={onClearDictationError}
              className="p-1 hover:text-red-900 dark:hover:text-white"
              aria-label="Dismiss error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    );
  }

  const scheduleSave = (nextTitle: string, nextContent: string) => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    const docId = doc.id;
    saveTimerRef.current = window.setTimeout(() => {
      void onUpdateDoc(docId, {
        title: nextTitle.trim() || 'Untitled Dictation',
        content: nextContent,
      });
    }, 350);
  };

  const handleTitleChange = (val: string) => {
    setTitleDraft(val);
    scheduleSave(val, contentDraft);
  };

  const handleContentChange = (val: string) => {
    setContentDraft(val);
    scheduleSave(titleDraft, val);
  };

  const handleRefine = async (mode: 'cleanup' | 'summarize' | 'translate') => {
    if (!contentDraft.trim() || !isOnline) return;
    setRefineError(null);
    setRefiningMode(mode);

    try {
      const response = await fetch('/api/refine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: contentDraft,
          mode,
          targetLanguage: mode === 'translate' ? targetLang : undefined,
          sourceLanguage: doc.language,
        }),
      });
      const data = (await response.json()) as { result?: string; error?: string };
      if (!response.ok || !data.result) {
        throw new Error(data.error || 'Refinement request failed.');
      }

      if (mode === 'cleanup') {
        setContentDraft(data.result);
        await onUpdateDoc(doc.id, { content: data.result });
      } else if (mode === 'summarize') {
        await onUpdateDoc(doc.id, { summary: data.result });
      } else if (mode === 'translate') {
        const langObj = SUPPORTED_LANGUAGES.find((l) => l.name === targetLang);
        await onUpdateDoc(doc.id, {
          translatedContent: data.result,
          translatedLanguage: langObj?.code || targetLang,
        });
      }
    } catch (err) {
      setRefineError(err instanceof Error ? err.message : 'Unable to refine transcript.');
    } finally {
      setRefiningMode(null);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownload = (ext: 'txt' | 'md') => {
    const safeName = (titleDraft || 'transcript')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'transcript';

    let body = '';
    if (ext === 'md') {
      body = `# ${titleDraft || 'Untitled Dictation'}\n\n`;
      body += `Language: ${getLanguageLabel(doc.language)} | Words: ${doc.wordCount}\n\n`;
      body += `## Transcript\n\n${contentDraft}\n`;
      if (doc.summary) body += `\n## Summary\n\n${doc.summary}\n`;
      if (doc.translatedContent) {
        body += `\n## Translation (${getLanguageLabel(doc.translatedLanguage)})\n\n${doc.translatedContent}\n`;
      }
    } else {
      body = `${titleDraft || 'Untitled Dictation'}\n${'='.repeat(40)}\n\n${contentDraft}`;
      if (doc.summary) body += `\n\nSUMMARY:\n${doc.summary}`;
      if (doc.translatedContent) {
        body += `\n\nTRANSLATION (${getLanguageLabel(doc.translatedLanguage)}):\n${doc.translatedContent}`;
      }
    }

    const blob = new Blob([body], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const rtl = isRtlLanguage(doc.language);
  const translateLanguages = SUPPORTED_LANGUAGES.filter((l) => l.code !== 'auto');

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-5">
      {/* Document Header & Metadata */}
      <div className="space-y-2">
        <input
          type="text"
          value={titleDraft}
          onChange={(e) => handleTitleChange(e.target.value)}
          placeholder="Untitled Dictation"
          maxLength={200}
          className="w-full text-2xl sm:text-3xl font-semibold font-display tracking-tight bg-transparent text-slate-900 dark:text-white focus:outline-none placeholder:text-slate-400 dark:placeholder:text-neutral-500"
        />

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-neutral-300">
          <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-white">
            <Folder className="w-3.5 h-3.5" />
            <span className="sr-only">Folder</span>
            <select
              value={doc.folder}
              onChange={(e) => void onUpdateDoc(doc.id, { folder: e.target.value })}
              className="bg-transparent font-medium focus:outline-none cursor-pointer"
            >
              {DEFAULT_FOLDERS.map((f) => (
                <option
                  key={f}
                  value={f}
                  className="bg-white dark:bg-black text-slate-900 dark:text-white"
                >
                  {f}
                </option>
              ))}
            </select>
          </label>
          <span aria-hidden="true">·</span>
          <span>{getLanguageLabel(doc.language)}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{doc.wordCount} words</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{doc.durationSeconds}s audio</span>
          <span aria-hidden="true">·</span>
          <span>
            {doc.isLocalOnly
              ? 'Saved locally'
              : doc.pendingSync
                ? 'Queued for cloud sync'
                : 'Synced to cloud'}
          </span>
        </div>
      </div>

      {/* Dictation & Whisper Model Deck */}
      <DictationBar
        isRecording={isRecording}
        selectedMode={selectedMode}
        onSelectMode={onSelectMode}
        language={doc.language}
        onSelectLanguage={(lang) => void onUpdateDoc(doc.id, { language: lang })}
        isOnline={isOnline}
        isBrowserSpeechSupported={isBrowserSpeechSupported}
        elapsedSeconds={elapsedSeconds}
        waveform={waveform}
        statusLabel={statusLabel}
        interimText={interimText}
        isUploadingAudio={isUploadingAudio}
        uploadBatchStatus={uploadBatchStatus}
        recordedClip={recordedClip}
        isTranscribingClip={isTranscribingClip}
        selectedWhisperModelId={selectedWhisperModelId}
        onSelectWhisperModelId={onSelectWhisperModelId}
        downloadedModels={downloadedModels}
        loadedModelId={loadedModelId}
        downloadingModelId={downloadingModelId}
        downloadProgress={downloadProgress}
        downloadFile={downloadFile}
        activeDevice={activeDevice}
        onDownloadWhisperModel={onDownloadWhisperModel}
        onTranscribeClipWithWhisper={onTranscribeClipWithWhisper}
        onTranscribeClipWithCloud={onTranscribeClipWithCloud}
        onQueueClip={onQueueClip}
        onDiscardClip={onDiscardClip}
        onStart={onStartDictation}
        onStop={onStopDictation}
        onUploadFiles={onUploadFiles}
      />

      {/* Errors */}
      {(dictationError || refineError) && (
        <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{dictationError || refineError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              onClearDictationError();
              setRefineError(null);
            }}
            className="p-1 hover:text-red-900 dark:hover:text-white"
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Transcript Canvas */}
      <div className="bg-white dark:bg-black border border-slate-200 dark:border-neutral-800 rounded-xl overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-black">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!isOnline || !contentDraft.trim() || refiningMode !== null}
              onClick={() => void handleRefine('cleanup')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-neutral-800 bg-white dark:bg-black text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-neutral-900 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              {refiningMode === 'cleanup' ? 'Cleaning...' : 'Clean Up Punctuation'}
            </button>

            <button
              type="button"
              disabled={!isOnline || !contentDraft.trim() || refiningMode !== null}
              onClick={() => void handleRefine('summarize')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-neutral-800 bg-white dark:bg-black text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-neutral-900 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5" />
              {refiningMode === 'summarize' ? 'Summarizing...' : 'Summarize'}
            </button>

            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-neutral-800 bg-white dark:bg-black overflow-hidden">
              <select
                value={targetLang}
                onChange={(e) => setTargetLang(e.target.value)}
                aria-label="Target translation language"
                className="px-2.5 py-1.5 text-xs bg-transparent text-slate-700 dark:text-white focus:outline-none"
              >
                {translateLanguages.map((l) => (
                  <option
                    key={l.code}
                    value={l.name}
                    className="bg-white dark:bg-black text-slate-900 dark:text-white"
                  >
                    {l.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!isOnline || !contentDraft.trim() || refiningMode !== null}
                onClick={() => void handleRefine('translate')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border-l border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-neutral-900 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
              >
                <Languages className="w-3.5 h-3.5" />
                {refiningMode === 'translate' ? 'Translating...' : 'Translate'}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!contentDraft.trim()}
              onClick={() => void handleCopy('main', contentDraft)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg text-slate-600 dark:text-white hover:bg-slate-100 dark:hover:bg-neutral-900 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              {copiedKey === 'main' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!contentDraft.trim()}
              onClick={() => handleDownload('md')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg text-slate-600 dark:text-white hover:bg-slate-100 dark:hover:bg-neutral-900 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export .md
            </button>

            <button
              type="button"
              disabled={!contentDraft.trim()}
              onClick={() => handleDownload('txt')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg text-slate-600 dark:text-white hover:bg-slate-100 dark:hover:bg-neutral-900 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              .txt
            </button>
          </div>
        </div>

        <textarea
          dir={rtl ? 'rtl' : 'ltr'}
          value={contentDraft}
          onChange={(e) => handleContentChange(e.target.value)}
          placeholder="Select a multilingual Whisper model above, click Record Audio to capture speech, and then transcribe. Changes persist offline automatically and sync to the cloud when connected."
          className="w-full min-h-[340px] p-5 text-[15px] leading-[1.7] bg-transparent text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none resize-y"
        />
      </div>

      {/* Summary & Translation Panels */}
      {(doc.summary || doc.translatedContent) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {doc.summary && (
            <section className="bg-white dark:bg-black border border-slate-200 dark:border-neutral-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold font-display text-slate-900 dark:text-white">
                  Summary & Takeaways
                </h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopy('summary', doc.summary)}
                    className="text-xs text-slate-500 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white"
                  >
                    {copiedKey === 'summary' ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void onUpdateDoc(doc.id, { summary: '' })}
                    className="text-xs text-slate-400 dark:text-neutral-400 hover:text-red-500"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div className="text-sm text-slate-700 dark:text-white whitespace-pre-wrap leading-relaxed">
                {doc.summary}
              </div>
            </section>
          )}

          {doc.translatedContent && (
            <section className="bg-white dark:bg-black border border-slate-200 dark:border-neutral-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold font-display text-slate-900 dark:text-white">
                  Translation · {getLanguageLabel(doc.translatedLanguage)}
                </h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopy('translation', doc.translatedContent)}
                    className="text-xs text-slate-500 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white"
                  >
                    {copiedKey === 'translation' ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void onUpdateDoc(doc.id, {
                        translatedContent: '',
                        translatedLanguage: '',
                      })
                    }
                    className="text-xs text-slate-400 dark:text-neutral-400 hover:text-red-500"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div
                dir={isRtlLanguage(doc.translatedLanguage) ? 'rtl' : 'ltr'}
                className="text-sm text-slate-700 dark:text-white whitespace-pre-wrap leading-relaxed"
              >
                {doc.translatedContent}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
