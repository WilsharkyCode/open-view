'use client';

import React, { useEffect } from 'react';
import { Cpu, Moon, Sun, Type, X } from 'lucide-react';
import {
  AppSettings,
  FontFamily,
  FontSize,
  FONT_FAMILY_LABELS,
} from '@/lib/settings';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  onChange: React.Dispatch<React.SetStateAction<AppSettings>>;
  onClose: () => void;
}

// Segmented-button option used for each string-valued appearance setting.
function Option<T extends string>({
  label,
  value,
  current,
  onSelect,
}: {
  label: string;
  value: T;
  current: T;
  onSelect: (value: T) => void;
}) {
  const active = value === current;
  return (
    <button
      type="button"
      onClick={() => onSelect(value)}
      className={`flex-1 rounded px-2 py-1.5 text-[11px] font-medium transition-colors ${
        active
          ? 'bg-[#2962ff] text-white'
          : 'bg-[#1e222d] text-[#b2b5be] hover:bg-[#2a2e39] hover:text-[#d1d4dc]'
      }`}
    >
      {label}
    </button>
  );
}

/** Appearance settings: theme, text size and font family. */
export default function SettingsModal({
  open,
  settings,
  onChange,
  onClose,
}: SettingsModalProps) {
  // Close the modal on Escape while it is open.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  // Immutable updater for a single settings key.
  const set = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) =>
    onChange((prev) => ({ ...prev, [key]: value }));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Appearance settings"
        className="w-full max-w-sm overflow-hidden rounded-lg border border-[#2a2e39] bg-[#131722] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#2a2e39] px-4 py-3">
          <div className="flex items-center gap-2">
            <Type className="h-4 w-4 text-[#2962ff]" />
            <h2 className="text-sm font-semibold text-[#d1d4dc]">Appearance settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            title="Close"
            className="rounded p-1 text-[#787b86] hover:bg-[#2a2e39] hover:text-[#d1d4dc]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 px-4 py-4">
          {/* Theme */}
          <section>
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#9598a1]">
              Theme
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => set('theme', 'dark')}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded border px-2 py-2 text-[11px] font-medium transition-colors ${
                  settings.theme === 'dark'
                    ? 'border-[#2962ff] bg-[#2962ff]/15 text-[#2962ff]'
                    : 'border-[#2a2e39] bg-[#1e222d] text-[#b2b5be] hover:bg-[#2a2e39]'
                }`}
              >
                <Moon className="h-3.5 w-3.5" /> Dark
              </button>
              <button
                type="button"
                onClick={() => set('theme', 'light')}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded border px-2 py-2 text-[11px] font-medium transition-colors ${
                  settings.theme === 'light'
                    ? 'border-[#2962ff] bg-[#2962ff]/15 text-[#2962ff]'
                    : 'border-[#2a2e39] bg-[#1e222d] text-[#b2b5be] hover:bg-[#2a2e39]'
                }`}
              >
                <Sun className="h-3.5 w-3.5" /> Light
              </button>
              <button
                type="button"
                onClick={() => set('theme', 'cyberdeck')}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded border px-2 py-2 text-[11px] font-medium transition-colors ${
                  settings.theme === 'cyberdeck'
                    ? 'border-[#2962ff] bg-[#2962ff]/15 text-[#2962ff]'
                    : 'border-[#2a2e39] bg-[#1e222d] text-[#b2b5be] hover:bg-[#2a2e39]'
                }`}
              >
                <Cpu className="h-3.5 w-3.5" /> Cyberdeck
              </button>
            </div>
          </section>

          {/* Font size */}
          <section>
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#9598a1]">
              Font size
            </div>
            <div className="flex gap-2">
              <Option<FontSize> label="Small" value="small" current={settings.fontSize} onSelect={(v) => set('fontSize', v)} />
              <Option<FontSize> label="Medium" value="medium" current={settings.fontSize} onSelect={(v) => set('fontSize', v)} />
              <Option<FontSize> label="Large" value="large" current={settings.fontSize} onSelect={(v) => set('fontSize', v)} />
            </div>
          </section>

          {/* Font family */}
          <section>
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#9598a1]">
              Font family
            </div>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(FONT_FAMILY_LABELS) as FontFamily[]).map((family) => (
                <Option<FontFamily>
                  key={family}
                  label={FONT_FAMILY_LABELS[family]}
                  value={family}
                  current={settings.fontFamily}
                  onSelect={(v) => set('fontFamily', v)}
                />
              ))}
            </div>
          </section>
        </div>

        <div className="flex justify-end border-t border-[#2a2e39] px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-[#2962ff] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1e53e5]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
