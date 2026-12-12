import {
  cpuMaxPrice,
  generateRoomCode,
  maxBidForTeam,
  nextBidAmount,
  normalizeAmount,
  normalizeRoomCode,
  normalizeSettings,
  pickAvailableFranchise,
  resolveDifficulty,
  roundMoney,
} from './auction.utils';
import { AuctionFranchise } from './auction.types';
import { DEFAULT_ROOM_SETTINGS, IPL_FRANCHISE_COUNT } from './auction.seed';

const FRANCHISES: AuctionFranchise[] = [
  'CSK',
  'DC',
  'GT',
  'KKR',
  'LSG',
  'MI',
  'PBKS',
  'RCB',
  'RR',
  'SRH',
].map((shortCode, index) => ({
  id: shortCode.toLowerCase(),
  name: `${shortCode} Team`,
  shortCode,
  color: '#647188',
  crest: shortCode.slice(0, 1),
  aggression: 0.6 + index * 0.01,
  purseRemainingCr: 50,
  purseSpentOrCommittedCr: 0,
}));

describe('auction.utils', () => {
  describe('money', () => {
    it('rounds to two decimals without floating point drift', () => {
      expect(roundMoney(1.005)).toBe(1.01);
      expect(roundMoney(92.499999)).toBe(92.5);
      expect(normalizeAmount('2.345')).toBe(2.35);
      expect(normalizeAmount('not-a-number')).toBe(0);
      expect(normalizeAmount(-10)).toBe(0);
    });

    it('reserves a minimum purse for the remaining squad slots', () => {
      expect(maxBidForTeam(100, 0, 11)).toBe(92.5);
      expect(maxBidForTeam(100, 10, 11)).toBe(100);
      expect(maxBidForTeam(3, 0, 11)).toBe(0);
    });

    it('uses the same ladder as the UI bid controls', () => {
      expect(nextBidAmount(0.9)).toBe(1);
      expect(nextBidAmount(2)).toBe(2.25);
      expect(nextBidAmount(5)).toBe(5.5);
      expect(nextBidAmount(9)).toBe(9.75);
      expect(nextBidAmount(10)).toBe(11);
    });
  });

  describe('room codes', () => {
    it('generates BID-prefixed room codes', () => {
      expect(generateRoomCode()).toMatch(/^BID-\d{4}$/);
    });

    it('normalises the shapes players actually type', () => {
      expect(normalizeRoomCode('1234')).toBe('BID-1234');
      expect(normalizeRoomCode('bid1234')).toBe('BID-1234');
      expect(normalizeRoomCode(' bid-1234 ')).toBe('BID-1234');
      expect(normalizeRoomCode('')).toBe('');
    });
  });

  describe('settings', () => {
    it('applies defaults and clamps valid values', () => {
      const settings = normalizeSettings({});
      expect(settings.startingPurse).toBe(100);
      expect(settings.squadSize).toBe(11);
      expect(settings.bidTimer).toBe(12);
      expect(settings.cpuDifficulty).toBe('sharp');
      expect(settings.maxTeams).toBe(IPL_FRANCHISE_COUNT);
    });

    it('rejects values outside the supported range', () => {
      expect(() => normalizeSettings({ startingPurse: 5 })).toThrow(
        /startingPurse/,
      );
      expect(() => normalizeSettings({ bidTimer: 2 })).toThrow(/bidTimer/);
      expect(() => normalizeSettings({ squadSize: 11.5 })).toThrow(
        /whole number/,
      );
    });

    it('falls back to sharp for unknown difficulties', () => {
      expect(resolveDifficulty('ruthless')).toBe('ruthless');
      expect(resolveDifficulty('nonsense')).toBe('sharp');
      expect(resolveDifficulty(undefined)).toBe('sharp');
    });
  });

  describe('franchises', () => {
    it('uses the requested franchise when it is free', () => {
      const franchise = pickAvailableFranchise(FRANCHISES, [], { shortCode: 'CSK' });
      expect(franchise.shortCode).toBe('CSK');
    });

    it('falls back to the first free franchise when the request is taken', () => {
      const franchise = pickAvailableFranchise(FRANCHISES, ['CSK'], { shortCode: 'CSK' });
      expect(franchise.shortCode).toBe('DC');
    });

    it('throws once every franchise is taken', () => {
      const allCodes = FRANCHISES.map((franchise) => franchise.shortCode);
      expect(IPL_FRANCHISE_COUNT).toBe(10);
      expect(() => pickAvailableFranchise(FRANCHISES, allCodes)).toThrow(/no franchises/);
    });
  });

  describe('cpu valuation', () => {
    it('prices marquee players higher than uncapped players', () => {
      const marquee = cpuMaxPrice(2, 'Marquee', 0.8, 'sharp');
      const uncapped = cpuMaxPrice(2, 'Uncapped', 0.8, 'sharp');
      expect(marquee).toBeGreaterThan(uncapped);
    });

    it('prices more aggressively on ruthless difficulty', () => {
      expect(cpuMaxPrice(2, 'Capped', 0.8, 'ruthless')).toBeGreaterThan(
        cpuMaxPrice(2, 'Capped', 0.8, 'casual'),
      );
    });
  });
});
