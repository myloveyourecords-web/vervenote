export interface WhisperModelOption {
  id: string;
  name: string;
  sizeLabel: string;
  summary: string;
}

export const WHISPER_MODELS: WhisperModelOption[] = [
  {
    id: 'onnx-community/whisper-large-v3-turbo',
    name: 'Whisper Large v3 Turbo',
    sizeLabel: '~650 MB',
    summary: 'Latest multilingual flagship with 4-layer fast decoder',
  },
  {
    id: 'onnx-community/whisper-small',
    name: 'Whisper Small (Multilingual)',
    sizeLabel: '~250 MB',
    summary: 'High multilingual accuracy with moderate download size',
  },
  {
    id: 'onnx-community/whisper-base',
    name: 'Whisper Base (Multilingual)',
    sizeLabel: '~75 MB',
    summary: 'Fast everyday multilingual speech recognition',
  },
  {
    id: 'onnx-community/whisper-tiny',
    name: 'Whisper Tiny (Multilingual)',
    sizeLabel: '~45 MB',
    summary: 'Ultra-lightweight multilingual model for quick download',
  },
];

export const DEFAULT_WHISPER_MODEL_ID = 'onnx-community/whisper-large-v3-turbo';
