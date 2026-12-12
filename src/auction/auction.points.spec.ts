import {
  calculatePlayerPoints,
  canMeetRequirements,
  countDepartments,
  departmentForPlayer,
  emptyDepartmentCounts,
  meetsRequirements,
  squadRequirements,
  teamPoints,
  totalPoints,
} from './auction.points';
describe('auction points', () => {
  describe('player rating', () => {
    it('can still calculate a fallback rating for an unscored legacy lot', () => {
      expect(
        calculatePlayerPoints({
          role: 'Batter',
          roleGroup: 'bat',
          tier: 'Capped',
          basePrice: 1,
          stats: [
            ['Matches', '50'],
            ['Runs', '1,800'],
            ['Strike rate', '140'],
            ['Average', '32'],
          ],
        }),
      ).toBeGreaterThan(0);
    });
  });

  describe('departments', () => {
    it('maps roles to batting, bowling and all-rounder departments', () => {
      expect(departmentForPlayer({ roleGroup: 'bat', role: 'Batter' })).toBe(
        'bat',
      );
      expect(
        departmentForPlayer({ roleGroup: 'bat', role: 'WK-Batter' }),
      ).toBe('bat');
      expect(departmentForPlayer({ roleGroup: 'pace', role: 'Pacer' })).toBe(
        'bowl',
      );
      expect(departmentForPlayer({ roleGroup: 'spin', role: 'Spinner' })).toBe(
        'bowl',
      );
      expect(
        departmentForPlayer({ roleGroup: 'all', role: 'All-rounder' }),
      ).toBe('all');
    });
  });

  describe('squad requirements', () => {
    it('requires no split for a single player', () => {
      expect(squadRequirements(0)).toEqual({ bat: 0, bowl: 0, all: 0 });
      expect(squadRequirements(1)).toEqual({ bat: 0, bowl: 0, all: 0 });
    });

    it('scales minimums with the number of players bought', () => {
      expect(squadRequirements(2)).toEqual({ bat: 1, bowl: 1, all: 0 });
      expect(squadRequirements(3)).toEqual({ bat: 1, bowl: 1, all: 1 });
      expect(squadRequirements(5)).toEqual({ bat: 2, bowl: 2, all: 1 });
      expect(squadRequirements(10)).toEqual({ bat: 4, bowl: 4, all: 2 });
      expect(squadRequirements(11)).toEqual({ bat: 4, bowl: 4, all: 2 });
    });

    it('never asks for more players than the squad has', () => {
      for (let count = 0; count <= 15; count += 1) {
        const requirement = squadRequirements(count);
        expect(
          requirement.bat + requirement.bowl + requirement.all,
        ).toBeLessThanOrEqual(count);
      }
    });
  });

  describe('composition and points', () => {
    const squad = [
      { department: 'bat' as const, points: 90 },
      { department: 'bat' as const, points: 40 },
      { department: 'bowl' as const, points: 80 },
      { department: 'bowl' as const, points: 30 },
      { department: 'all' as const, points: 70 },
    ];

    it('counts department numbers from the squad', () => {
      expect(countDepartments(squad)).toEqual({ bat: 2, bowl: 2, all: 1 });
    });

    it('qualifies a squad that meets its minimums', () => {
      const requirements = squadRequirements(squad.length);
      const counts = countDepartments(squad);
      expect(meetsRequirements(counts, requirements)).toBe(true);
      expect(teamPoints(squad, true)).toBe(310);
      expect(totalPoints(squad)).toBe(310);
    });

    it('awards zero counted points when a department is missing', () => {
      const battingOnly = squad.filter((player) => player.department === 'bat');
      const requirements = squadRequirements(battingOnly.length);
      const counts = countDepartments(battingOnly);
      expect(meetsRequirements(counts, requirements)).toBe(false);
      expect(teamPoints(battingOnly, false)).toBe(0);
    });

    it('knows when the remaining slots can still fill the minimums', () => {
      const counts = emptyDepartmentCounts();
      expect(canMeetRequirements(counts, squadRequirements(5), 4)).toBe(false);
      expect(
        canMeetRequirements({ bat: 2, bowl: 2, all: 1 }, squadRequirements(5), 0),
      ).toBe(true);
      expect(
        canMeetRequirements({ bat: 2, bowl: 1, all: 1 }, squadRequirements(5), 0),
      ).toBe(false);
      expect(
        canMeetRequirements({ bat: 2, bowl: 1, all: 1 }, squadRequirements(5), 1),
      ).toBe(true);
    });
  });
});
