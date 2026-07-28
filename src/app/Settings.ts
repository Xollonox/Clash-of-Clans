export type QualityLevel = 'auto' | 'low' | 'medium' | 'high';

export interface GameSettings {
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  uiVolume: number;
  muted: boolean;
  quality: QualityLevel;
  shadows: 'off' | 'low' | 'high';
  particles: 'low' | 'medium' | 'high';
  cameraSpeed: number;
  zoomSensitivity: number;
  screenShake: boolean;
  reducedMotion: boolean;
  colourBlindAssist: boolean;
  showDamageNumbers: boolean;
  showHealthBars: boolean;
  confirmCostlyUpgrades: boolean;
  fontScale: number;
  language: 'en';
  showFps: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  masterVolume: 0.8,
  musicVolume: 0.45,
  sfxVolume: 0.8,
  uiVolume: 0.7,
  muted: false,
  quality: 'auto',
  shadows: 'high',
  particles: 'medium',
  cameraSpeed: 1,
  zoomSensitivity: 1,
  screenShake: true,
  reducedMotion: false,
  colourBlindAssist: false,
  showDamageNumbers: true,
  showHealthBars: true,
  confirmCostlyUpgrades: true,
  fontScale: 1,
  language: 'en',
  showFps: false,
};

const STORAGE_KEY = 'clanforge.settings.v1';

export function loadSettings(): GameSettings {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return sanitiseSettings({ ...DEFAULT_SETTINGS, ...parsed });
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    /* storage may be unavailable in private mode - settings simply do not persist */
  }
}

function clamp01(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
}

export function sanitiseSettings(input: GameSettings): GameSettings {
  return {
    ...input,
    masterVolume: clamp01(input.masterVolume, DEFAULT_SETTINGS.masterVolume),
    musicVolume: clamp01(input.musicVolume, DEFAULT_SETTINGS.musicVolume),
    sfxVolume: clamp01(input.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
    uiVolume: clamp01(input.uiVolume, DEFAULT_SETTINGS.uiVolume),
    cameraSpeed: Math.min(2.5, Math.max(0.3, input.cameraSpeed || 1)),
    zoomSensitivity: Math.min(2.5, Math.max(0.3, input.zoomSensitivity || 1)),
    fontScale: Math.min(1.4, Math.max(0.85, input.fontScale || 1)),
  };
}

/** Effective quality after resolving `auto` against the device. */
export function resolveQuality(settings: GameSettings): Exclude<QualityLevel, 'auto'> {
  if (settings.quality !== 'auto') return settings.quality;
  if (typeof navigator === 'undefined') return 'medium';
  const cores = navigator.hardwareConcurrency ?? 4;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  const touchOnly = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  if (cores <= 4 || memory <= 3) return 'low';
  if (touchOnly) return 'medium';
  return 'high';
}

export function prefersReducedMotion(settings: GameSettings): boolean {
  if (settings.reducedMotion) return true;
  if (typeof matchMedia === 'undefined') return false;
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}
