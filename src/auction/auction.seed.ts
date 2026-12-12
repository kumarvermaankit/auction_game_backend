import { CpuDifficulty, PlayerRoleGroup } from './auction.types';

/**
 * The real IPL 2027 dataset contains 10 franchises. Room limits use this value
 * so a room can never ask for more teams than the database can supply.
 */
export const IPL_FRANCHISE_COUNT = 10;

export const DIFFICULTY_CONFIG: Record<
  CpuDifficulty,
  { aggression: number; multiplier: number }
> = {
  casual: { aggression: 0.48, multiplier: 0.8 },
  sharp: { aggression: 0.7, multiplier: 1 },
  ruthless: { aggression: 0.92, multiplier: 1.18 },
};

export const DEFAULT_ROOM_SETTINGS = {
  startingPurse: 100,
  squadSize: 11,
  bidTimer: 12,
  maxTeams: IPL_FRANCHISE_COUNT,
  cpuDifficulty: 'sharp' as CpuDifficulty,
  fillCpu: true,
};

export const ROOM_LIMITS = {
  startingPurse: { min: 10, max: 500 },
  squadSize: { min: 5, max: 15 },
  bidTimer: { min: 5, max: 30 },
  maxTeams: { min: 2, max: IPL_FRANCHISE_COUNT },
};

export const ROLE_ICON: Record<PlayerRoleGroup, string> = {
  bat: 'icon-bat',
  all: 'icon-sparkles',
  pace: 'icon-ball',
  spin: 'icon-ball',
};
