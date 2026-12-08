import { pipeline, env } from '@huggingface/transformers';

env.allowLocalModels = false;
env.useBrowserCache = true;

type AsrPipeline = (
  audio: Float32Array,
  options?: Record<string, unknown>
) => Promise<{ text: string } | Array<{ text: string }>>;

let cachedModelId: string | null = null;
let cachedDevice: 'webgpu' | 'wasm' = 'wasm';
let transcriberPromise: Promise<AsrPipeline> | null = null;

async function detectDevice(): Promise<'webgpu' | 'wasm'> {
  try {
    const nav = self.navigator as Navigator & {
      gpu?: { requestAdapter: () => Promise<unknown | null> };
    };
    if (nav.gpu) {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) return 'webgpu';
    }
  } catch {
    // fallback to wasm
  }
  return 'wasm';
}

interface ProgressEventPayload {
  status?: string;
  file?: string;
  progress?: number;
  loaded?: number;
  total?: number;
}

async function getOrLoadPipeline(modelId: string): Promise<{
  transcriber: AsrPipeline;
  device: 'webgpu' | 'wasm';
}> {
  if (transcriberPromise && cachedModelId === modelId) {
    const transcriber = await transcriberPromise;
    return { transcriber, device: cachedDevice };
  }

  cachedModelId = modelId;
  const preferredDevice = await detectDevice();

  const createWithDevice = async (device: 'webgpu' | 'wasm'): Promise<AsrPipeline> => {
    const dtypeConfig =
      device === 'webgpu'
        ? { encoder_model: 'fp32' as const, decoder_model_merged: 'q4' as const }
        : { encoder_model: 'q8' as const, decoder_model_merged: 'q8' as const };

    const instance = await pipeline('automatic-speech-recognition', modelId, {
      device,
      dtype: dtypeConfig,
      progress_callback: (info: ProgressEventPayload) => {
        self.postMessage({
          type: 'progress',
          modelId,
          status: info.status ?? 'progress',
          file: info.file ?? '',
          progress: typeof info.progress === 'number' ? info.progress : undefined,
          loaded: info.loaded,
          total: info.total,
        });
      },
    });
    return instance as unknown as AsrPipeline;
  };

  transcriberPromise = (async () => {
    try {
      cachedDevice = preferredDevice;
      return await createWithDevice(preferredDevice);
    } catch (err) {
      if (preferredDevice === 'webgpu') {
        cachedDevice = 'wasm';
        return await createWithDevice('wasm');
      }
      throw err;
    }
  })();

  try {
    const transcriber = await transcriberPromise;
    return { transcriber, device: cachedDevice };
  } catch (err) {
    transcriberPromise = null;
    cachedModelId = null;
    throw err;
  }
}

self.addEventListener('message', async (event: MessageEvent) => {
  const msg = event.data as
    | { type: 'load'; modelId: string }
    | {
        type: 'transcribe';
        requestId: string;
        modelId: string;
        audio: Float32Array;
        language?: string;
      };

  if (msg.type === 'load') {
    try {
      const { device } = await getOrLoadPipeline(msg.modelId);
      self.postMessage({ type: 'ready', modelId: msg.modelId, device });
    } catch (err) {
      self.postMessage({
        type: 'load-error',
        modelId: msg.modelId,
        message: err instanceof Error ? err.message : 'Failed to download Whisper model.',
      });
    }
    return;
  }

  if (msg.type === 'transcribe') {
    try {
      const { transcriber, device } = await getOrLoadPipeline(msg.modelId);
      self.postMessage({ type: 'ready', modelId: msg.modelId, device });

      const options: Record<string, unknown> = {
        chunk_length_s: 30,
        stride_length_s: 5,
        task: 'transcribe',
        return_timestamps: false,
      };
      if (msg.language) {
        options.language = msg.language;
      }

      const output = await transcriber(msg.audio, options);
      const text = Array.isArray(output)
        ? output.map((item) => item.text).join(' ').trim()
        : (output?.text ?? '').trim();

      self.postMessage({
        type: 'result',
        requestId: msg.requestId,
        text,
      });
    } catch (err) {
      self.postMessage({
        type: 'error',
        requestId: msg.requestId,
        message: err instanceof Error ? err.message : 'Whisper transcription failed.',
      });
    }
  }
});
