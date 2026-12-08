export interface LanguageOption {
  code: string;
  geminiCode: string;
  whisperName?: string;
  name: string;
  nativeName: string;
  rtl?: boolean;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'auto', geminiCode: 'auto', whisperName: undefined, name: 'Auto-Detect', nativeName: 'Automatic' },
  { code: 'en-US', geminiCode: 'en', whisperName: 'english', name: 'English (US)', nativeName: 'English' },
  { code: 'en-GB', geminiCode: 'en', whisperName: 'english', name: 'English (UK)', nativeName: 'English (UK)' },
  { code: 'es-ES', geminiCode: 'es', whisperName: 'spanish', name: 'Spanish', nativeName: 'Español' },
  { code: 'fr-FR', geminiCode: 'fr', whisperName: 'french', name: 'French', nativeName: 'Français' },
  { code: 'de-DE', geminiCode: 'de', whisperName: 'german', name: 'German', nativeName: 'Deutsch' },
  { code: 'it-IT', geminiCode: 'it', whisperName: 'italian', name: 'Italian', nativeName: 'Italiano' },
  { code: 'pt-BR', geminiCode: 'pt', whisperName: 'portuguese', name: 'Portuguese', nativeName: 'Português' },
  { code: 'ja-JP', geminiCode: 'ja', whisperName: 'japanese', name: 'Japanese', nativeName: '日本語' },
  { code: 'ko-KR', geminiCode: 'ko', whisperName: 'korean', name: 'Korean', nativeName: '한국어' },
  { code: 'zh-CN', geminiCode: 'zh', whisperName: 'chinese', name: 'Chinese (Mandarin)', nativeName: '中文 (普通话)' },
  { code: 'hi-IN', geminiCode: 'hi', whisperName: 'hindi', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'ar-SA', geminiCode: 'ar', whisperName: 'arabic', name: 'Arabic', nativeName: 'العربية', rtl: true },
  { code: 'ru-RU', geminiCode: 'ru', whisperName: 'russian', name: 'Russian', nativeName: 'Русский' },
  { code: 'nl-NL', geminiCode: 'nl', whisperName: 'dutch', name: 'Dutch', nativeName: 'Nederlands' },
  { code: 'pl-PL', geminiCode: 'pl', whisperName: 'polish', name: 'Polish', nativeName: 'Polski' },
  { code: 'tr-TR', geminiCode: 'tr', whisperName: 'turkish', name: 'Turkish', nativeName: 'Türkçe' },
  { code: 'vi-VN', geminiCode: 'vi', whisperName: 'vietnamese', name: 'Vietnamese', nativeName: 'Tiếng Việt' },
  { code: 'th-TH', geminiCode: 'th', whisperName: 'thai', name: 'Thai', nativeName: 'ไทย' },
  { code: 'id-ID', geminiCode: 'id', whisperName: 'indonesian', name: 'Indonesian', nativeName: 'Bahasa Indonesia' },
  { code: 'sv-SE', geminiCode: 'sv', whisperName: 'swedish', name: 'Swedish', nativeName: 'Svenska' },
  { code: 'uk-UA', geminiCode: 'uk', whisperName: 'ukrainian', name: 'Ukrainian', nativeName: 'Українська' },
];

export const DEFAULT_FOLDERS = ['General', 'Meetings', 'Interviews', 'Field Notes', 'Ideas'];

export function getLanguageLabel(code: string): string {
  const match = SUPPORTED_LANGUAGES.find((l) => l.code === code || l.geminiCode === code);
  return match ? match.name : code;
}

export function getWhisperLanguage(code: string): string | undefined {
  const match = SUPPORTED_LANGUAGES.find((l) => l.code === code || l.geminiCode === code);
  return match?.whisperName;
}

export function isRtlLanguage(code: string): boolean {
  const match = SUPPORTED_LANGUAGES.find((l) => l.code === code || l.geminiCode === code);
  return Boolean(match?.rtl);
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}
