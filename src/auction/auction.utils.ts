import { randomInt } from 'crypto';
import {
  DEFAULT_ROOM_SETTINGS,
  DIFFICULTY_CONFIG,
  ROOM_LIMITS,
} from './auction.seed';
import {
  AuctionFranchise,
  AuctionSettingsInput,
  CpuDifficulty,
  RoomTeamInput,
} from './auction.types';

export function roundMoney(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function formatCr(value: number): string {
  return `₹${roundMoney(value).toFixed(2)} Cr`;
}

export function generateRoomCode(): string {
  return `BID-${randomInt(1000, 10000)}`;
}

export function normalizeRoomCode(value: string | undefined | null): string {
  const raw = String(value || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');

  if (!raw) return '';
  if (/^\d{4}$/.test(raw)) return `BID-${raw}`;
  if (/^BID\d{4}$/.test(raw)) return raw.replace('BID', 'BID-');
  return raw.slice(0, 12);
}

export function maxBidForTeam(
  purse: number,
  playerCount: number,
  squadSize: number,
): number {
  const slotsLeft = Math.max(1, squadSize - playerCount);
  return Math.max(0, roundMoney(purse - (slotsLeft - 1) * 0.75));
}

export function nextBidAmount(currentBid: number): number {
  if (currentBid < 1) return roundMoney(currentBid + 0.1);
  if (currentBid < 3) return roundMoney(currentBid + 0.25);
  if (currentBid < 6) return roundMoney(currentBid + 0.5);
  if (currentBid < 10) return roundMoney(currentBid + 0.75);
  return roundMoney(currentBid + 1);
}

export function cpuMaxPrice(
  basePrice: number,
  tier: string,
  aggression: number,
  difficulty: CpuDifficulty,
): number {
  const config = DIFFICULTY_CONFIG[difficulty] || DIFFICULTY_CONFIG.sharp;
  const tierMultiplier =
    tier === 'Marquee' ? 1.25 : tier === 'Overseas' ? 1.08 : 1;
  return roundMoney(
    basePrice *
      (3 + aggression * 4.8) *
      config.multiplier *
      tierMultiplier,
  );
}

export function resolveDifficulty(value: string | undefined): CpuDifficulty {
  const normalized = String(value || '').toLowerCase();
  if (
    normalized === 'casual' ||
    normalized === 'sharp' ||
    normalized === 'ruthless'
  ) {
    return normalized;
  }
  return DEFAULT_ROOM_SETTINGS.cpuDifficulty;
}

export function normalizeRoomName(value: string | undefined): string {
  const name = String(value || '').trim().replace(/\s+/g, ' ');
  if (!name) return 'Friday Night Cricket';
  return name.slice(0, 80);
}

export function normalizeSettings(input: AuctionSettingsInput = {}) {
  const startingPurse = Number(
    input.startingPurse ?? DEFAULT_ROOM_SETTINGS.startingPurse,
  );
  const squadSize = Number(input.squadSize ?? DEFAULT_ROOM_SETTINGS.squadSize);
  const bidTimer = Number(input.bidTimer ?? DEFAULT_ROOM_SETTINGS.bidTimer);
  const maxTeams = Number(input.maxTeams ?? DEFAULT_ROOM_SETTINGS.maxTeams);
  const cpuDifficulty = resolveDifficulty(
    input.cpuDifficulty ?? DEFAULT_ROOM_SETTINGS.cpuDifficulty,
  );

  assertRange('startingPurse', startingPurse, ROOM_LIMITS.startingPurse);
  assertRange('squadSize', squadSize, ROOM_LIMITS.squadSize, true);
  assertRange('bidTimer', bidTimer, ROOM_LIMITS.bidTimer, true);
  assertRange('maxTeams', maxTeams, ROOM_LIMITS.maxTeams, true);

  return {
    startingPurse: roundMoney(startingPurse),
    squadSize: Math.round(squadSize),
    bidTimer: Math.round(bidTimer),
    maxTeams: Math.round(maxTeams),
    cpuDifficulty,
    fillCpu: true,
  };
}

function assertRange(
  field: string,
  value: number,
  range: { min: number; max: number },
  integer = false,
) {
  if (!Number.isFinite(value) || value < range.min || value > range.max) {
    throw new Error(
      `${field} must be between ${range.min} and ${range.max}`,
    );
  }
  if (integer && !Number.isInteger(value)) {
    throw new Error(`${field} must be a whole number`);
  }
}

export function pickAvailableFranchise(
  franchises: AuctionFranchise[],
  usedShortCodes: Iterable<string>,
  requested?: RoomTeamInput,
): AuctionFranchise {
  const used = new Set(
    Array.from(usedShortCodes, (shortCode) => String(shortCode).toUpperCase()),
  );

  const requestedCode = String(
    requested?.shortCode || requested?.name || '',
  ).toUpperCase();
  const requestedMatch = franchises.find(
    (franchise) =>
      franchise.shortCode.toUpperCase() === requestedCode ||
      franchise.name.toUpperCase() === requestedCode ||
      franchise.id.toUpperCase() === requestedCode,
  );

  if (requestedMatch && !used.has(requestedMatch.shortCode.toUpperCase())) {
    return requestedMatch;
  }

  const free = franchises.find(
    (franchise) => !used.has(franchise.shortCode.toUpperCase()),
  );
  if (!free) {
    throw new Error('This room has no franchises left');
  }
  return free;
}

export function normalizeAmount(value: unknown): number {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return 0;
  return roundMoney(Math.max(0, amount));
}

export function isUuidLike(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}
