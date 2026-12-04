export type ThemeMode = 'dark' | 'light' | 'cyberdeck';
export type FontSize = 'small' | 'medium' | 'large';
export type FontFamily = 'system' | 'inter' | 'arial' | 'georgia' | 'mono';

/** Appearance preferences persisted in localStorage. */
export interface AppSettings {
  theme: ThemeMode;
  fontSize: FontSize;
  fontFamily: FontFamily;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  fontSize: 'medium',
  fontFamily: 'system',
};

export const SETTINGS_STORAGE_KEY = 'openview_settings_v1';

export const FONT_FAMILY_STACKS: Record<FontFamily, string> = {
  system: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  inter: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  arial: 'Arial, Helvetica, sans-serif',
  georgia: 'Georgia, "Times New Roman", serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
};

export const FONT_FAMILY_LABELS: Record<FontFamily, string> = {
  system: 'System',
  inter: 'Inter',
  arial: 'Arial',
  georgia: 'Georgia',
  mono: 'Monospace',
};

/** Write the settings to the document so CSS variables and theme selectors react. */
export function applySettings(settings: AppSettings): void {
  const root = document.documentElement;
  root.dataset.theme = settings.theme;
  root.dataset.fontSize = settings.fontSize;
  root.style.setProperty('--ov-font-family', FONT_FAMILY_STACKS[settings.fontFamily]);
}

/** Validate a persisted settings blob, keeping defaults for missing/bad fields. */
export function parseSettings(raw: string | null): AppSettings | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<AppSettings>;
    return {
      theme: value.theme === 'light' || value.theme === 'cyberdeck' ? value.theme : 'dark',
      fontSize:
        value.fontSize === 'small' || value.fontSize === 'large' ? value.fontSize : 'medium',
      fontFamily: value.fontFamily && value.fontFamily in FONT_FAMILY_STACKS
        ? value.fontFamily
        : 'system',
    };
  } catch {
    return null;
  }
}
