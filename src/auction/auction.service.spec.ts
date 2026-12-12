import { BadRequestException } from '@nestjs/common';
import { AuctionService } from './auction.service';
import { IplDataService } from './ipl-data.service';

type MockRepo = Record<string, jest.Mock>;

function makeRepo(overrides: Partial<MockRepo> = {}): MockRepo {
  return {
    findOne: jest.fn(),
    find: jest.fn().mockResolvedValue([]),
    save: jest.fn(async (entity) => entity),
    insert: jest.fn().mockResolvedValue({ identifiers: [] }),
    create: jest.fn((entity) => entity),
    exists: jest.fn().mockResolvedValue(false),
    delete: jest.fn(),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    ...overrides,
  };
}

interface SetupOptions {
  room?: any;
  team?: any;
  lots?: any[];
  user?: any;
}

function setup(options: SetupOptions = {}) {
  const user = options.user || {
    id: 'user-1',
    name: 'Ankit',
    email: 'ankit@example.com',
  };

  const room = options.room || {
    id: 'room-1',
    code: 'BID-1234',
    name: 'Friday Night Cricket',
    hostId: 'user-1',
    status: 'live',
    startingPurse: 100,
    squadSize: 11,
    bidTimer: 12,
    maxTeams: 10,
    cpuDifficulty: 'sharp',
    fillCpu: false,
    host: user,
    teams: [],
    members: [],
    auction: {
      id: 'auction-1',
      roomId: 'room-1',
      status: 'live',
      phase: 'bidding',
      currentLotIndex: 0,
      totalLots: 2,
      currentBid: 2,
      currentBidderTeamId: null,
      lotEndsAt: new Date(Date.now() + 1000),
      startedAt: new Date(),
      completedAt: null,
      duelState: {
        status: 'open',
        maxParticipants: 2,
        participants: [
          {
            teamId: 'team-1',
            userId: 'user-1',
            teamName: 'Chennai Super Kings',
            isCpu: false,
            status: 'active',
            joinedAt: Date.now(),
          },
          {
            teamId: 'team-2',
            userId: 'user-2',
            teamName: 'Mumbai Indians',
            isCpu: false,
            status: 'pending_response',
            joinedAt: Date.now(),
          },
        ],
        claimTeamId: null,
        claimEndsAt: null,
      },
    },
  };

  const team = options.team || {
    id: 'team-1',
    roomId: 'room-1',
    userId: 'user-1',
    name: 'Chennai Super Kings',
    shortCode: 'CSK',
    color: '#ffc72c',
    crest: 'C',
    isCpu: false,
    purse: 100,
    spent: 0,
    aggression: 1,
    user,
  };

  const lots = options.lots || [
    {
      id: 'lot-1',
      auctionId: 'auction-1',
      lotNumber: 1,
      playerName: 'Matheesha Pathirana',
      initials: 'AR',
      shirtNumber: '07',
      role: 'Batter',
      roleGroup: 'bat',
      country: 'India',
      flag: '🇮🇳',
      age: 27,
      hand: 'Right-hand bat',
      style: 'Top order',
      tier: 'Marquee',
      note: 'The room’s most wanted batter',
      basePrice: 2,
      stats: [],
      status: 'live',
      soldToTeamId: null,
      soldPrice: null,
      soldAt: null,
    },
    {
      id: 'lot-2',
      auctionId: 'auction-1',
      lotNumber: 2,
      playerName: 'Trent Boult',
      initials: 'KK',
      shirtNumber: '18',
      role: 'All-rounder',
      roleGroup: 'all',
      country: 'India',
      flag: '🇮🇳',
      age: 29,
      hand: 'Left-hand bat',
      style: 'Powerplay enforcer',
      tier: 'Marquee',
      note: 'Two skills.',
      basePrice: 2,
      stats: [],
      status: 'pending',
      soldToTeamId: null,
      soldPrice: null,
      soldAt: null,
    },
  ];

  const userRepository = makeRepo({
    findOne: jest.fn().mockResolvedValue(user),
  });
  const roomRepository = makeRepo({
    findOne: jest.fn().mockResolvedValue(room),
  });
  const memberRepository = makeRepo();
  const teamRepository = makeRepo({
    findOne: jest.fn().mockResolvedValue(team),
    find: jest.fn().mockResolvedValue([team]),
  });
  const auctionRepository = makeRepo({
    save: jest.fn(async (entity) => entity),
  });
  const lotRepository = makeRepo({
    find: jest.fn().mockResolvedValue(lots),
    findOne: jest.fn().mockResolvedValue(lots[0]),
    count: jest.fn().mockResolvedValue(0),
  });
  const bidRepository = makeRepo({
    save: jest.fn(async (entity) => ({
      ...entity,
      id: 'bid-1',
      createdAt: new Date(),
    })),
  });
  const iplData = {
    listFranchises: jest.fn().mockResolvedValue([
      {
        id: 'csk',
        name: 'Chennai Super Kings',
        shortCode: 'CSK',
        color: '#ffc72c',
        crest: 'C',
        aggression: 0.72,
        purseRemainingCr: 28.05,
        purseSpentOrCommittedCr: 71.95,
      },
      {
        id: 'dc',
        name: 'Delhi Capitals',
        shortCode: 'DC',
        color: '#17449b',
        crest: 'D',
        aggression: 0.9,
        purseRemainingCr: 39.5,
        purseSpentOrCommittedCr: 60.5,
      },
    ]),
    getAuctionPool: jest.fn().mockResolvedValue([
      {
        playerId: 'real-player-1',
        name: 'Real Player One',
        initials: 'RP',
        shirtNumber: '',
        role: 'Batter',
        roleGroup: 'bat',
        country: 'India',
        flag: '🇮🇳',
        age: 0,
        hand: 'Right-hand bat',
        style: '',
        basePrice: 0.2,
        tier: 'Uncapped',
        note: '',
        stats: [['Points', '48.25']],
        points: 48.25,
      },
      {
        playerId: 'real-player-2',
        name: 'Real Player Two',
        initials: 'RT',
        shirtNumber: '',
        role: 'Bowler',
        roleGroup: 'pace',
        country: 'India',
        flag: '🇮🇳',
        age: 0,
        hand: 'Unknown',
        style: '',
        basePrice: 0.2,
        tier: 'Uncapped',
        note: '',
        stats: [['Points', '32.5']],
        points: 32.5,
      },
    ]),
  };

  const service = new AuctionService(
    userRepository as any,
    roomRepository as any,
    memberRepository as any,
    teamRepository as any,
    auctionRepository as any,
    lotRepository as any,
    bidRepository as any,
    iplData as unknown as IplDataService,
  );

  const broadcaster = jest.fn();
  service.setBroadcaster(broadcaster);

  return {
    service,
    user,
    room,
    team,
    lots,
    userRepository,
    roomRepository,
    memberRepository,
    teamRepository,
    auctionRepository,
    lotRepository,
    bidRepository,
    iplData,
    broadcaster,
  };
}

describe('AuctionService', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('createRoom', () => {
    it('creates a room, host membership, and a user-linked team', async () => {
      const ctx = setup({ room: null as any });
      let savedRoom: any;
      let savedMember: any;
      let savedTeam: any;

      ctx.roomRepository.save.mockImplementation(async (entity) => {
        savedRoom = {
          ...entity,
          id: 'room-1',
          code: entity.code || 'BID-1234',
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        return savedRoom;
      });
      ctx.memberRepository.save.mockImplementation(async (entity) => {
        savedMember = { ...entity, joinedAt: new Date() };
        return savedMember;
      });
      ctx.teamRepository.save.mockImplementation(async (entity) => {
        savedTeam = { ...entity, id: 'team-1' };
        return savedTeam;
      });
      ctx.roomRepository.findOne.mockImplementation(async () => ({
        ...savedRoom,
        host: ctx.user,
        members: [{ ...savedMember, user: ctx.user }],
        teams: [{ ...savedTeam, user: ctx.user }],
        auction: null,
      }));

      const state = await ctx.service.createRoom(ctx.user.id, {
        name: 'Friday Night Cricket',
        settings: { startingPurse: 120, squadSize: 8, bidTimer: 10, maxTeams: 4 },
      });

      expect(savedRoom.hostId).toBe(ctx.user.id);
      expect(savedRoom.code).toMatch(/^BID-\d{4}$/);
      expect(savedRoom.startingPurse).toBe(28.05);
      expect(savedMember).toMatchObject({
        roomId: 'room-1',
        userId: ctx.user.id,
        role: 'host',
      });
      expect(savedTeam).toMatchObject({
        roomId: 'room-1',
        userId: ctx.user.id,
        isCpu: false,
        purse: 28.05,
        spent: 0,
      });
      expect(state.room.id).toBe('room-1');
      expect(state.teams[0]).toMatchObject({
        userId: ctx.user.id,
        playerCount: 0,
      });
      expect(ctx.broadcaster).toHaveBeenCalledWith(
        'room-1',
        'room:created',
        state,
      );
    });
  });

  describe('placeBid', () => {
    it('accepts the opening bid at base price and records the bid', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-01-01T00:00:00Z'));
      const ctx = setup();
      const fakeState = { room: { id: ctx.room.id } } as any;
      jest
        .spyOn(ctx.service as any, 'buildState')
        .mockResolvedValue(fakeState);

      const result = await ctx.service.placeBid(ctx.user.id, {
        code: 'BID-1234',
      });

      expect(result).toBe(fakeState);
      expect(ctx.bidRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          auctionId: 'auction-1',
          lotId: 'lot-1',
          teamId: 'team-1',
          userId: ctx.user.id,
          amount: 2,
        }),
      );
      expect(ctx.room.auction.currentBid).toBe(2);
      expect(ctx.room.auction.currentBidderTeamId).toBe('team-1');
      expect(ctx.broadcaster).toHaveBeenCalledWith(
        ctx.room.id,
        'auction:bid',
        expect.objectContaining({
          bid: expect.objectContaining({ amount: 2, teamId: 'team-1' }),
          auction: expect.objectContaining({
            currentBid: 2,
            currentBidderTeamId: 'team-1',
            phase: 'bidding',
          }),
        }),
      );
    });

    it('gives the opposing duelist a full 10-second response window', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-01-01T00:00:00Z'));
      const ctx = setup();
      jest
        .spyOn(ctx.service as any, 'buildState')
        .mockResolvedValue({ room: { id: ctx.room.id } } as any);

      await ctx.service.placeBid(ctx.user.id, { code: 'BID-1234' });

      expect(ctx.room.auction.lotEndsAt.getTime()).toBe(
        Date.now() + 10000,
      );
    });

    it('resets the opposing duelist response window to 10 seconds', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-01-01T00:00:00Z'));
      const ctx = setup();
      ctx.room.auction.lotEndsAt = new Date(Date.now() + 9000);
      jest
        .spyOn(ctx.service as any, 'buildState')
        .mockResolvedValue({ room: { id: ctx.room.id } } as any);

      await ctx.service.placeBid(ctx.user.id, { code: 'BID-1234' });

      expect(ctx.room.auction.lotEndsAt.getTime()).toBe(
        Date.now() + 10000,
      );
    });

    it('rejects a bid from the team that is already leading', async () => {
      const ctx = setup();
      ctx.room.auction.currentBidderTeamId = 'team-1';

      await expect(
        ctx.service.placeBid(ctx.user.id, { code: 'BID-1234' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(ctx.bidRepository.save).not.toHaveBeenCalled();
    });

    it('rejects a bid that would break the purse', async () => {
      const ctx = setup();
      ctx.team.purse = 10;

      await expect(
        ctx.service.placeBid(ctx.user.id, {
          code: 'BID-1234',
          amount: 3,
        }),
      ).rejects.toThrow(/breaks your purse/);
      expect(ctx.bidRepository.save).not.toHaveBeenCalled();
    });

    it('rejects bids below the next increment', async () => {
      const ctx = setup();
      ctx.room.auction.currentBid = 2;
      ctx.room.auction.currentBidderTeamId = 'team-2';
      ctx.room.auction.duelState.participants[0].status = 'pending_response';

      await expect(
        ctx.service.placeBid(ctx.user.id, {
          code: 'BID-1234',
          amount: 2.1,
        }),
      ).rejects.toThrow(/next valid bid/);
    });
  });

  describe('startAuction', () => {
    it('updates only the room status instead of saving stale relations', async () => {
      const ctx = setup();
      ctx.room.status = 'waiting';
      const secondTeam = { ...ctx.team, id: 'team-2', shortCode: 'CHE' };
      ctx.teamRepository.find.mockResolvedValue([ctx.team, secondTeam]);
      const state = { room: { id: ctx.room.id }, teams: [] } as any;
      jest
        .spyOn(ctx.service as any, 'buildState')
        .mockResolvedValue(state);

      await (ctx.service as any).startAuctionLocked(
        ctx.user.id,
        ctx.room.id,
      );

      expect(ctx.roomRepository.update).toHaveBeenCalledWith(ctx.room.id, {
        status: 'live',
      });
      expect(ctx.roomRepository.save).not.toHaveBeenCalled();
      expect(ctx.broadcaster).toHaveBeenCalledWith(
        ctx.room.id,
        'auction:started',
        state,
      );

      (ctx.service as any).clearRuntimeTimeouts(ctx.room.id);
    });
  });

  describe('completeAuction', () => {
    it('ranks qualified teams by points and crowns the leader', async () => {
      const ctx = setup();
      const unqualified = {
        id: 'team-2',
        compositionMet: false,
        points: 0,
        squadPoints: 150,
        playerCount: 5,
        spent: 20,
        purse: 80,
      };
      const leader = {
        id: 'team-1',
        compositionMet: true,
        points: 120,
        squadPoints: 120,
        playerCount: 5,
        spent: 30,
        purse: 70,
      };
      const runnerUp = {
        id: 'team-3',
        compositionMet: true,
        points: 90,
        squadPoints: 90,
        playerCount: 5,
        spent: 25,
        purse: 75,
      };
      const state = {
        room: { id: ctx.room.id },
        teams: [unqualified, leader, runnerUp],
      } as any;
      jest
        .spyOn(ctx.service as any, 'buildState')
        .mockResolvedValue(state);

      await (ctx.service as any).completeAuction(ctx.room.id);

      const call = ctx.broadcaster.mock.calls.find(
        ([, event]) => event === 'auction:completed',
      );
      expect(call).toBeDefined();
      const payload = call[2] as any;
      expect(payload.standings.map((team) => team.id)).toEqual([
        'team-1',
        'team-3',
        'team-2',
      ]);
      expect(payload.champion.id).toBe('team-1');
      expect(ctx.roomRepository.update).toHaveBeenCalledWith(ctx.room.id, {
        status: 'completed',
      });
    });
  });

  describe('concludeLot', () => {
    it('sells to the leading team and deducts the purse', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-01-01T00:00:00Z'));
      const ctx = setup();
      const state = {
        teams: [{ id: 'team-1' }],
        lots: [{ id: 'lot-1' }],
      } as any;
      jest
        .spyOn(ctx.service as any, 'buildState')
        .mockResolvedValue(state);

      ctx.room.auction.currentBid = 3.5;
      ctx.room.auction.currentBidderTeamId = 'team-1';
      ctx.room.auction.lotEndsAt = new Date(Date.now() + 1000);
      (ctx.service as any).runtimes.set(ctx.room.id, {
        roomId: ctx.room.id,
        auctionId: 'auction-1',
        phase: 'bidding',
        currentLotIndex: 0,
        currentBid: 3.5,
        currentBidderTeamId: 'team-1',
        endsAt: Date.now() + 1000,
        timer: null,
        lastTickAt: 0,
        cpuTimeout: null,
        autoNextTimeout: null,
        concluding: false,
      });

      await (ctx.service as any).concludeLot(ctx.room.id);

      expect(ctx.lots[0].status).toBe('sold');
      expect(ctx.lots[0].soldToTeamId).toBe('team-1');
      expect(ctx.lots[0].soldPrice).toBe(3.5);
      expect(ctx.team.purse).toBe(96.5);
      expect(ctx.team.spent).toBe(3.5);
      expect(ctx.room.auction.phase).toBe('sold');
      expect(ctx.room.auction.lotEndsAt).toBeNull();
      expect(ctx.broadcaster).toHaveBeenCalledWith(
        ctx.room.id,
        'auction:lot-result',
        expect.objectContaining({
          result: 'sold',
          team: expect.objectContaining({
            id: 'team-1',
            name: 'Chennai Super Kings',
            purse: 96.5,
          }),
        }),
      );

      (ctx.service as any).clearRuntimeTimeouts(ctx.room.id);
    });

    it('marks the lot unsold when there were no bids', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-01-01T00:00:00Z'));
      const ctx = setup();
      jest
        .spyOn(ctx.service as any, 'buildState')
        .mockResolvedValue({
          teams: [],
          lots: [{ id: 'lot-1' }],
        } as any);

      ctx.room.auction.currentBidderTeamId = null;
      ctx.room.auction.lotEndsAt = new Date(Date.now() + 1000);
      (ctx.service as any).runtimes.set(ctx.room.id, {
        roomId: ctx.room.id,
        auctionId: 'auction-1',
        phase: 'bidding',
        currentLotIndex: 0,
        currentBid: 2,
        currentBidderTeamId: null,
        endsAt: Date.now() + 1000,
        timer: null,
        lastTickAt: 0,
        cpuTimeout: null,
        autoNextTimeout: null,
        concluding: false,
      });

      await (ctx.service as any).concludeLot(ctx.room.id);

      expect(ctx.lots[0].status).toBe('unsold');
      expect(ctx.lots[0].soldToTeamId).toBeNull();
      expect(ctx.team.purse).toBe(100);
      expect(ctx.room.auction.phase).toBe('unsold');
      expect(ctx.broadcaster).toHaveBeenCalledWith(
        ctx.room.id,
        'auction:lot-result',
        expect.objectContaining({ result: 'unsold', team: null }),
      );

      (ctx.service as any).clearRuntimeTimeouts(ctx.room.id);
    });
  });
});
