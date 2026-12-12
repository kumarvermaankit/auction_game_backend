import { IplPlayer } from '../entities/ipl-player.entity';
import { IplTeam } from '../entities/ipl-team.entity';
import {
  AuctionFranchise,
  PlayerRoleGroup,
  PlayerStat,
  SeedPlayer,
} from './auction.types';

/**
 * The real dataset has no reserve price for most uncapped players. The auction
 * still needs a positive opening bid, so those players enter at the IPL-style
 * minimum base price of 20 lakh (0.20 Cr).
 */
export const DEFAULT_BASE_PRICE_CR = 0.2;

/**
 * The dataset only carries team names and purse data. These presentation
 * values keep the existing auction UI looking like the real franchises without
 * adding fictional teams or players to the database.
 */
export const FRANCHISE_STYLES: Record<
  string,
  { color: string; crest: string; aggression: number }
> = {
  CSK: { color: '#ffc72c', crest: 'C', aggression: 0.72 },
  DC: { color: '#17449b', crest: 'D', aggression: 0.9 },
  GT: { color: '#1b2133', crest: 'G', aggression: 0.8 },
  KKR: { color: '#3a225d', crest: 'K', aggression: 0.68 },
  LSG: { color: '#0057a8', crest: 'L', aggression: 0.74 },
  MI: { color: '#004ba0', crest: 'M', aggression: 0.82 },
  PBKS: { color: '#d71920', crest: 'P', aggression: 0.77 },
  RCB: { color: '#d5152e', crest: 'R', aggression: 0.85 },
  RR: { color: '#ea1a8c', crest: 'R', aggression: 0.63 },
  SRH: { color: '#f26522', crest: 'S', aggression: 0.8 },
};

const COUNTRY_FLAGS: Record<string, string> = {
  afghanistan: '🇦🇫',
  australia: '🇦🇺',
  bangladesh: '🇧🇩',
  canada: '🇨🇦',
  england: '🏴',
  india: '🇮🇳',
  ireland: '🇮🇪',
  namibia: '🇳🇦',
  nepal: '🇳🇵',
  netherlands: '🇳🇱',
  'new zealand': '🇳🇿',
  oman: '🇴🇲',
  pakistan: '🇵🇰',
  scotland: '🏴',
  'south africa': '🇿🇦',
  'sri lanka': '🇱🇰',
  uae: '🇦🇪',
  'united arab emirates': '🇦🇪',
  usa: '🇺🇸',
  'united states': '🇺🇸',
  'west indies': '🌴',
  zimbabwe: '🇿🇼',
};

const ROLE_LABELS: Record<string, string> = {
  BATTER: 'Batter',
  BOWLER: 'Bowler',
  'ALL-ROUNDER': 'All-rounder',
  WICKETKEEPER: 'WK-Batter',
};

const HAND_LABELS: Record<string, string> = {
  rhb: 'Right-hand bat',
  lhb: 'Left-hand bat',
  'right handed': 'Right-hand bat',
  'left handed': 'Left-hand bat',
  'right-hand': 'Right-hand bat',
  'left-hand': 'Left-hand bat',
};

const UNKNOWN_VALUES = new Set([
  '',
  'not_verified',
  'unavailable',
  'unknown',
  'null',
]);

function clean(value: string | null | undefined): string | null {
  const text = String(value ?? '').trim();
  if (!text || UNKNOWN_VALUES.has(text.toLowerCase())) return null;
  return text;
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function formatPoints(value: number | null | undefined): string {
  const points = Number(value);
  return Number.isFinite(points) ? points.toFixed(2) : '0.00';
}

export function displayRole(role: string): string {
  const key = String(role || '').toUpperCase();
  return ROLE_LABELS[key] || key.replace(/_/g, ' ').toLowerCase() || 'Player';
}

export function buildInitials(name: string): string {
  const parts = String(name || '')
    .replace(/[^A-Za-z\s'-]/g, ' ')
    .split(/[\s'-]+/)
    .filter(Boolean);

  if (parts.length === 0) return 'PL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function roleGroupForPlayer(player: {
  role: string;
  bowlingStyle?: string | null;
}): PlayerRoleGroup {
  const role = String(player.role || '').toUpperCase();
  if (role === 'ALL-ROUNDER') return 'all';
  if (role === 'BATTER' || role === 'WICKETKEEPER') return 'bat';

  const style = String(player.bowlingStyle || '').toLowerCase();
  if (/spin|break|orthodox|wrist|slow/.test(style)) return 'spin';
  return 'pace';
}

export function basePriceForPlayer(player: {
  reservePriceInrLakh?: number | null;
}): number {
  const lakh = Number(player.reservePriceInrLakh);
  if (Number.isFinite(lakh) && lakh > 0) return round2(lakh / 100);
  return DEFAULT_BASE_PRICE_CR;
}

export function tierForPlayer(player: {
  cappedStatus?: string | null;
  playerType?: string | null;
}): string {
  const status = String(player.cappedStatus || '').toLowerCase();
  if (status.includes('uncapped')) return 'Uncapped';
  if (status.includes('capped')) return 'Capped';
  if (String(player.playerType || '').toLowerCase() === 'overseas') {
    return 'Overseas';
  }
  return 'Uncapped';
}

export function flagForCountry(country: string | null | undefined): string {
  const key = String(country || '').trim().toLowerCase();
  return COUNTRY_FLAGS[key] || '';
}

export function handForPlayer(hand: string | null | undefined): string {
  const key = String(hand || '').trim().toLowerCase();
  return HAND_LABELS[key] || (clean(hand) ? String(hand) : 'Unknown');
}

function friendlyBowlingStyle(style: string): string {
  return style
    .replace(/^RIGHT\s+ARM\s+/i, 'Right-arm ')
    .replace(/^LEFT\s+ARM\s+/i, 'Left-arm ')
    .replace(/\bFast\b/i, 'fast')
    .replace(/\bMedium\b/i, 'medium')
    .replace(/\bOffbreak\b/i, 'offbreak')
    .replace(/\bLegbreak\b/i, 'legbreak')
    .replace(/\bOrthodox\b/i, 'orthodox');
}

export function styleForPlayer(player: {
  role?: string;
  bowlingStyle?: string | null;
  battingOrderRole?: string | null;
  typicalBattingPosition?: number | null;
}): string {
  const bowling = clean(player.bowlingStyle);
  if (bowling) return friendlyBowlingStyle(bowling).slice(0, 60);

  const orderRole = clean(player.battingOrderRole);
  if (orderRole && !/no ipl batting position/i.test(orderRole)) {
    return orderRole.slice(0, 60);
  }

  const position = Number(player.typicalBattingPosition);
  if (Number.isFinite(position) && position > 0) {
    return `Batting position ${position}`;
  }
  return '';
}

export function noteForPlayer(player: {
  setCode?: string | null;
  cappedStatus?: string | null;
  listSerial?: number | null;
}): string {
  const bits: string[] = [];
  if (player.setCode) bits.push(`Set ${player.setCode}`);
  if (player.cappedStatus) {
    bits.push(
      /uncapped/i.test(player.cappedStatus) ? 'Uncapped' : 'Capped',
    );
  }
  if (player.listSerial !== null && player.listSerial !== undefined) {
    bits.push(`#${player.listSerial}`);
  }
  return bits.join(' · ').slice(0, 120);
}

export function statsForPlayer(
  player: Pick<
    IplPlayer,
    | 'points'
    | 'role'
    | 'setCode'
    | 'reservePriceInrLakh'
    | 'recentIpl20242026'
    | 'iplCareer'
    | 'international'
    | 'internationalFormat'
    | 'domesticT20'
  >,
): PlayerStat[] {
  const stats: PlayerStat[] = [
    ['Points', formatPoints(player.points)],
    ['Role', displayRole(player.role)],
  ];

  if (player.setCode) stats.push(['Set', player.setCode]);

  const reserve = Number(player.reservePriceInrLakh);
  if (Number.isFinite(reserve) && reserve > 0) {
    stats.push(['Reserve', `₹${round2(reserve / 100).toFixed(2)} Cr`]);
  }

  if (Number(player.recentIpl20242026) > 0) {
    stats.push(['Recent IPL', formatPoints(player.recentIpl20242026)]);
  }
  if (Number(player.iplCareer) > 0) {
    stats.push(['IPL career', formatPoints(player.iplCareer)]);
  }
  if (Number(player.international) > 0) {
    const format = clean(player.internationalFormat);
    stats.push([
      'International',
      format
        ? `${formatPoints(player.international)} (${format})`
        : formatPoints(player.international),
    ]);
  }
  if (Number(player.domesticT20) > 0) {
    stats.push(['Domestic T20', formatPoints(player.domesticT20)]);
  }

  return stats.slice(0, 6);
}

/**
 * Converts a stored real player into the auction lot shape. The dataset points
 * are used verbatim; they are not recalculated from the old fictional stats.
 */
export function mapIplPlayerToSeedPlayer(player: IplPlayer): SeedPlayer {
  return {
    name: player.name,
    initials: buildInitials(player.name),
    shirtNumber: '',
    role: displayRole(player.role),
    roleGroup: roleGroupForPlayer(player),
    country: player.country || 'Unknown',
    flag: flagForCountry(player.country),
    age: 0,
    hand: handForPlayer(player.battingHand),
    style: styleForPlayer(player),
    basePrice: basePriceForPlayer(player),
    tier: tierForPlayer(player),
    note: noteForPlayer(player),
    stats: statsForPlayer(player),
    points: Number(player.points) || 0,
  };
}

export function mapIplTeamToFranchise(team: IplTeam): AuctionFranchise {
  const style = FRANCHISE_STYLES[team.code] || {
    color: '#647188',
    crest: team.code.slice(0, 1).toUpperCase(),
    aggression: 0.75,
  };
  return {
    id: team.code.toLowerCase(),
    name: team.teamName,
    shortCode: team.code,
    color: style.color,
    crest: style.crest,
    aggression: style.aggression,
    purseRemainingCr: Number(team.purseRemainingCr) || 0,
    purseSpentOrCommittedCr: Number(team.purseSpentOrCommittedCr) || 0,
  };
}
