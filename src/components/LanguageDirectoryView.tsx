import React, { useMemo, useState } from 'react';
import { Globe, Mic, Search } from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '../lib/languages';

interface LanguageDirectoryViewProps {
  currentLanguage: string;
  onStartInLanguage: (languageCode: string) => void;
}

export const LanguageDirectoryView: React.FC<LanguageDirectoryViewProps> = ({
  currentLanguage,
  onStartInLanguage,
}) => {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q)
    );
  }, [query]);

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-neutral-800">
        <div>
          <h1 className="text-xl font-semibold font-display text-slate-900 dark:text-white">
            Multilingual Dictation & Translation
          </h1>
          <p className="text-sm text-slate-600 dark:text-neutral-300 mt-1">
            Select a primary language or Auto-Detect to start a new recording session with native punctuation and RTL layout support.
          </p>
        </div>

        <label className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 dark:text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter languages..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-black border border-slate-200 dark:border-neutral-800 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {filtered.map((lang) => {
          const isSelected = currentLanguage === lang.code;
          return (
            <button
              key={lang.code}
              type="button"
              onClick={() => onStartInLanguage(lang.code)}
              className={`text-left p-4 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                isSelected
                  ? 'bg-blue-50/70 dark:bg-neutral-900 border-blue-300 dark:border-white'
                  : 'bg-white dark:bg-black border-slate-200 dark:border-neutral-800 hover:border-slate-300 dark:hover:border-neutral-600'
              }`}
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {lang.name}
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-neutral-300 mt-0.5">
                  <span>{lang.nativeName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{lang.code}</span>
                  {lang.rtl && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>RTL</span>
                    </>
                  )}
                </div>
              </div>

              <span className="p-2 rounded-lg text-slate-500 dark:text-white bg-slate-100 dark:bg-neutral-900 shrink-0">
                {lang.code === 'auto' ? (
                  <Globe className="w-4 h-4" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
