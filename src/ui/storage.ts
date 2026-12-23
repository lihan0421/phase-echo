import { xpForNextLevel } from '../game/talents';
import type { RunStats, SaveData, TalentId } from '../game/types';

const STORAGE_KEY = 'phase_echo_save_v1';
export const CAMPAIGN_LEVEL_COUNT = 15;

const DEFAULT_SAVE: SaveData = {
  unlockedLevel: 1,
  levelProgress: {},
  endlessBestFloor: 0,
  totalInterferences: 0,
  muted: false,
  touchMode: 'auto',
  bgmVolume: 0.52,
  voiceVolume: 0.92,
  sfxVolume: 0.82,
  seenStories: {},
  xp: 0,
  level: 1,
  shards: 60,
  unlockedTalents: [],
};

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_SAVE,
        levelProgress: {},
        seenStories: {},
        unlockedTalents: [],
      };
    }
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      unlockedLevel: typeof parsed.unlockedLevel === 'number' ? Math.max(1, parsed.unlockedLevel) : 1,
      levelProgress: parsed.levelProgress && typeof parsed.levelProgress === 'object' ? parsed.levelProgress : {},
      endlessBestFloor: typeof parsed.endlessBestFloor === 'number' ? parsed.endlessBestFloor : 0,
      totalInterferences: typeof parsed.totalInterferences === 'number' ? parsed.totalInterferences : 0,
      muted: Boolean(parsed.muted),
      touchMode: parsed.touchMode === 'on' || parsed.touchMode === 'off' ? parsed.touchMode : 'auto',
      bgmVolume: typeof parsed.bgmVolume === 'number' ? parsed.bgmVolume : DEFAULT_SAVE.bgmVolume,
      voiceVolume: typeof parsed.voiceVolume === 'number' ? parsed.voiceVolume : DEFAULT_SAVE.voiceVolume,
      sfxVolume: typeof parsed.sfxVolume === 'number' ? parsed.sfxVolume : DEFAULT_SAVE.sfxVolume,
      seenStories: parsed.seenStories && typeof parsed.seenStories === 'object' ? parsed.seenStories : {},
      xp: typeof parsed.xp === 'number' && parsed.xp >= 0 ? parsed.xp : 0,
      level: typeof parsed.level === 'number' && parsed.level >= 1 ? Math.floor(parsed.level) : 1,
      shards: typeof parsed.shards === 'number' && parsed.shards >= 0 ? Math.floor(parsed.shards) : DEFAULT_SAVE.shards,
      unlockedTalents: Array.isArray(parsed.unlockedTalents)
        ? (parsed.unlockedTalents.filter((t): t is TalentId => typeof t === 'string') as TalentId[])
        : [],
    };
  } catch {
    return { ...DEFAULT_SAVE, levelProgress: {}, seenStories: {}, unlockedTalents: [] };
  }
}

export function persistSave(save: SaveData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors
  }
}

export function grantRunRewards(
  save: SaveData,
  xpGain: number,
  shardGain: number,
): { leveledUp: boolean; levelsGained: number; newLevel: number } {
  save.xp += Math.max(0, Math.round(xpGain));
  save.shards += Math.max(0, Math.round(shardGain));
  let levelsGained = 0;
  while (save.xp >= xpForNextLevel(save.level)) {
    save.xp -= xpForNextLevel(save.level);
    save.level += 1;
    levelsGained += 1;
  }
  persistSave(save);
  return {
    leveledUp: levelsGained > 0,
    levelsGained,
    newLevel: save.level,
  };
}

export function recordCampaignComplete(save: SaveData, levelId: string, levelIndex: number, stats: RunStats): SaveData {
  const prev = save.levelProgress[levelId];
  save.levelProgress[levelId] = {
    completed: true,
    bestTime: prev?.bestTime != null ? Math.min(prev.bestTime, stats.elapsedTime) : stats.elapsedTime,
    minPulses: prev?.minPulses != null ? Math.min(prev.minPulses, stats.pulsesFired) : stats.pulsesFired,
  };
  save.unlockedLevel = Math.max(save.unlockedLevel, Math.min(CAMPAIGN_LEVEL_COUNT, levelIndex + 1));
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
