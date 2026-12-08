import React from 'react';
import {
  Plus,
  Search,
  Pin,
  Trash2,
  Cloud,
  HardDrive,
  Sun,
  Moon,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { TranscriptDoc } from '../types/transcript';
import { DEFAULT_FOLDERS, getLanguageLabel } from '../lib/languages';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarLibraryProps {
  transcripts: TranscriptDoc[];
  activeId: string | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  folderFilter: string;
  onFolderChange: (folder: string) => void;
  onSelectTranscript: (id: string) => void;
  onCreateTranscript: () => void;
  onDeleteTranscript: (id: string) => void;
  onTogglePin: (id: string) => void;
  user: User | null;
  isOnline: boolean;
  hasPendingCloudWrites: boolean;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  hasCachedWhisperModel?: boolean;
}

export const SidebarLibrary: React.FC<SidebarLibraryProps> = ({
  transcripts,
  activeId,
  searchQuery,
  onSearchChange,
  folderFilter,
  onFolderChange,
  onSelectTranscript,
  onCreateTranscript,
  onDeleteTranscript,
  onTogglePin,
  user,
  isOnline,
  hasPendingCloudWrites,
  darkMode,
  onToggleDarkMode,
  isOpenMobile,
  onCloseMobile,
  hasCachedWhisperModel = false,
}) => {
  const sidebarBody = (
    <aside className="w-[272px] shrink-0 h-full bg-white dark:bg-black border-r border-slate-200 dark:border-neutral-800 flex flex-col">
      {/* Primary Sidebar Action + Search */}
      <div className="p-4 space-y-3 border-b border-slate-200 dark:border-neutral-800">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onCreateTranscript();
              onCloseMobile();
            }}
            className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            New Dictation
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-2 text-slate-500 dark:text-white hover:text-slate-900 dark:hover:text-neutral-300 rounded-lg"
            aria-label="Close library"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <label className="relative block">
          <Search className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search transcripts..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-black border border-slate-200 dark:border-neutral-800 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </label>

        {/* Folder Filter */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {['All', ...DEFAULT_FOLDERS].map((folder) => {
            const active = folderFilter === folder;
            return (
              <button
                key={folder}
                type="button"
                onClick={() => onFolderChange(folder)}
                className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-200/80 dark:bg-neutral-800 text-slate-900 dark:text-white'
                    : 'text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {folder}
              </button>
            );
          })}
        </div>
      </div>

      {/* Transcript List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-neutral-800">
        {transcripts.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-neutral-400">
            No transcripts match your filter.
          </div>
        ) : (
          transcripts.map((doc) => {
            const isActive = doc.id === activeId;
            return (
              <div
                key={doc.id}
                className={`group px-4 py-3 transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-blue-50/70 dark:bg-neutral-900'
                    : 'hover:bg-slate-50 dark:hover:bg-neutral-950'
                }`}
                onClick={() => {
                  onSelectTranscript(doc.id);
                  onCloseMobile();
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-sm font-medium truncate ${
                        isActive
                          ? 'text-blue-700 dark:text-white'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {doc.title || 'Untitled Dictation'}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-neutral-300 line-clamp-1 mt-0.5">
                      {doc.content.trim() || 'Empty transcript'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onTogglePin(doc.id);
                      }}
                      className={`p-1 rounded transition-colors ${
                        doc.isPinned
                          ? 'text-blue-600 dark:text-white'
                          : 'text-slate-400 dark:text-neutral-400 hover:text-slate-700 dark:hover:text-white'
                      }`}
                      aria-label={doc.isPinned ? 'Unpin transcript' : 'Pin transcript'}
                    >
                      <Pin className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteTranscript(doc.id);
                      }}
                      className="p-1 text-slate-400 dark:text-neutral-400 hover:text-red-500 rounded transition-colors"
                      aria-label="Delete transcript"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-neutral-400 mt-1.5 truncate">
                  <span>{getLanguageLabel(doc.language)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{doc.wordCount}w</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {doc.isLocalOnly
                      ? 'Local'
                      : doc.pendingSync
                        ? 'Pending sync'
                        : 'Synced'}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer */}
      <div className="p-4 border-t border-slate-200 dark:border-neutral-800 space-y-3 bg-slate-50/70 dark:bg-black">
        <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-white">
          <div className="flex items-center gap-2 min-w-0">
            {user ? (
              <Cloud className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            ) : (
              <HardDrive className="w-3.5 h-3.5 text-slate-500 dark:text-neutral-300 shrink-0" />
            )}
            <span className="truncate">
              {!isOnline
                ? 'Offline (Cached)'
                : user
                  ? hasPendingCloudWrites
                    ? 'Syncing changes...'
                    : 'Cloud Synced'
                  : 'Local Offline Storage'}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleDarkMode}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-neutral-800 text-slate-600 dark:text-white hover:bg-white dark:hover:bg-neutral-900 transition-colors shrink-0"
            aria-label={darkMode ? 'Switch to light theme' : 'Switch to black theme'}
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
        </div>

        <PWAInstallButton variant="sidebar" hasCachedWhisperModel={hasCachedWhisperModel} />
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block h-full">{sidebarBody}</div>
      {isOpenMobile && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarBody}</div>
        </div>
      )}
    </>
  );
};
