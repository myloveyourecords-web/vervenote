import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_WHISPER_MODEL_ID, WHISPER_MODELS } from '../lib/whisperModels';
import { getWhisperLanguage } from '../lib/languages';

const DOWNLOADED_MODELS_KEY = 'vervenote-whisper-downloaded-models';
const SELECTED_MODEL_KEY = 'vervenote-whisper-selected-model';

async function decodeBlobTo16kMono(blob: Blob): Promise<Float32Array> {
  const arrayBuffer = await blob.arrayBuffer();
  const audioCtx = new AudioContext({ sampleRate: 16000 });
  try {
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
    if (audioBuffer.numberOfChannels === 1) {
      return new Float32Array(audioBuffer.getChannelData(0));
    }
    const length = audioBuffer.length;
    const mono = new Float32Array(length);
    const channels = audioBuffer.numberOfChannels;
    for (let c = 0; c < channels; c++) {
      const channelData = audioBuffer.getChannelData(c);
      for (let i = 0; i < length; i++) {
        mono[i] += channelData[i] / channels;
      }
    }
    return mono;
  } finally {
    await audioCtx.close().catch(() => {});
  }
}

export function useWhisperModel() {
  const [selectedModelId, setSelectedModelId] = useState<string>(() => {
    if (typeof window === 'undefined') return DEFAULT_WHISPER_MODEL_ID;
    const saved = localStorage.getItem(SELECTED_MODEL_KEY);
    if (saved && WHISPER_MODELS.some((m) => m.id === saved)) return saved;
    return DEFAULT_WHISPER_MODEL_ID;
  });

  const [downloadedModels, setDownloadedModels] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(DOWNLOADED_MODELS_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });

  const [loadedModelId, setLoadedModelId] = useState<string | null>(null);
  const [downloadingModelId, setDownloadingModelId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<number>(0);
  const [downloadFile, setDownloadFile] = useState<string>('');
  const [activeDevice, setActiveDevice] = useState<'webgpu' | 'wasm' | null>(null);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [whisperError, setWhisperError] = useState<string | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const pendingRequestsRef = useRef<
    Map<string, { resolve: (text: string) => void; reject: (err: Error) => void }>
  >(new Map());
  const fileProgressMapRef = useRef<Map<string, { loaded: number; total: number }>>(new Map());

  useEffect(() => {
    localStorage.setItem(SELECTED_MODEL_KEY, selectedModelId);
  }, [selectedModelId]);

  const markDownloaded = useCallback((modelId: string) => {
    setDownloadedModels((prev) => {
      if (prev.includes(modelId)) return prev;
      const next = [...prev, modelId];
      localStorage.setItem(DOWNLOADED_MODELS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const ensureWorker = useCallback(() => {
    if (workerRef.current) return workerRef.current;

    const worker = new Worker(new URL('../workers/whisper.worker.ts', import.meta.url), {
      type: 'module',
    });

    worker.onmessage = (event: MessageEvent) => {
      const data = event.data as
        | {
            type: 'progress';
            modelId: string;
            status: string;
            file: string;
            progress?: number;
            loaded?: number;
            total?: number;
          }
        | { type: 'ready'; modelId: string; device: 'webgpu' | 'wasm' }
        | { type: 'load-error'; modelId: string; message: string }
        | { type: 'result'; requestId: string; text: string }
        | { type: 'error'; requestId: string; message: string };

      if (data.type === 'progress') {
        setDownloadingModelId(data.modelId);
        if (data.file) setDownloadFile(data.file);
        if (typeof data.loaded === 'number' && typeof data.total === 'number' && data.total > 0) {
          fileProgressMapRef.current.set(data.file || 'weights', {
            loaded: data.loaded,
            total: data.total,
          });
          let totalLoaded = 0;
          let totalBytes = 0;
          for (const entry of fileProgressMapRef.current.values()) {
            totalLoaded += entry.loaded;
            totalBytes += entry.total;
          }
          if (totalBytes > 0) {
            setDownloadProgress(Math.min(99, Math.round((totalLoaded / totalBytes) * 100)));
          }
        } else if (typeof data.progress === 'number') {
          setDownloadProgress(Math.min(99, Math.round(data.progress)));
        }
      } else if (data.type === 'ready') {
        fileProgressMapRef.current.clear();
        setDownloadingModelId(null);
        setDownloadProgress(100);
        setDownloadFile('');
        setLoadedModelId(data.modelId);
        setActiveDevice(data.device);
        markDownloaded(data.modelId);
      } else if (data.type === 'load-error') {
        fileProgressMapRef.current.clear();
        setDownloadingModelId(null);
        setDownloadProgress(0);
        setDownloadFile('');
        setWhisperError(data.message);
      } else if (data.type === 'result') {
        const pending = pendingRequestsRef.current.get(data.requestId);
        if (pending) {
          pendingRequestsRef.current.delete(data.requestId);
          pending.resolve(data.text);
        }
      } else if (data.type === 'error') {
        const pending = pendingRequestsRef.current.get(data.requestId);
        if (pending) {
          pendingRequestsRef.current.delete(data.requestId);
          pending.reject(new Error(data.message));
        }
      }
    };

    worker.onerror = (err) => {
      setDownloadingModelId(null);
      setIsTranscribing(false);
      setWhisperError(err.message || 'Whisper worker encountered an unexpected error.');
    };

    workerRef.current = worker;
    return worker;
  }, [markDownloaded]);

  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
    };
  }, []);

  const downloadModel = useCallback(
    (modelId?: string) => {
      const targetId = modelId || selectedModelId;
      setWhisperError(null);
      fileProgressMapRef.current.clear();
      setDownloadingModelId(targetId);
      setDownloadProgress(1);
      setDownloadFile('Initializing...');
      const worker = ensureWorker();
      worker.postMessage({ type: 'load', modelId: targetId });
    },
    [selectedModelId, ensureWorker]
  );

  const transcribeBlob = useCallback(
    async (blob: Blob, languageCode: string, modelOverride?: string): Promise<string> => {
      const modelId = modelOverride || selectedModelId;
      setWhisperError(null);
      setIsTranscribing(true);

      try {
        const audio = await decodeBlobTo16kMono(blob);
        const worker = ensureWorker();
        const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

        const text = await new Promise<string>((resolve, reject) => {
          pendingRequestsRef.current.set(requestId, { resolve, reject });
          worker.postMessage(
            {
              type: 'transcribe',
              requestId,
              modelId,
              audio,
              language: getWhisperLanguage(languageCode),
            },
            [audio.buffer]
          );
        });

        return text;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Whisper transcription failed.';
        setWhisperError(message);
        throw err;
      } finally {
        setIsTranscribing(false);
      }
    },
    [selectedModelId, ensureWorker]
  );

  return {
    selectedModelId,
    setSelectedModelId,
    downloadedModels,
    loadedModelId,
    downloadingModelId,
    downloadProgress,
    downloadFile,
    activeDevice,
    isTranscribing,
    whisperError,
    clearWhisperError: () => setWhisperError(null),
    downloadModel,
    transcribeBlob,
  };
}
