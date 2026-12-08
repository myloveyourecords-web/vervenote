import React, { useState } from 'react';
import {
  Download,
  Smartphone,
  Laptop,
  CheckCircle2,
  Copy,
  Check,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar';
  hasCachedWhisperModel?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'sidebar',
  hasCachedWhisperModel = false,
}) => {
  const { isInstallable, isInstalled, isIOS, isEmbedded, offlineReady, install } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Suppress install CTA when already launched from home screen / desktop launcher
  if (isInstalled) {
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        return;
      }
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const buttonClass =
    variant === 'header'
      ? isInstallable
        ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0'
        : 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap shrink-0'
      : isInstallable
        ? 'w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0'
        : 'w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap shrink-0';

  const label = isInstallable
    ? variant === 'header'
      ? 'Install App'
      : 'Install Offline App'
    : isIOS
      ? 'Install on iOS'
      : 'Install App';

  return (
    <>
      <button
        type="button"
        onClick={() => void handleAction()}
        className={buttonClass}
        title="Install VerveNote to your launcher for offline access"
      >
        {isIOS && !isInstallable ? (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Download className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
        >
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-black border border-slate-200 dark:border-neutral-800 p-6 shadow-2xl space-y-4 text-left">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="pwa-install-title"
                  className="text-base font-semibold font-display text-slate-900 dark:text-white"
                >
                  Install VerveNote to Launcher
                </h3>
                <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5">
                  Run VerveNote as a standalone app with offline access.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1 text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white rounded"
                aria-label="Close install guide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Offline Cache Readiness */}
            <div className="rounded-lg border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950 p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-700 dark:text-neutral-200 flex items-center gap-1.5">
                  <CheckCircle2
                    className={`w-3.5 h-3.5 ${
                      offlineReady ? 'text-emerald-500' : 'text-slate-400 dark:text-neutral-500'
                    }`}
                  />
                  Offline App Shell Cache
                </span>
                <span className="font-mono text-slate-600 dark:text-neutral-300">
                  {offlineReady ? 'Ready' : 'Caching...'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-700 dark:text-neutral-200 flex items-center gap-1.5">
                  <CheckCircle2
                    className={`w-3.5 h-3.5 ${
                      hasCachedWhisperModel
                        ? 'text-emerald-500'
                        : 'text-slate-400 dark:text-neutral-500'
                    }`}
                  />
                  Offline Whisper Model
                </span>
                <span className="font-mono text-slate-600 dark:text-neutral-300">
                  {hasCachedWhisperModel ? 'Cached' : 'Download in Studio'}
                </span>
              </div>
            </div>

            {isEmbedded && (
              <div className="rounded-lg border border-amber-200 dark:border-neutral-700 bg-amber-50 dark:bg-neutral-950 p-3 space-y-2 text-xs text-amber-900 dark:text-neutral-200">
                <p>
                  Browser launcher installation requires opening VerveNote directly in its own browser tab rather than an embedded preview frame.
                </p>
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-900 text-white dark:bg-white dark:text-black font-medium hover:opacity-90 transition-opacity"
                >
                  {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedUrl ? 'App URL Copied' : 'Copy App URL'}
                </button>
              </div>
            )}

            {isIOS ? (
              <ol className="text-sm text-slate-700 dark:text-neutral-200 space-y-2 list-decimal list-inside">
                <li>
                  Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Launch VerveNote from your Home Screen anytime, online or offline.
                </li>
              </ol>
            ) : (
              <div className="space-y-3 text-xs text-slate-600 dark:text-neutral-300">
                <div className="flex items-start gap-2.5">
                  <Laptop className="w-4 h-4 text-slate-700 dark:text-white shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium text-slate-900 dark:text-white">
                      Desktop (Chrome, Edge, Brave)
                    </p>
                    <p className="mt-0.5">
                      Click the install icon in the right side of the address bar, or open browser menu → <strong>Install VerveNote</strong>. On macOS Safari, choose <strong>File → Add to Dock</strong>.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Smartphone className="w-4 h-4 text-slate-700 dark:text-white shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium text-slate-900 dark:text-white">
                      Android &amp; Mobile Browsers
                    </p>
                    <p className="mt-0.5">
                      Tap browser menu (⋮) → <strong>Install app</strong> or <strong>Add to Home screen</strong> to add VerveNote to your app launcher.
                    </p>
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2 text-sm font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200 transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
};
