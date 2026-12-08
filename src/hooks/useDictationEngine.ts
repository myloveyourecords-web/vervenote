import { useCallback, useEffect, useRef, useState } from 'react';

export type DictationMode = 'record-clip' | 'gemini-live' | 'browser-speech';

export interface RecordedAudioClip {
  blob: Blob;
  mimeType: string;
  durationSeconds: number;
}

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}
interface SpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternative;
}
interface SpeechRecognitionResultList {
  length: number;
  [index: number]: SpeechRecognitionResult;
}
interface SpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}
interface SpeechRecognitionInstance extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: Event & { error?: string }) => void) | null;
  onend: (() => void) | null;
}

function getSpeechRecognitionConstructor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function float32ToPcm16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

interface UseDictationEngineOptions {
  language: string;
  isOnline: boolean;
  onFinalText: (text: string) => void;
  onAudioRecorded: (clip: RecordedAudioClip, wasOffline: boolean) => void;
}

export function useDictationEngine({
  language,
  isOnline,
  onFinalText,
  onAudioRecorded,
}: UseDictationEngineOptions) {
  const [isRecording, setIsRecording] = useState(false);
  const [activeMode, setActiveMode] = useState<DictationMode>('record-clip');
  const [interimText, setInterimText] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [waveform, setWaveform] = useState<number[]>(() => new Array(28).fill(0.08));
  const [error, setError] = useState<string | null>(null);
  const [statusLabel, setStatusLabel] = useState<string>('Ready');

  const isBrowserSpeechSupported = Boolean(getSpeechRecognitionConstructor());

  const onFinalRef = useRef(onFinalText);
  const onAudioRecordedRef = useRef(onAudioRecorded);
  const isOnlineRef = useRef(isOnline);
  useEffect(() => {
    onFinalRef.current = onFinalText;
    onAudioRecordedRef.current = onAudioRecorded;
    isOnlineRef.current = isOnline;
  }, [onFinalText, onAudioRecorded, isOnline]);

  const wsRef = useRef<WebSocket | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);
  const elapsedRef = useRef(0);
  const isRecordingRef = useRef(false);

  const cleanupMedia = useCallback(() => {
    isRecordingRef.current = false;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (analyserRef.current) {
      try {
        analyserRef.current.disconnect();
      } catch {
        // ignore
      }
      analyserRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setWaveform(new Array(28).fill(0.08));
  }, []);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      cleanupMedia();
    }
    setIsRecording(false);
    setInterimText('');
    setStatusLabel('Ready');
  }, [cleanupMedia]);

  useEffect(() => {
    return () => {
      cleanupMedia();
    };
  }, [cleanupMedia]);

  const startWaveformLoop = useCallback((analyser: AnalyserNode) => {
    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      if (!isRecordingRef.current) return;
      analyser.getByteFrequencyData(dataArray);
      const bars = 28;
      const step = Math.max(1, Math.floor(dataArray.length / bars));
      const next: number[] = [];
      for (let i = 0; i < bars; i++) {
        let sum = 0;
        for (let j = 0; j < step; j++) {
          sum += dataArray[i * step + j] || 0;
        }
        const avg = sum / step / 255;
        next.push(Math.max(0.08, Math.min(1, avg * 1.65)));
      }
      setWaveform(next);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const startRecording = useCallback(
    async (requestedMode: DictationMode) => {
      setError(null);
      setInterimText('');
      elapsedRef.current = 0;
      setElapsedSeconds(0);

      const effectiveMode: DictationMode = !isOnline ? 'record-clip' : requestedMode;
      setActiveMode(effectiveMode);

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        streamRef.current = stream;
        isRecordingRef.current = true;
        setIsRecording(true);

        timerRef.current = window.setInterval(() => {
          elapsedRef.current += 1;
          setElapsedSeconds(elapsedRef.current);
        }, 1000);

        const audioCtx = new AudioContext({
          sampleRate: effectiveMode === 'gemini-live' ? 16000 : undefined,
        });
        audioCtxRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 128;
        source.connect(analyser);
        analyserRef.current = analyser;
        startWaveformLoop(analyser);

        if (effectiveMode === 'record-clip') {
          setStatusLabel(isOnline ? 'Recording audio clip...' : 'Recording offline clip...');
          const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
            ? 'audio/webm;codecs=opus'
            : MediaRecorder.isTypeSupported('audio/webm')
              ? 'audio/webm'
              : 'audio/mp4';

          const recorder = new MediaRecorder(stream, { mimeType: preferredMime });
          recordedChunksRef.current = [];
          mediaRecorderRef.current = recorder;

          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) {
              recordedChunksRef.current.push(ev.data);
            }
          };

          recorder.onstop = () => {
            const duration = Math.max(1, elapsedRef.current);
            const cleanMime = preferredMime.split(';')[0];
            const blob = new Blob(recordedChunksRef.current, { type: cleanMime });
            recordedChunksRef.current = [];
            mediaRecorderRef.current = null;
            cleanupMedia();
            if (blob.size > 0) {
              onAudioRecordedRef.current(
                { blob, mimeType: cleanMime, durationSeconds: duration },
                !isOnlineRef.current
              );
            }
          };

          recorder.start(250);
          return;
        }

        if (effectiveMode === 'browser-speech') {
          const SpeechRec = getSpeechRecognitionConstructor();
          if (!SpeechRec) {
            throw new Error('Browser Speech Recognition is not supported in this browser.');
          }
          setStatusLabel('Listening via Browser Speech');
          const recognition = new SpeechRec();
          recognition.continuous = true;
          recognition.interimResults = true;
          recognition.lang = language === 'auto' ? navigator.language || 'en-US' : language;

          recognition.onresult = (event) => {
            let interim = '';
            let finalized = '';
            for (let i = event.resultIndex; i < event.results.length; i++) {
              const res = event.results[i];
              const transcript = res[0]?.transcript || '';
              if (res.isFinal) {
                finalized += transcript;
              } else {
                interim += transcript;
              }
            }
            if (finalized.trim()) {
              onFinalRef.current(finalized);
            }
            setInterimText(interim);
          };

          recognition.onerror = (ev) => {
            if (ev.error === 'not-allowed') {
              setError('Microphone permission was denied.');
              stopRecording();
            } else if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
              setError(`Speech recognition error: ${ev.error || 'unknown'}`);
            }
          };

          recognition.onend = () => {
            if (isRecordingRef.current) {
              try {
                recognition.start();
              } catch {
                // ignore restart race
              }
            }
          };

          recognitionRef.current = recognition;
          recognition.start();
          return;
        }

        // Gemini Live streaming WebSocket mode
        setStatusLabel('Connecting live stream...');
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/ws/transcribe?lang=${encodeURIComponent(language)}`;
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        const processor = audioCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;
        source.connect(processor);
        processor.connect(audioCtx.destination);

        processor.onaudioprocess = (e) => {
          if (!isRecordingRef.current || ws.readyState !== WebSocket.OPEN) return;
          const pcmBase64 = float32ToPcm16Base64(e.inputBuffer.getChannelData(0));
          ws.send(JSON.stringify({ audio: pcmBase64 }));
        };

        ws.onmessage = (msgEvent) => {
          try {
            const data = JSON.parse(msgEvent.data as string) as {
              type: string;
              text?: string;
              message?: string;
            };
            if (data.type === 'ready') {
              setStatusLabel('Live transcription active');
            } else if (data.type === 'interim' && data.text !== undefined) {
              setInterimText(data.text);
            } else if (data.type === 'final' && data.text) {
              setInterimText('');
              onFinalRef.current(data.text);
            } else if (data.type === 'error') {
              setError(data.message || 'Live transcription encountered an error.');
              stopRecording();
            }
          } catch {
            // ignore non-JSON
          }
        };

        ws.onerror = () => {
          setError('Unable to reach live transcription stream. Try Record Audio or Browser Speech.');
          stopRecording();
        };

        ws.onclose = () => {
          if (isRecordingRef.current) {
            stopRecording();
          }
        };
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to access microphone.';
        setError(msg);
        cleanupMedia();
        setIsRecording(false);
        setStatusLabel('Ready');
      }
    },
    [isOnline, language, startWaveformLoop, cleanupMedia, stopRecording]
  );

  return {
    isRecording,
    activeMode,
    interimText,
    elapsedSeconds,
    waveform,
    error,
    statusLabel,
    isBrowserSpeechSupported,
    startRecording,
    stopRecording,
    clearError: () => setError(null),
  };
}
