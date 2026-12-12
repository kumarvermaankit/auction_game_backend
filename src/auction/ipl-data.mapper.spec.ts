import { IplPlayer } from '../entities/ipl-player.entity';
import {
  basePriceForPlayer,
  mapIplPlayerToSeedPlayer,
  mapIplTeamToFranchise,
  roleGroupForPlayer,
} from './ipl-data.mapper';
import { IplTeam } from '../entities/ipl-team.entity';

describe('IPL data mapping', () => {
  it('uses real points and maps the source fields into an auction lot', () => {
    const player = {
      playerId: 'matheesha-pathirana',
      name: 'Matheesha Pathirana',
      points: 78.72,
      role: 'BOWLER',
      secondaryRoles: [],
      battingHand: 'RHB',
      bowlingStyle: 'RIGHT ARM Fast',
      playerType: 'overseas',
      country: 'Sri Lanka',
      squadStatus: 'auction_shortlist',
      teamCode: null,
      typicalBattingPosition: 9,
      battingPositionMedian: 9,
      battingOrderRole: 'Lower order',
      positionSampleInnings: 9,
      positionSource: 'recent_ipl_2024_2026',
      positionConfidence: 'high',
      listSerial: 25,
      setNumber: 4,
      setCode: 'FA1',
      reservePriceInrLakh: 200,
      cappedStatus: 'Capped',
      recentIpl20242026: 79.7,
      iplCareer: 81.82,
      international: 71.62,
      internationalFormat: 'T20I',
      domesticT20: 0,
      ratingStatus: 'calculated_from_ipl_and_international_data',
      imageUrl: 'https://example.com/player.png',
      imageSourceUrl: 'https://example.com/player',
    } as IplPlayer;

    expect(mapIplPlayerToSeedPlayer(player)).toMatchObject({
      name: 'Matheesha Pathirana',
      role: 'Bowler',
      roleGroup: 'pace',
      country: 'Sri Lanka',
      flag: '🇱🇰',
      hand: 'Right-hand bat',
      style: 'Right-arm fast',
      basePrice: 2,
      tier: 'Capped',
      points: 78.72,
      stats: expect.arrayContaining([
        ['Points', '78.72'],
        ['Set', 'FA1'],
        ['Reserve', '₹2.00 Cr'],
      ]),
    });
  });

  it('assigns the default base price only when reserve price is absent', () => {
    expect(basePriceForPlayer({ reservePriceInrLakh: null })).toBe(0.2);
    expect(basePriceForPlayer({ reservePriceInrLakh: 75 })).toBe(0.75);
  });

  it('classifies bowlers using verified bowling style when available', () => {
    expect(
      roleGroupForPlayer({ role: 'BOWLER', bowlingStyle: 'RIGHT ARM Off Spin' }),
    ).toBe('spin');
    expect(
      roleGroupForPlayer({ role: 'BOWLER', bowlingStyle: 'not_verified' }),
    ).toBe('pace');
    expect(roleGroupForPlayer({ role: 'WICKETKEEPER' })).toBe('bat');
    expect(roleGroupForPlayer({ role: 'ALL-ROUNDER' })).toBe('all');
  });

  it('maps team identities to the real IPL franchises', () => {
    expect(
      mapIplTeamToFranchise({
        code: 'CSK',
        teamName: 'Chennai Super Kings',
        purseRemainingCr: 28.05,
        purseSpentOrCommittedCr: 71.95,
      } as IplTeam),
    ).toMatchObject({
      id: 'csk',
      name: 'Chennai Super Kings',
      shortCode: 'CSK',
      purseRemainingCr: 28.05,
      purseSpentOrCommittedCr: 71.95,
    });
  });
});
