import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Menu, LogIn, LogOut, WifiOff } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SidebarLibrary } from './components/SidebarLibrary';
import { TranscriptEditorView } from './components/TranscriptEditorView';
import type { UploadBatchStatus } from './components/DictationBar';
import { OfflineQueuePanel } from './components/OfflineQueuePanel';
import { LanguageDirectoryView } from './components/LanguageDirectoryView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useTranscriptSync } from './hooks/useTranscriptSync';
import {
  useDictationEngine,
  type DictationMode,
  type RecordedAudioClip,
} from './hooks/useDictationEngine';
import { useWhisperModel } from './hooks/useWhisperModel';
import { signInWithGoogle, signOutUser } from './lib/firebase';
import {
  deleteAudioQueueItem,
  enqueueAudioClip,
  getAudioQueue,
  updateAudioQueueItem,
} from './lib/offlineStore';
import type { OfflineAudioQueueItem } from './types/transcript';

type WorkspaceTab = 'studio' | 'queue' | 'languages';

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

const AUDIO_EXTENSION_MIME_MAP: Record<string, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  webm: 'audio/webm',
  flac: 'audio/flac',
  aac: 'audio/aac',
  aiff: 'audio/aiff',
  aif: 'audio/aiff',
};

function isSupportedAudioFile(file: File): boolean {
  if (file.type && file.type.startsWith('audio/')) return true;
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return ext in AUDIO_EXTENSION_MIME_MAP;
}

function inferAudioMimeType(file: File): string {
  if (file.type && file.type.startsWith('audio/')) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return AUDIO_EXTENSION_MIME_MAP[ext] || 'audio/mpeg';
}

function stripFileExtension(filename: string): string {
  return filename.replace(/\.[^.]+$/, '').trim() || 'Audio Note';
}

function VerveNoteWorkspace() {
  const isOnline = useOnlineStatus();
  const {
    user,
    transcripts,
    loading,
    hasPendingCloudWrites,
    createTranscript,
    updateTranscript,
    removeTranscript,
  } = useTranscriptSync();

  const whisper = useWhisperModel();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(() => {
    if (typeof window === 'undefined') return 'studio';
    const tabParam = new URLSearchParams(window.location.search).get('tab');
    if (tabParam === 'queue' || tabParam === 'languages') return tabParam;
    return 'studio';
  });
  const [activeId, setActiveId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [folderFilter, setFolderFilter] = useState('All');
  const [selectedMode, setSelectedMode] = useState<DictationMode>('record-clip');
  const [audioQueue, setAudioQueue] = useState<OfflineAudioQueueItem[]>([]);
  const [recordedClip, setRecordedClip] = useState<RecordedAudioClip | null>(null);
  const [isCloudTranscribingClip, setIsCloudTranscribingClip] = useState(false);
  const [clipError, setClipError] = useState<string | null>(null);
  const [isUploadingAudio, setIsUploadingAudio] = useState(false);
  const [uploadBatchStatus, setUploadBatchStatus] = useState<UploadBatchStatus | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const [darkMode, setDarkMode] = useState(() => {
    if (typeof window === 'undefined') return true;
    return localStorage.getItem('vervenote-theme') !== 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('vervenote-theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('vervenote-theme', 'light');
    }
  }, [darkMode]);

  useEffect(() => {
    getAudioQueue()
      .then(setAudioQueue)
      .catch((err) => console.error('Failed loading offline audio queue:', err));
  }, []);

  useEffect(() => {
    if (loading) return;
    if (transcripts.length === 0) {
      setActiveId(null);
      return;
    }
    if (!activeId || !transcripts.some((t) => t.id === activeId)) {
      setActiveId(transcripts[0].id);
    }
  }, [loading, transcripts, activeId]);

  const activeDoc = useMemo(
    () => transcripts.find((t) => t.id === activeId) || null,
    [transcripts, activeId]
  );

  const filteredTranscripts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transcripts.filter((doc) => {
      if (folderFilter !== 'All' && doc.folder !== folderFilter) return false;
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.content.toLowerCase().includes(q) ||
        doc.language.toLowerCase().includes(q)
      );
    });
  }, [transcripts, searchQuery, folderFilter]);

  const appendTextToActive = useCallback(
    async (chunk: string) => {
      const cleaned = chunk.trim();
      if (!cleaned) return;
      if (!activeDoc) {
        const created = await createTranscript({
          title: cleaned.slice(0, 48),
          content: cleaned,
          engine: selectedMode === 'browser-speech' ? 'browser-speech' : 'gemini-live',
        });
        setActiveId(created.id);
        return;
      }
      const sep = activeDoc.content && !/\s$/.test(activeDoc.content) ? ' ' : '';
      const nextContent = `${activeDoc.content}${sep}${cleaned}`;
      await updateTranscript(activeDoc.id, {
        content: nextContent,
        engine: selectedMode === 'browser-speech' ? 'browser-speech' : 'gemini-live',
      });
    },
    [activeDoc, createTranscript, updateTranscript, selectedMode]
  );

  const queueAudioClip = useCallback(
    async (clip: RecordedAudioClip) => {
      let targetDoc = activeDoc;
      if (!targetDoc) {
        targetDoc = await createTranscript({
          title: `Audio Note ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
          content: '',
          engine: 'whisper-local',
          durationSeconds: clip.durationSeconds,
        });
        setActiveId(targetDoc.id);
      } else {
        await updateTranscript(targetDoc.id, {
          durationSeconds: targetDoc.durationSeconds + clip.durationSeconds,
        });
      }

      const item: OfflineAudioQueueItem = {
        id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        transcriptId: targetDoc.id,
        transcriptTitle: targetDoc.title,
        language: targetDoc.language,
        mimeType: clip.mimeType,
        audioBlob: clip.blob,
        durationSeconds: clip.durationSeconds,
        createdAt: Date.now(),
        status: 'queued',
      };

      await enqueueAudioClip(item);
      setAudioQueue((prev) => [item, ...prev]);
      setRecordedClip(null);
    },
    [activeDoc, createTranscript, updateTranscript]
  );

  const handleAudioRecorded = useCallback(
    async (clip: RecordedAudioClip, wasOffline: boolean) => {
      setClipError(null);
      if (wasOffline && !whisper.downloadedModels.includes(whisper.selectedModelId)) {
        await queueAudioClip(clip);
        return;
      }
      // Hold clip in Studio for playback review before transcribing (works offline if Whisper model is cached!)
      setRecordedClip(clip);
    },
    [queueAudioClip, whisper.downloadedModels, whisper.selectedModelId]
  );

  const dictation = useDictationEngine({
    language: activeDoc?.language || 'auto',
    isOnline,
    onFinalText: (text) => {
      void appendTextToActive(text);
    },
    onAudioRecorded: (clip, wasOffline) => {
      void handleAudioRecorded(clip, wasOffline);
    },
  });

  const handleStartDictation = async () => {
    setClipError(null);
    setRecordedClip(null);
    if (!activeDoc) {
      const created = await createTranscript({
        title: 'Untitled Dictation',
        language: 'auto',
        engine:
          selectedMode === 'record-clip'
            ? 'whisper-local'
            : selectedMode === 'browser-speech'
              ? 'browser-speech'
              : 'gemini-live',
      });
      setActiveId(created.id);
    }
    await dictation.startRecording(selectedMode);
  };

  const handleStopDictation = () => {
    const duration = dictation.elapsedSeconds;
    dictation.stopRecording();
    if (activeDoc && duration > 0 && isOnline && selectedMode !== 'record-clip') {
      void updateTranscript(activeDoc.id, {
        durationSeconds: activeDoc.durationSeconds + duration,
      });
    }
  };

  const handleTranscribeClipWithWhisper = async () => {
    if (!recordedClip) return;
    setClipError(null);
    try {
      const target =
        activeDoc ||
        (await createTranscript({
          title: `Audio Note ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
          engine: 'whisper-local',
        }));
      setActiveId(target.id);

      const text = await whisper.transcribeBlob(recordedClip.blob, target.language);
      if (!text.trim()) {
        throw new Error('No speech detected in the recorded audio.');
      }

      const sep = target.content && !/\s$/.test(target.content) ? '\n\n' : '';
      await updateTranscript(target.id, {
        content: `${target.content}${sep}${text.trim()}`,
        durationSeconds: target.durationSeconds + recordedClip.durationSeconds,
        engine: 'whisper-local',
      });
      setRecordedClip(null);
    } catch (err) {
      setClipError(err instanceof Error ? err.message : 'Whisper transcription failed.');
    }
  };

  const handleTranscribeClipWithCloud = async () => {
    if (!recordedClip || !isOnline) return;
    setClipError(null);
    setIsCloudTranscribingClip(true);
    try {
      const target =
        activeDoc ||
        (await createTranscript({
          title: `Audio Note ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
          engine: 'gemini-file',
        }));
      setActiveId(target.id);

      const audioBase64 = await blobToBase64(recordedClip.blob);
      const res = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64,
          mimeType: recordedClip.mimeType,
          language: target.language,
        }),
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || !data.text) {
        throw new Error(data.error || 'Cloud audio transcription failed.');
      }

      const sep = target.content && !/\s$/.test(target.content) ? '\n\n' : '';
      await updateTranscript(target.id, {
        content: `${target.content}${sep}${data.text}`,
        durationSeconds: target.durationSeconds + recordedClip.durationSeconds,
        engine: 'gemini-file',
      });
      setRecordedClip(null);
    } catch (err) {
      setClipError(err instanceof Error ? err.message : 'Unable to transcribe audio clip.');
    } finally {
      setIsCloudTranscribingClip(false);
    }
  };

  const handleAddFilesToQueue = async (files: File[]) => {
    const validFiles = files.filter(isSupportedAudioFile);
    if (validFiles.length === 0) {
      setClipError('Please select valid audio files (MP3, WAV, M4A, WebM, OGG, FLAC).');
      return;
    }

    const baseLang = activeDoc?.language || 'auto';
    const createdItems: OfflineAudioQueueItem[] = [];

    for (let idx = 0; idx < validFiles.length; idx++) {
      const file = validFiles[idx];
      const item: OfflineAudioQueueItem = {
        id: `file_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        transcriptId: validFiles.length === 1 && activeDoc ? activeDoc.id : '',
        transcriptTitle: stripFileExtension(file.name),
        language: baseLang,
        mimeType: inferAudioMimeType(file),
        audioBlob: file,
        durationSeconds: 0,
        createdAt: Date.now() + idx,
        status: 'queued',
      };
      await enqueueAudioClip(item);
      createdItems.push(item);
    }

    setAudioQueue((prev) => [...createdItems.reverse(), ...prev]);
  };

  const handleUploadAudioFiles = async (files: File[]) => {
    setClipError(null);
    const validFiles = files.filter(isSupportedAudioFile);
    if (validFiles.length === 0) {
      setClipError('Please select one or more valid audio files (MP3, WAV, M4A, WebM, OGG, FLAC).');
      return;
    }

    const canUseWhisper =
      selectedMode === 'record-clip' ||
      (!isOnline && whisper.downloadedModels.includes(whisper.selectedModelId));

    if (!isOnline && !canUseWhisper) {
      await handleAddFilesToQueue(validFiles);
      setActiveTab('queue');
      return;
    }

    setIsUploadingAudio(true);
    const languageHint = activeDoc?.language || 'auto';
    const errors: string[] = [];
    let firstCreatedId: string | null = null;

    try {
      for (let i = 0; i < validFiles.length; i++) {
        const file = validFiles[i];
        setUploadBatchStatus({
          total: validFiles.length,
          completed: i,
          currentFileName: file.name,
        });

        try {
          let transcribedText = '';
          let usedEngine: 'whisper-local' | 'gemini-file' = 'whisper-local';

          if (canUseWhisper) {
            usedEngine = 'whisper-local';
            transcribedText = (await whisper.transcribeBlob(file, languageHint)).trim();
          } else {
            usedEngine = 'gemini-file';
            const audioBase64 = await blobToBase64(file);
            const res = await fetch('/api/transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                audioBase64,
                mimeType: inferAudioMimeType(file),
                language: languageHint,
              }),
            });
            const data = (await res.json()) as { text?: string; error?: string };
            if (!res.ok || !data.text) {
              throw new Error(data.error || 'Audio file transcription failed.');
            }
            transcribedText = data.text.trim();
          }

          if (!transcribedText) {
            throw new Error('No speech detected in audio.');
          }

          if (validFiles.length === 1 && activeDoc) {
            const sep = activeDoc.content && !/\s$/.test(activeDoc.content) ? '\n\n' : '';
            const nextTitle =
              !activeDoc.content.trim() && activeDoc.title === 'Untitled Dictation'
                ? stripFileExtension(file.name)
                : activeDoc.title;
            await updateTranscript(activeDoc.id, {
              title: nextTitle,
              content: `${activeDoc.content}${sep}${transcribedText}`,
              engine: usedEngine,
            });
          } else {
            const created = await createTranscript({
              title: stripFileExtension(file.name),
              content: transcribedText,
              language: languageHint,
              engine: usedEngine,
            });
            if (!firstCreatedId) {
              firstCreatedId = created.id;
            }
            setActiveId(created.id);
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Transcription failed.';
          errors.push(`${file.name}: ${msg}`);
        }
      }

      if (validFiles.length > 1 && firstCreatedId) {
        setActiveId(firstCreatedId);
      }

      if (errors.length > 0) {
        setClipError(
          errors.length === 1
            ? errors[0]
            : `${errors.length} of ${validFiles.length} files failed: ${errors.join(' | ')}`
        );
      }
    } finally {
      setUploadBatchStatus(null);
      setIsUploadingAudio(false);
    }
  };

  const handleTranscribeQueueItemWithWhisper = async (item: OfflineAudioQueueItem) => {
    const processing: OfflineAudioQueueItem = { ...item, status: 'transcribing', errorMessage: undefined };
    setAudioQueue((prev) => prev.map((q) => (q.id === item.id ? processing : q)));
    await updateAudioQueueItem(processing);

    try {
      const text = await whisper.transcribeBlob(item.audioBlob, item.language);
      if (!text.trim()) {
        throw new Error('No speech detected in audio clip.');
      }

      const target = transcripts.find((t) => t.id === item.transcriptId);
      if (target) {
        const sep = target.content && !/\s$/.test(target.content) ? '\n\n' : '';
        await updateTranscript(target.id, {
          content: `${target.content}${sep}${text.trim()}`,
          engine: 'whisper-local',
        });
      } else {
        const created = await createTranscript({
          title: item.transcriptTitle || 'Offline Dictation',
          content: text.trim(),
          language: item.language,
          engine: 'whisper-local',
          durationSeconds: item.durationSeconds,
        });
        setActiveId(created.id);
      }

      await deleteAudioQueueItem(item.id);
      setAudioQueue((prev) => prev.filter((q) => q.id !== item.id));
    } catch (err) {
      const errored: OfflineAudioQueueItem = {
        ...item,
        status: 'error',
        errorMessage: err instanceof Error ? err.message : 'Whisper transcription error.',
      };
      await updateAudioQueueItem(errored);
      setAudioQueue((prev) => prev.map((q) => (q.id === item.id ? errored : q)));
    }
  };

  const handleTranscribeQueueItemWithCloud = async (item: OfflineAudioQueueItem) => {
    if (!isOnline) return;
    const processing: OfflineAudioQueueItem = { ...item, status: 'transcribing', errorMessage: undefined };
    setAudioQueue((prev) => prev.map((q) => (q.id === item.id ? processing : q)));
    await updateAudioQueueItem(processing);

    try {
      const audioBase64 = await blobToBase64(item.audioBlob);
      const res = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64,
          mimeType: item.mimeType || 'audio/webm',
          language: item.language,
        }),
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || !data.text) {
        throw new Error(data.error || 'Transcription failed.');
      }

      const target = transcripts.find((t) => t.id === item.transcriptId);
      if (target) {
        const sep = target.content && !/\s$/.test(target.content) ? '\n\n' : '';
        await updateTranscript(target.id, {
          content: `${target.content}${sep}${data.text}`,
          engine: 'gemini-file',
        });
      } else {
        const created = await createTranscript({
          title: item.transcriptTitle || 'Offline Dictation',
          content: data.text,
          language: item.language,
          engine: 'gemini-file',
          durationSeconds: item.durationSeconds,
        });
        setActiveId(created.id);
      }

      await deleteAudioQueueItem(item.id);
      setAudioQueue((prev) => prev.filter((q) => q.id !== item.id));
    } catch (err) {
      const errored: OfflineAudioQueueItem = {
        ...item,
        status: 'error',
        errorMessage: err instanceof Error ? err.message : 'Transcription error.',
      };
      await updateAudioQueueItem(errored);
      setAudioQueue((prev) => prev.map((q) => (q.id === item.id ? errored : q)));
    }
  };

  const handleTranscribeAllQueue = async () => {
    for (const item of audioQueue) {
      if (item.status !== 'transcribing') {
        await handleTranscribeQueueItemWithWhisper(item);
      }
    }
  };

  const handleDeleteQueueItem = async (id: string) => {
    await deleteAudioQueueItem(id);
    setAudioQueue((prev) => prev.filter((q) => q.id !== id));
  };

  const handleAuthAction = async () => {
    setAuthError(null);
    try {
      if (user) {
        await signOutUser();
      } else {
        await signInWithGoogle();
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    }
  };

  const handleCreateNew = async () => {
    setRecordedClip(null);
    setClipError(null);
    const created = await createTranscript({
      title: 'Untitled Dictation',
      language: activeDoc?.language || 'auto',
    });
    setActiveId(created.id);
    setActiveTab('studio');
  };

  const handleStartInLanguage = async (langCode: string) => {
    setRecordedClip(null);
    setClipError(null);
    const created = await createTranscript({
      title: 'Untitled Dictation',
      language: langCode,
    });
    setActiveId(created.id);
    setActiveTab('studio');
  };

  const canTranscribeWhisperOffline = whisper.downloadedModels.includes(whisper.selectedModelId);

  return (
    <div className="h-screen flex flex-col bg-slate-50 dark:bg-black text-slate-900 dark:text-white overflow-hidden">
      {/* 3-Zone Top Bar Contract */}
      <header className="h-14 shrink-0 bg-white dark:bg-black border-b border-slate-200 dark:border-neutral-800 px-4 sm:px-6 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            className="lg:hidden p-1.5 text-slate-600 dark:text-white hover:text-slate-900 dark:hover:text-neutral-300 rounded-lg"
            aria-label="Open transcript library"
          >
            <Menu className="w-5 h-5" />
          </button>
          <a
            href="#studio"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('studio');
            }}
            className="text-lg font-bold font-display tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            VerveNote
          </a>
        </div>

        <nav className="flex items-center gap-6 text-sm font-medium overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'studio'
                ? 'border-blue-600 dark:border-white text-slate-900 dark:text-white'
                : 'border-transparent text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Studio
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('queue')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'queue'
                ? 'border-blue-600 dark:border-white text-slate-900 dark:text-white'
                : 'border-transparent text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Offline Queue{audioQueue.length > 0 ? ` (${audioQueue.length})` : ''}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('languages')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'languages'
                ? 'border-blue-600 dark:border-white text-slate-900 dark:text-white'
                : 'border-transparent text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Languages
          </button>
        </nav>

        <div className="shrink-0 flex items-center gap-2">
          <PWAInstallButton
            variant="header"
            hasCachedWhisperModel={whisper.downloadedModels.length > 0}
          />
          <button
            type="button"
            disabled={!isOnline && !user}
            onClick={() => void handleAuthAction()}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            {user ? (
              <>
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline max-w-[140px] truncate">
                  {user.displayName || user.email}
                </span>
                <span className="sm:hidden">Sign out</span>
              </>
            ) : (
              <>
                <LogIn className="w-3.5 h-3.5" />
                Sign in to Sync
              </>
            )}
          </button>
        </div>
      </header>

      {authError && (
        <div className="bg-red-50 dark:bg-red-950/50 border-b border-red-200 dark:border-red-900 px-6 py-2 text-xs text-red-700 dark:text-red-200 flex items-center justify-between">
          <span>{authError}</span>
          <button type="button" onClick={() => setAuthError(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Workspace Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <SidebarLibrary
          transcripts={filteredTranscripts}
          activeId={activeId}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          folderFilter={folderFilter}
          onFolderChange={setFolderFilter}
          onSelectTranscript={(id) => {
            setActiveId(id);
            setActiveTab('studio');
          }}
          onCreateTranscript={() => void handleCreateNew()}
          onDeleteTranscript={(id) => void removeTranscript(id)}
          onTogglePin={(id) => {
            const target = transcripts.find((t) => t.id === id);
            if (target) {
              void updateTranscript(id, { isPinned: !target.isPinned });
            }
          }}
          user={user}
          isOnline={isOnline}
          hasPendingCloudWrites={hasPendingCloudWrites}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          isOpenMobile={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
          hasCachedWhisperModel={whisper.downloadedModels.length > 0}
        />

        <main className="flex-1 overflow-y-auto bg-slate-50 dark:bg-black">
          {loading ? (
            <div className="max-w-5xl mx-auto p-6 space-y-4">
              <div className="h-9 w-64 bg-slate-200 dark:bg-neutral-900 rounded-lg animate-pulse" />
              <div className="h-28 w-full bg-slate-200 dark:bg-neutral-900 rounded-xl animate-pulse" />
              <div className="h-80 w-full bg-slate-200 dark:bg-neutral-900 rounded-xl animate-pulse" />
            </div>
          ) : activeTab === 'studio' ? (
            <TranscriptEditorView
              doc={activeDoc}
              isOnline={isOnline}
              isRecording={dictation.isRecording}
              selectedMode={selectedMode}
              onSelectMode={setSelectedMode}
              isBrowserSpeechSupported={dictation.isBrowserSpeechSupported}
              elapsedSeconds={dictation.elapsedSeconds}
              waveform={dictation.waveform}
              statusLabel={dictation.statusLabel}
              interimText={dictation.interimText}
              dictationError={dictation.error || clipError || whisper.whisperError}
              onClearDictationError={() => {
                dictation.clearError();
                whisper.clearWhisperError();
                setClipError(null);
              }}
              isUploadingAudio={isUploadingAudio}
              uploadBatchStatus={uploadBatchStatus}
              recordedClip={recordedClip}
              isTranscribingClip={whisper.isTranscribing || isCloudTranscribingClip}
              selectedWhisperModelId={whisper.selectedModelId}
              onSelectWhisperModelId={whisper.setSelectedModelId}
              downloadedModels={whisper.downloadedModels}
              loadedModelId={whisper.loadedModelId}
              downloadingModelId={whisper.downloadingModelId}
              downloadProgress={whisper.downloadProgress}
              downloadFile={whisper.downloadFile}
              activeDevice={whisper.activeDevice}
              onDownloadWhisperModel={() => whisper.downloadModel()}
              onTranscribeClipWithWhisper={() => void handleTranscribeClipWithWhisper()}
              onTranscribeClipWithCloud={() => void handleTranscribeClipWithCloud()}
              onQueueClip={() => {
                if (recordedClip) {
                  void queueAudioClip(recordedClip);
                }
              }}
              onDiscardClip={() => {
                setRecordedClip(null);
                setClipError(null);
              }}
              onStartDictation={() => void handleStartDictation()}
              onStopDictation={handleStopDictation}
              onUploadFiles={(files) => void handleUploadAudioFiles(files)}
              onUpdateDoc={updateTranscript}
              onCreateNew={() => void handleCreateNew()}
            />
          ) : activeTab === 'queue' ? (
            <OfflineQueuePanel
              items={audioQueue}
              isOnline={isOnline}
              canTranscribeWhisperOffline={canTranscribeWhisperOffline}
              onAddFiles={handleAddFilesToQueue}
              onTranscribeItemWithWhisper={handleTranscribeQueueItemWithWhisper}
              onTranscribeItemWithCloud={handleTranscribeQueueItemWithCloud}
              onTranscribeAll={handleTranscribeAllQueue}
              onDeleteItem={handleDeleteQueueItem}
            />
          ) : (
            <LanguageDirectoryView
              currentLanguage={activeDoc?.language || 'auto'}
              onStartInLanguage={(code) => void handleStartInLanguage(code)}
            />
          )}
        </main>
      </div>

      {/* Offline Connectivity Banner */}
      {!isOnline && (
        <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-lg">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>Offline Mode — Edits and voice clips are saved locally for sync.</span>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <VerveNoteWorkspace />
    </ErrorBoundary>
  );
}
