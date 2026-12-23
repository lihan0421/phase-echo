import type { RunStats, SaveData } from '../game/types';

const STORAGE_KEY = 'phase_echo_save_v1';

const DEFAULT_SAVE: SaveData = {
  unlockedLevel: 1,
  levelProgress: {},
  endlessBestFloor: 0,
  totalInterferences: 0,
  muted: false,
  touchMode: 'auto',
};

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, levelProgress: {} };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      unlockedLevel: typeof parsed.unlockedLevel === 'number' ? Math.max(1, parsed.unlockedLevel) : 1,
      levelProgress: parsed.levelProgress && typeof parsed.levelProgress === 'object' ? parsed.levelProgress : {},
      endlessBestFloor: typeof parsed.endlessBestFloor === 'number' ? parsed.endlessBestFloor : 0,
      totalInterferences: typeof parsed.totalInterferences === 'number' ? parsed.totalInterferences : 0,
      muted: Boolean(parsed.muted),
      touchMode: parsed.touchMode === 'on' || parsed.touchMode === 'off' ? parsed.touchMode : 'auto',
    };
  } catch {
    return { ...DEFAULT_SAVE, levelProgress: {} };
  }
}

export function persistSave(save: SaveData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors
  }
}

export function recordCampaignComplete(save: SaveData, levelId: string, levelIndex: number, stats: RunStats): SaveData {
  const prev = save.levelProgress[levelId];
  save.levelProgress[levelId] = {
    completed: true,
    bestTime: prev?.bestTime != null ? Math.min(prev.bestTime, stats.elapsedTime) : stats.elapsedTime,
    minPulses: prev?.minPulses != null ? Math.min(prev.minPulses, stats.pulsesFired) : stats.pulsesFired,
  };
  save.unlockedLevel = Math.max(save.unlockedLevel, Math.min(12, levelIndex + 1));
  save.totalInterferences += stats.constructiveCount + stats.destructiveCount;
  persistSave(save);
  return save;
}

export function recordEndlessFloor(save: SaveData, floorNumber: number, stats: RunStats): SaveData {
  save.endlessBestFloor = Math.max(save.endlessBestFloor, floorNumber);
  save.totalInterferences += stats.constructiveCount + stats.destructiveCount;
  persistSave(save);
  return save;
}

export function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}
