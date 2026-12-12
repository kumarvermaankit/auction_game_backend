import {
  PlayerDepartment,
  PlayerStat,
  SquadRequirements,
} from './auction.types';

const DEPARTMENT_POOL: PlayerDepartment[] = ['bat', 'bowl', 'all'];

/**
 * The auction uses three squad departments:
 * - bat: batters and wicket-keepers
 * - bowl: pacers and spinners
 * - all: all-rounders
 *
 * Wicket-keepers are tracked through the player's role but count as batters
 * for squad composition, which keeps the required minimums achievable with
 * the seeded player pool.
 */
export function departmentForPlayer(
  player: { roleGroup: string; role?: string },
): PlayerDepartment {
  if (player.roleGroup === 'all') return 'all';
  if (player.roleGroup === 'pace' || player.roleGroup === 'spin') {
    return 'bowl';
  }
  return 'bat';
}

function statValue(stats: PlayerStat[] | undefined, label: string): number {
  const entry = (stats || []).find(
    ([key]) => String(key).trim().toLowerCase() === label.toLowerCase(),
  );
  if (!entry) return 0;
  const parsed = Number.parseFloat(String(entry[1]).replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

function bestBowlingWickets(stats: PlayerStat[] | undefined): number {
  const entry = (stats || []).find(
    ([key]) => String(key).trim().toLowerCase() === 'best',
  );
  if (!entry) return 0;
  const wickets = String(entry[1]).split('/')[0].replace(/[^0-9.]/g, '');
  const parsed = Number.parseFloat(wickets);
  return Number.isFinite(parsed) ? parsed : 0;
}

function tierBonus(tier: string | undefined): number {
  const normalized = String(tier || '').toLowerCase();
  if (normalized.includes('marquee')) return 14;
  if (normalized.includes('overseas')) return 12;
  if (normalized.includes('capped')) return 10;
  return 6;
}

/**
 * Converts a player's seeded caliber into a stable integer rating.
 *
 * The rating blends batting volume/quality, bowling volume/economy, tier and
 * base price. It is deterministic, so the same player is always worth the same
 * points across rooms and auctions.
 */
export function calculatePlayerPoints(player: {
  role?: string;
  roleGroup: string;
  tier?: string;
  basePrice?: number;
  stats?: PlayerStat[];
}): number {
  const stats = player.stats || [];
  const matches = statValue(stats, 'Matches');
  const runs = statValue(stats, 'Runs');
  const strikeRate = statValue(stats, 'Strike rate');
  const average = statValue(stats, 'Average');
  const wickets = statValue(stats, 'Wickets');
  const economy = statValue(stats, 'Economy');
  const best = bestBowlingWickets(stats);

  const batting =
    runs / 90 +
    Math.max(0, strikeRate - 120) / 4 +
    average * 0.35 +
    matches * 0.04;
  const bowling =
    wickets * 0.28 +
    Math.max(0, 9 - economy) * 2.5 +
    best * 1.5 +
    matches * 0.03;

  const department = departmentForPlayer(player);
  let score = batting;
  if (department === 'bowl') {
    score = bowling;
  } else if (department === 'all') {
    score = (batting + bowling) * 0.8;
  }

  // A keeper's glove work does not appear in the batting stats above.
  if (department === 'bat' && /wk|keeper/i.test(String(player.role || ''))) {
    score += 6;
  }

  const baseBonus = Math.min(6, Math.max(0, Number(player.basePrice) || 0) * 2);
  return Math.max(1, Math.round(score + tierBonus(player.tier) + baseBonus));
}

/**
 * Minimum department numbers for a squad of `playerCount` players.
 *
 * The split is 40% batters, 40% bowlers and 20% all-rounders, rounded down,
 * with one batter and one bowler required from two players upward, and one
 * all-rounder from three players upward. The total never exceeds the squad.
 */
export function squadRequirements(playerCount: number): SquadRequirements {
  const count = Math.max(0, Math.floor(playerCount));
  if (count <= 1) {
    return { bat: 0, bowl: 0, all: 0 };
  }

  let all = count >= 3 ? Math.max(1, Math.floor(count * 0.2)) : 0;
  let bat = Math.max(1, Math.floor(count * 0.4));
  let bowl = Math.max(1, Math.floor(count * 0.4));

  while (bat + bowl + all > count) {
    if (all > 0) {
      all -= 1;
    } else if (bat >= bowl && bat > 1) {
      bat -= 1;
    } else if (bowl > 1) {
      bowl -= 1;
    } else {
      break;
    }
  }

  return { bat, bowl, all };
}

export function emptyDepartmentCounts(): Record<PlayerDepartment, number> {
  return { bat: 0, bowl: 0, all: 0 };
}

export function countDepartments(
  players: Array<{ department: PlayerDepartment }>,
): Record<PlayerDepartment, number> {
  const counts = emptyDepartmentCounts();
  players.forEach((player) => {
    if (DEPARTMENT_POOL.includes(player.department)) {
      counts[player.department] += 1;
    }
  });
  return counts;
}

export function meetsRequirements(
  counts: Record<PlayerDepartment, number>,
  requirements: SquadRequirements,
): boolean {
  return (
    counts.bat >= requirements.bat &&
    counts.bowl >= requirements.bowl &&
    counts.all >= requirements.all
  );
}

/**
 * True when the remaining squad slots are enough to fill every outstanding
 * department minimum. Used by CPU teams so they cannot paint themselves into a
 * corner by buying one department exclusively.
 */
export function canMeetRequirements(
  counts: Record<PlayerDepartment, number>,
  requirements: SquadRequirements,
  slotsLeft: number,
): boolean {
  const missing =
    Math.max(0, requirements.bat - counts.bat) +
    Math.max(0, requirements.bowl - counts.bowl) +
    Math.max(0, requirements.all - counts.all);
  return missing <= Math.max(0, slotsLeft);
}

/**
 * A team's counted points. Points from every player only count when the squad
 * satisfies its department minimums.
 */
export function teamPoints(
  squad: Array<{ points: number }>,
  compositionMet: boolean,
): number {
  if (!compositionMet) return 0;
  return squad.reduce(
    (total, player) => total + (Number(player.points) || 0),
    0,
  );
}

export function totalPoints(squad: Array<{ points: number }>): number {
  return squad.reduce(
    (total, player) => total + (Number(player.points) || 0),
    0,
  );
}
