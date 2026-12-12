import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../entities/user.entity';
import { AuctionRoom } from '../entities/auction-room.entity';
import { AuctionRoomMember } from '../entities/auction-room-member.entity';
import { AuctionTeam } from '../entities/auction-team.entity';
import { Auction } from '../entities/auction.entity';
import { AuctionLot } from '../entities/auction-lot.entity';
import { AuctionBid } from '../entities/auction-bid.entity';
import { DIFFICULTY_CONFIG } from './auction.seed';
import { IplDataService } from './ipl-data.service';
import {
  canMeetRequirements,
  departmentForPlayer,
  emptyDepartmentCounts,
  meetsRequirements,
  squadRequirements,
} from './auction.points';
import {
  AuctionBidEvent,
  AuctionBidState,
  AuctionCompletedEvent,
  AuctionDuelParticipant,
  AuctionDuelState,
  AuctionLotResultEvent,
  AuctionLotState,
  AuctionPhase,
  AuctionRoomState,
  AuctionState,
  AuctionTeamState,
  AuctionTimerEvent,
  BidPayload,
  CreateRoomPayload,
  JoinRoomPayload,
  PlayerDepartment,
} from './auction.types';
import {
  cpuMaxPrice,
  generateRoomCode,
  maxBidForTeam,
  nextBidAmount,
  normalizeAmount,
  normalizeRoomCode,
  normalizeRoomName,
  normalizeSettings,
  pickAvailableFranchise,
  roundMoney,
} from './auction.utils';

type AuctionBroadcaster = (
  roomId: string,
  event: string,
  payload: unknown,
) => void;

interface RoomRuntime {
  roomId: string;
  auctionId: string;
  phase: AuctionPhase;
  currentLotIndex: number;
  currentBid: number;
  currentBidderTeamId: string | null;
  endsAt: number | null;
  timer: NodeJS.Timeout | null;
  lastTickAt: number;
  cpuTimeout: NodeJS.Timeout | null;
  autoNextTimeout: NodeJS.Timeout | null;
  concluding: boolean;
  claimEndsAt: number | null;
}

const SOLD_BANNER_MS = 1800;
const BID_REFRESH_MS = 1000;
const LOTS_PAGE_SIZE = 10;
const DUEL_SLOT_CLAIM_MS = 10_000;
const DUEL_RESPONSE_MS = 10_000;
const ACTIVE_DUEL_STATUSES = new Set(['active', 'pending_response']);

@Injectable()
export class AuctionService implements OnModuleDestroy {
  private readonly logger = new Logger(AuctionService.name);
  private readonly runtimes = new Map<string, RoomRuntime>();
  private readonly roomQueues = new Map<string, Promise<unknown>>();
  private broadcaster: AuctionBroadcaster | null = null;

  onModuleDestroy(): void {
    Array.from(this.runtimes.keys()).forEach((roomId) =>
      this.clearRuntimeTimeouts(roomId),
    );
  }

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(AuctionRoom)
    private readonly roomRepository: Repository<AuctionRoom>,
    @InjectRepository(AuctionRoomMember)
    private readonly memberRepository: Repository<AuctionRoomMember>,
    @InjectRepository(AuctionTeam)
    private readonly teamRepository: Repository<AuctionTeam>,
    @InjectRepository(Auction)
    private readonly auctionRepository: Repository<Auction>,
    @InjectRepository(AuctionLot)
    private readonly lotRepository: Repository<AuctionLot>,
    @InjectRepository(AuctionBid)
    private readonly bidRepository: Repository<AuctionBid>,
    private readonly iplData: IplDataService,
  ) {}

  setBroadcaster(broadcaster: AuctionBroadcaster): void {
    this.broadcaster = broadcaster;
  }

  async listFranchises() {
    return this.iplData.listFranchises();
  }

  async createRoom(
    userId: string,
    payload: CreateRoomPayload = {},
  ): Promise<AuctionState> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const settings = normalizeSettings(payload.settings);
    settings.fillCpu = payload.fillCpu ?? true;
    const franchises = await this.iplData.listFranchises();
    const franchise = pickAvailableFranchise(franchises, [], payload.team);
    settings.startingPurse = franchise.purseRemainingCr;
    const code = await this.generateUniqueCode();

    const room = await this.roomRepository.save(
      this.roomRepository.create({
        code,
        name: normalizeRoomName(payload.name),
        hostId: user.id,
        status: 'waiting',
        startingPurse: settings.startingPurse,
        squadSize: settings.squadSize,
        bidTimer: settings.bidTimer,
        maxTeams: settings.maxTeams,
        cpuDifficulty: settings.cpuDifficulty,
        fillCpu: settings.fillCpu,
      }),
    );

    await this.memberRepository.save(
      this.memberRepository.create({
        roomId: room.id,
        userId: user.id,
        role: 'host',
      }),
    );

    await this.teamRepository.save(
      this.teamRepository.create({
        roomId: room.id,
        userId: user.id,
        name: franchise.name,
        shortCode: franchise.shortCode,
        color: franchise.color,
        crest: franchise.crest,
        franchiseCode: franchise.shortCode,
        isCpu: false,
        purse: franchise.purseRemainingCr,
        spent: 0,
        aggression: 1,
      }),
    );

    const state = await this.getStateByRoomId(room.id);
    this.broadcast(room.id, 'room:created', state);
    return state;
  }

  async joinRoom(
    userId: string,
    payload: JoinRoomPayload = {},
  ): Promise<AuctionState> {
    const code = normalizeRoomCode(payload.code);
    if (!code) throw new BadRequestException('Room code is required');

    const room = await this.findRoomByCode(code, true);
    if (!room) throw new NotFoundException('Room not found');

    // Existing members can always reconnect (e.g. opening a shared room URL
    // after a refresh) even while the auction is live or complete.
    const existing = await this.memberRepository.findOne({
      where: { roomId: room.id, userId },
    });
    if (existing) return this.buildState(room);

    if (room.status !== 'waiting') {
      throw new ConflictException(
        room.status === 'live'
          ? 'This auction is already live'
          : 'This auction is already complete',
      );
    }

    if (room.teams.length >= room.maxTeams) {
      throw new ConflictException('This room is full');
    }

    const franchises = await this.iplData.listFranchises();
    const franchise = pickAvailableFranchise(
      franchises,
      room.teams.map((team) => team.shortCode),
      payload.team,
    );

    await this.memberRepository.save(
      this.memberRepository.create({
        roomId: room.id,
        userId,
        role: 'player',
      }),
    );

    await this.teamRepository.save(
      this.teamRepository.create({
        roomId: room.id,
        userId,
        name: franchise.name,
        shortCode: franchise.shortCode,
        color: franchise.color,
        crest: franchise.crest,
        franchiseCode: franchise.shortCode,
        isCpu: false,
        purse: franchise.purseRemainingCr,
        spent: 0,
        aggression: 1,
      }),
    );

    const state = await this.getStateByRoomId(room.id);
    this.broadcast(room.id, 'room:member-joined', state);
    return state;
  }

  async leaveRoom(userId: string, code: string): Promise<void> {
    const room = await this.findRoomByCode(normalizeRoomCode(code), false);
    if (!room) throw new NotFoundException('Room not found');
    if (room.hostId === userId) {
      throw new BadRequestException(
        'The host cannot leave the room. Close it instead.',
      );
    }
    if (room.status === 'live') {
      throw new ConflictException(
        'You cannot leave while the auction is live',
      );
    }
    await this.memberRepository.delete({ roomId: room.id, userId });
    await this.teamRepository.delete({ roomId: room.id, userId });
    this.broadcast(room.id, 'room:member-left', {
      roomId: room.id,
      userId,
    });
  }

  async listRooms() {
    const rooms = await this.roomRepository.find({
      where: { status: 'waiting' },
      relations: ['host', 'teams'],
      order: { createdAt: 'DESC' },
      take: 50,
    });

    return rooms.map((room) => ({
      id: room.id,
      code: room.code,
      name: room.name,
      status: room.status,
      hostId: room.hostId,
      hostName: room.host?.name || 'Host',
      teamCount: room.teams?.length || 0,
      maxTeams: room.maxTeams,
      settings: {
        startingPurse: room.startingPurse,
        squadSize: room.squadSize,
        bidTimer: room.bidTimer,
        maxTeams: room.maxTeams,
        cpuDifficulty: room.cpuDifficulty,
        fillCpu: room.fillCpu,
      },
      createdAt: room.createdAt,
    }));
  }

  async getState(code: string): Promise<AuctionState> {
    const normalized = normalizeRoomCode(code);
    const room = await this.findRoomByCode(normalized, true);
    if (!room) throw new NotFoundException('Room not found');
    return this.buildState(room);
  }

  async getStateByRoomId(roomId: string): Promise<AuctionState> {
    const room = await this.findRoomByRoomId(roomId, true);
    if (!room) throw new NotFoundException('Room not found');
    return this.buildState(room);
  }

  async getUserSquad(userId: string, code?: string) {
    const room = await this.findRoomByCode(normalizeRoomCode(code), true);
    if (!room) throw new NotFoundException('Room not found');
    const team = (room.teams || []).find((item) => item.userId === userId);
    if (!team) throw new ForbiddenException('You do not have a team in this room');
    if (!room.auction) return { teamId: team.id, squad: [] };

    const lots = await this.lotRepository.find({
      where: {
        auctionId: room.auction.id,
        soldToTeamId: team.id,
        status: 'sold',
      },
      order: { lotNumber: 'ASC' },
    });
    return {
      teamId: team.id,
      squad: lots.map((lot) => ({
        lotId: lot.id,
        lotNumber: lot.lotNumber,
        name: lot.playerName,
        initials: lot.initials,
        role: lot.role,
        roleGroup: lot.roleGroup,
        department: departmentForPlayer(lot),
        country: lot.country,
        tier: lot.tier,
        price: lot.soldPrice || 0,
        points: lot.points,
      })),
    };
  }

  async getRoomIdForMember(userId: string, code?: string): Promise<string> {
    const room = await this.findRoomByCode(normalizeRoomCode(code), true);
    if (!room) throw new NotFoundException('Room not found');
    const isMember = (room.members || []).some(
      (member) => member.userId === userId,
    );
    if (!isMember) {
      throw new ForbiddenException('You are not a member of this room');
    }
    return room.id;
  }

  async joinDuel(userId: string, code: string): Promise<AuctionState> {
    const lookup = await this.findRoomByCode(normalizeRoomCode(code), false);
    if (!lookup) throw new NotFoundException('Room not found');
    return this.enqueue(lookup.id, async () => {
      const room = await this.findRoomByRoomId(lookup.id, true);
      const auction = room?.auction;
      if (!room || !auction || auction.phase !== 'bidding') {
        throw new BadRequestException('There is no open bidding duel');
      }
      const team = (room.teams || []).find((item) => item.userId === userId);
      if (!team) throw new ForbiddenException('You do not have a team in this room');

      const duel = this.getDuelState(auction);
      if (duel.participants.length === 0) {
        (room.teams || [])
          .filter((item) => item.isCpu)
          .forEach((cpu) => {
            duel.participants.push({
              teamId: cpu.id,
              userId: null,
              teamName: cpu.name,
              isCpu: true,
              status: 'waiting',
              joinedAt: Date.now() + duel.participants.length,
            });
          });
      }
      let participant = duel.participants.find((item) => item.teamId === team.id);
      if (
        participant &&
        ['active', 'pending_response', 'waiting', 'claiming'].includes(
          participant.status,
        )
      ) {
        return this.getStateByRoomId(room.id);
      }

      const now = Date.now();
      if (participant) {
        participant.status = 'waiting';
        participant.joinedAt = now;
      } else {
        participant = {
          teamId: team.id,
          userId,
          teamName: team.name,
          isCpu: false,
          status: 'waiting',
          joinedAt: now,
        };
        duel.participants.push(participant);
      }

      const seatCount = this.duelSeatCount(duel);
      if (seatCount < 2 && !duel.claimTeamId) {
        participant.status = auction.currentBidderTeamId
          ? 'pending_response'
          : 'active';
        if (auction.currentBidderTeamId) {
          auction.lotEndsAt = new Date(Date.now() + room.bidTimer * 1000);
          const runtime = this.runtimes.get(room.id);
          if (runtime) runtime.endsAt = auction.lotEndsAt.getTime();
        }
      }
      // CPU teams are eligible in the same two-seat duel. They can take an
      // otherwise-open seat automatically; human teams still explicitly claim.
      while (this.duelSeatCount(duel) < 2) {
        const cpu = duel.participants.find(
          (item) => item.isCpu && item.status === 'waiting',
        );
        if (!cpu) break;
        cpu.status = auction.currentBidderTeamId
          ? 'pending_response'
          : 'active';
      }
      duel.status = this.duelStatus(duel);
      await this.persistDuelState(auction);
      this.broadcastDuel(room.id, auction);
      return this.getStateByRoomId(room.id);
    });
  }

  async claimDuelSlot(userId: string, code: string): Promise<AuctionState> {
    const lookup = await this.findRoomByCode(normalizeRoomCode(code), false);
    if (!lookup) throw new NotFoundException('Room not found');
    return this.enqueue(lookup.id, async () => {
      const room = await this.findRoomByRoomId(lookup.id, true);
      const auction = room?.auction;
      if (!room || !auction) throw new NotFoundException('Auction not found');
      const team = (room.teams || []).find((item) => item.userId === userId);
      if (!team) throw new ForbiddenException('You do not have a team in this room');
      const duel = this.getDuelState(auction);
      const participant = duel.participants.find(
        (item) => item.teamId === team.id && item.status === 'claiming',
      );
      if (
        !participant ||
        duel.claimTeamId !== team.id ||
        !duel.claimEndsAt ||
        duel.claimEndsAt < Date.now()
      ) {
        throw new ConflictException('Your duel slot claim has expired');
      }
      participant.status = auction.currentBidderTeamId
        ? 'pending_response'
        : 'active';
      duel.claimTeamId = null;
      duel.claimEndsAt = null;
      duel.status = this.duelStatus(duel);
      auction.lotEndsAt = new Date(Date.now() + room.bidTimer * 1000);
      const runtime = this.runtimes.get(room.id);
      if (runtime) {
        runtime.endsAt = auction.lotEndsAt.getTime();
        runtime.claimEndsAt = null;
      }
      await this.persistDuelState(auction);
      this.broadcastDuel(room.id, auction);
      this.scheduleCpuBid(room.id);
      return this.getStateByRoomId(room.id);
    });
  }

  async exitDuel(userId: string, code: string): Promise<AuctionState> {
    const lookup = await this.findRoomByCode(normalizeRoomCode(code), false);
    if (!lookup) throw new NotFoundException('Room not found');
    return this.enqueue(lookup.id, async () => {
      const room = await this.findRoomByRoomId(lookup.id, true);
      const auction = room?.auction;
      if (!room || !auction) throw new NotFoundException('Auction not found');
      const team = (room.teams || []).find((item) => item.userId === userId);
      if (!team) throw new ForbiddenException('You do not have a team in this room');
      const duel = this.getDuelState(auction);
      const participant = duel.participants.find(
        (item) => item.teamId === team.id,
      );
      if (!participant || participant.status === 'exited') {
        return this.getStateByRoomId(room.id);
      }
      participant.status = 'exited';
      if (duel.claimTeamId === team.id) {
        duel.claimTeamId = null;
        duel.claimEndsAt = null;
        const runtime = this.runtimes.get(room.id);
        if (runtime) runtime.claimEndsAt = null;
      }
      this.offerNextDuelSlot(duel);
      duel.status = this.duelStatus(duel);
      this.applyDuelClaimDeadline(room.id, auction, duel);
      await this.persistDuelState(auction);
      this.broadcastDuel(room.id, auction);
      return this.getStateByRoomId(room.id);
    });
  }

  private getDuelState(auction: Auction): AuctionDuelState {
    if (!auction.duelState) {
      auction.duelState = {
        status:
          auction.phase === 'bidding'
            ? 'open'
            : auction.phase === 'sold'
              ? 'sold'
              : auction.phase === 'unsold'
                ? 'unsold'
                : 'waiting',
        maxParticipants: 2,
        participants: [],
        claimTeamId: null,
        claimEndsAt: null,
        openSlotEndsAt: null,
      };
    }
    if (auction.duelState.claimTeamId) {
      const oldClaimant = auction.duelState.participants.find(
        (participant) =>
          participant.teamId === auction.duelState.claimTeamId &&
          participant.status === 'claiming',
      );
      if (oldClaimant) {
        oldClaimant.status = 'waiting';
        oldClaimant.joinedAt = Date.now();
      }
      auction.duelState.claimTeamId = null;
      auction.duelState.claimEndsAt = null;
    }
    return auction.duelState;
  }

  private duelSeatCount(duel: AuctionDuelState): number {
    return duel.participants.filter((participant) =>
      ACTIVE_DUEL_STATUSES.has(participant.status),
    ).length;
  }

  private duelStatus(duel: AuctionDuelState): AuctionDuelState['status'] {
    if (duel.status === 'sold' || duel.status === 'unsold') return duel.status;
    if (duel.claimTeamId) return 'paused';
    const activeCount = duel.participants.filter((participant) =>
      ACTIVE_DUEL_STATUSES.has(participant.status),
    ).length;
    return activeCount >= 2 ? 'active' : activeCount === 1 ? 'open' : 'waiting';
  }

  private offerNextDuelSlot(duel: AuctionDuelState): void {
    if (this.duelSeatCount(duel) >= 2 || duel.claimTeamId) return;
    const next = duel.participants
      .filter((participant) => participant.status === 'waiting')
      .sort((a, b) => a.joinedAt - b.joinedAt)[0];
    if (!next) return;
    if (next.isCpu) {
      next.status = 'active';
      if (this.duelSeatCount(duel) < 2) this.offerNextDuelSlot(duel);
      return;
    }
    next.status = 'claiming';
    duel.claimTeamId = next.teamId;
    duel.claimEndsAt = Date.now() + DUEL_SLOT_CLAIM_MS;
    duel.status = 'paused';
  }

  private applyDuelClaimDeadline(
    roomId: string,
    auction: Auction,
    duel: AuctionDuelState,
  ): void {
    if (!duel.claimEndsAt) return;
    auction.lotEndsAt = new Date(duel.claimEndsAt);
    const runtime = this.runtimes.get(roomId);
    if (runtime) {
      runtime.endsAt = duel.claimEndsAt;
      runtime.claimEndsAt = duel.claimEndsAt;
    }
  }

  private async persistDuelState(auction: Auction): Promise<void> {
    await this.auctionRepository.update(auction.id, {
      duelState: auction.duelState,
      lotEndsAt: auction.lotEndsAt,
    });
  }

  private broadcastDuel(roomId: string, auction: Auction): void {
    this.broadcast(roomId, 'auction:duel', {
      roomId,
      auctionId: auction.id,
      currentLotIndex: auction.currentLotIndex,
      currentBid: auction.currentBid,
      currentBidderTeamId: auction.currentBidderTeamId,
      lotEndsAt: auction.lotEndsAt,
      duelState: auction.duelState,
      serverTime: new Date().toISOString(),
    });
  }

  async startAuction(
    userId: string,
    code: string,
  ): Promise<AuctionState> {
    const lookup = await this.findRoomByCode(normalizeRoomCode(code), false);
    if (!lookup) throw new NotFoundException('Room not found');
    return this.enqueue(lookup.id, () =>
      this.startAuctionLocked(userId, lookup.id),
    );
  }

  private async startAuctionLocked(
    userId: string,
    roomId: string,
  ): Promise<AuctionState> {
    const startTime = Date.now();
    const timings: Record<string, number> = {};
    let stageTime = startTime;
    const room = await this.findRoomByRoomId(roomId, true);
    if (!room) throw new NotFoundException('Room not found');
    if (room.hostId !== userId) {
      throw new ForbiddenException('Only the host can start the auction');
    }
    if (room.status === 'live' && room.auction) {
      return this.buildState(room);
    }
    if (room.status === 'completed') {
      throw new ConflictException('This auction is already complete');
    }

    if (room.fillCpu) {
      await this.fillCpuTeams(room);
    }
    timings.cpuTeams = Date.now() - stageTime;
    stageTime = Date.now();

    const teams = await this.teamRepository.find({
      where: { roomId: room.id },
      relations: ['user'],
    });
    timings.teams = Date.now() - stageTime;
    stageTime = Date.now();

    if (teams.length < 2) {
      throw new BadRequestException(
        'An auction needs at least two teams. Enable CPU rivals or invite a friend.',
      );
    }

    let auction = room.auction;
    if (!auction) {
      // Snapshot every currently auctionable DB player into this auction's
      // lots. Retained players are intentionally excluded by getAuctionPool().
      const pool = await this.iplData.getAuctionPool();
      timings.pool = Date.now() - stageTime;
      stageTime = Date.now();
      if (pool.length === 0) {
        throw new BadRequestException(
          'The IPL auction pool is empty. Check that the real player dataset is loaded.',
        );
      }

      auction = await this.auctionRepository.save(
        this.auctionRepository.create({
          roomId: room.id,
          status: 'live',
          phase: 'bidding',
          currentLotIndex: 0,
          totalLots: pool.length,
          currentBid: pool[0].basePrice,
          currentBidderTeamId: null,
          lotEndsAt: null,
          startedAt: new Date(),
          duelState: {
            status: 'open',
            maxParticipants: 2,
            participants: [],
            claimTeamId: null,
            claimEndsAt: null,
            openSlotEndsAt: null,
          },
        }),
      );

      const lots = pool.map((player, index) =>
        this.lotRepository.create({
          auctionId: auction.id,
          lotNumber: index + 1,
          playerId: player.playerId,
          playerName: player.name,
          initials: player.initials,
          shirtNumber: player.shirtNumber,
          role: player.role,
          roleGroup: player.roleGroup,
          country: player.country,
          flag: player.flag,
          age: player.age,
          hand: player.hand,
          style: player.style,
          tier: player.tier,
          note: player.note,
          basePrice: player.basePrice,
          points: Number(player.points) || 0,
          stats: player.stats,
          status: index === 0 ? 'live' : 'pending',
        }),
      );
      await this.lotRepository.insert(lots);
      timings.persistLots = Date.now() - stageTime;
      stageTime = Date.now();
    } else {
      timings.pool = 0;
      timings.persistLots = 0;
    }

    room.status = 'live';
    // Use a targeted update: `room` was loaded before CPU teams were inserted,
    // so saving the whole entity would make TypeORM try to detach them.
    await this.roomRepository.update(room.id, { status: 'live' });

    await this.beginLot(auction, room, 0);
    timings.beginLot = Date.now() - stageTime;
    stageTime = Date.now();
    const state = await this.getStateByRoomId(room.id);
    timings.state = Date.now() - stageTime;
    this.logger.log(
      `Auction start ${room.code} completed in ${Date.now() - startTime}ms ${JSON.stringify(timings)}`,
    );
    this.broadcast(room.id, 'auction:started', state);
    return state;
  }

  async placeBid(
    userId: string,
    payload: BidPayload = {},
  ): Promise<AuctionState> {
    const lookup = await this.findRoomByCode(
      normalizeRoomCode(payload.code),
      false,
    );
    if (!lookup) throw new NotFoundException('Room not found');
    return this.placeBidInRoom(userId, payload, lookup.id);
  }

  /**
   * Socket callers already have a membership-validated room id. Queue the bid
   * immediately, without a preliminary DB lookup that could reorder arrivals.
   */
  placeBidInRoom(
    userId: string,
    payload: BidPayload,
    roomId: string,
  ): Promise<AuctionState> {
    return this.enqueue(roomId, () =>
      this.placeBidLocked(userId, payload, roomId),
    );
  }

  private async placeBidLocked(
    userId: string,
    payload: BidPayload,
    roomId: string,
  ): Promise<AuctionState> {
    const room = await this.findRoomByRoomId(roomId, true);
    if (!room) throw new NotFoundException('Room not found');

    const auction = room.auction;
    if (!auction || auction.status !== 'live') {
      throw new BadRequestException('The auction is not live');
    }
    if (auction.phase !== 'bidding') {
      throw new BadRequestException('Bidding is closed for this lot');
    }

    const team = await this.teamRepository.findOne({
      where: { roomId: room.id, userId },
      relations: ['user'],
    });
    if (!team) {
      throw new ForbiddenException('You do not have a team in this room');
    }
    const duel = this.getDuelState(auction);
    let duelParticipant = duel.participants.find(
      (participant) => participant.teamId === team.id,
    );
    if (!duelParticipant) {
      duelParticipant = {
        teamId: team.id,
        userId,
        teamName: team.name,
        isCpu: false,
        status: 'waiting',
        joinedAt: Date.now(),
      };
      duel.participants.push(duelParticipant);
    }
    const isSeated = ACTIVE_DUEL_STATUSES.has(duelParticipant.status);
    const hasVacantSeat = this.duelSeatCount(duel) < 2;
    const ownsOffer =
      duelParticipant.status === 'claiming' &&
      duel.claimTeamId === team.id &&
      Boolean(duel.claimEndsAt && duel.claimEndsAt >= Date.now());
    if (ownsOffer) {
      duelParticipant.status = auction.currentBidderTeamId
        ? 'pending_response'
        : 'active';
      duel.claimTeamId = null;
      duel.claimEndsAt = null;
      const runtime = this.runtimes.get(room.id);
      if (runtime) runtime.claimEndsAt = null;
    } else if (!isSeated && hasVacantSeat) {
      duelParticipant.status = auction.currentBidderTeamId
        ? 'pending_response'
        : 'active';
    } else if (!isSeated && !ownsOffer) {
      throw new ForbiddenException('The duel is full; wait for an open slot');
    }
    if (auction.currentBidderTeamId === team.id) {
      throw new BadRequestException('You are already the leading bidder');
    }
    if (
      auction.currentBidderTeamId &&
      duelParticipant.status !== 'pending_response'
    ) {
      throw new ConflictException(
        'It is the other duel participant’s turn to respond',
      );
    }

    const [currentLot, playerCount] = await Promise.all([
      this.lotRepository.findOne({
        where: {
          auctionId: auction.id,
          lotNumber: auction.currentLotIndex + 1,
        },
      }),
      this.lotRepository.count({
        where: {
          auctionId: auction.id,
          soldToTeamId: team.id,
          status: 'sold',
        },
      }),
    ]);
    if (!currentLot) throw new BadRequestException('There is no live lot');
    if (playerCount >= room.squadSize) {
      throw new BadRequestException('Your squad is full');
    }

    const maxBid = maxBidForTeam(team.purse, playerCount, room.squadSize);
    const noBidYet = !auction.currentBidderTeamId;
    let amount: number;

    if (payload.amount !== undefined) {
      amount = normalizeAmount(payload.amount);
    } else if (payload.increment !== undefined) {
      amount = roundMoney(auction.currentBid + normalizeAmount(payload.increment));
      if (noBidYet) amount = auction.currentBid;
    } else {
      amount = noBidYet
        ? auction.currentBid
        : nextBidAmount(auction.currentBid);
    }

    const minimum = noBidYet
      ? auction.currentBid
      : nextBidAmount(auction.currentBid);

    if (amount < minimum) {
      throw new BadRequestException(
        `The next valid bid is at least ₹${minimum.toFixed(2)} Cr`,
      );
    }
    if (amount > maxBid) {
      throw new BadRequestException(
        `That bid breaks your purse. Your max bid is ₹${maxBid.toFixed(2)} Cr`,
      );
    }

    return this.applyBid(room, auction, currentLot, team, userId, amount);
  }

  async nextLot(userId: string, code: string): Promise<AuctionState> {
    const room = await this.findRoomByCode(normalizeRoomCode(code), true);
    if (!room) throw new NotFoundException('Room not found');
    if (room.hostId !== userId) {
      throw new ForbiddenException('Only the host can move to the next lot');
    }
    return this.advanceLot(room.id);
  }

  async broadcastState(code: string): Promise<AuctionState> {
    const state = await this.getState(code);
    this.broadcast(state.room.id, 'auction:state', state);
    return state;
  }

  private async fillCpuTeams(room: AuctionRoom): Promise<void> {
    const teams = await this.teamRepository.find({
      where: { roomId: room.id },
    });
    const used = teams.map((team) => team.shortCode);
    const franchises = await this.iplData.listFranchises();
    const difficulty =
      DIFFICULTY_CONFIG[room.cpuDifficulty] || DIFFICULTY_CONFIG.sharp;
    const cpuTeams: AuctionTeam[] = [];

    while (used.length < room.maxTeams) {
      if (used.length >= room.maxTeams) break;
      let franchise;
      try {
        franchise = pickAvailableFranchise(franchises, used);
      } catch {
        break;
      }
      used.push(franchise.shortCode);

      cpuTeams.push(
        this.teamRepository.create({
          roomId: room.id,
          userId: null,
          name: franchise.name,
          shortCode: franchise.shortCode,
          color: franchise.color,
          crest: franchise.crest,
          franchiseCode: franchise.shortCode,
          isCpu: true,
          purse: franchise.purseRemainingCr,
          spent: 0,
          aggression: Math.min(
            0.99,
            Math.max(0.32, franchise.aggression * difficulty.aggression + 0.1),
          ),
        }),
      );
    }
    if (cpuTeams.length) await this.teamRepository.insert(cpuTeams);
  }

  private async beginLot(
    auction: Auction,
    room: AuctionRoom,
    index: number,
  ): Promise<void> {
    if (index >= auction.totalLots) {
      await this.completeAuction(room.id);
      return;
    }

    const lot = await this.lotRepository.findOne({
      where: { auctionId: auction.id, lotNumber: index + 1 },
    });
    if (!lot) {
      throw new NotFoundException(`Auction lot ${index + 1} was not found`);
    }
    const endsAt = new Date(Date.now() + room.bidTimer * 1000);

    auction.currentLotIndex = index;
    auction.phase = 'bidding';
    auction.currentBid = lot.basePrice;
    auction.currentBidderTeamId = null;
    auction.lotEndsAt = endsAt;
    auction.duelState = {
      status: 'open',
      maxParticipants: 2,
      participants: (room.teams || [])
        .slice()
        .sort(
          (a, b) =>
            Number(a.isCpu) - Number(b.isCpu) ||
            (a.name || '').localeCompare(b.name || ''),
        )
        .map((team, queueIndex) => ({
          teamId: team.id,
          userId: team.userId || null,
          teamName: team.name,
          isCpu: Boolean(team.isCpu),
          status: 'waiting',
          joinedAt: Date.now() + queueIndex,
        })),
      claimTeamId: null,
      claimEndsAt: null,
      openSlotEndsAt: null,
    };
    await Promise.all([
      this.auctionRepository.update(auction.id, {
        currentLotIndex: index,
        phase: 'bidding',
        currentBid: lot.basePrice,
        currentBidderTeamId: null,
        lotEndsAt: endsAt,
        duelState: auction.duelState,
      }),
      this.lotRepository.update(lot.id, { status: 'live' }),
    ]);

    this.activateRuntime(room, auction, endsAt);
  }

  private async advanceLot(roomId: string): Promise<AuctionState> {
    return this.enqueue(roomId, () => this.advanceLotLocked(roomId));
  }

  private async advanceLotLocked(roomId: string): Promise<AuctionState> {
    const room = await this.findRoomByRoomId(roomId, true);
    if (!room || !room.auction) {
      throw new BadRequestException('This room has no auction');
    }
    const auction = room.auction;
    if (auction.status !== 'live') return this.getStateByRoomId(room.id);
    if (auction.phase !== 'sold' && auction.phase !== 'unsold') {
      throw new BadRequestException('The current lot is still being bid on');
    }

    this.clearRuntimeTimeouts(room.id);
    const nextIndex = auction.currentLotIndex + 1;
    if (nextIndex >= auction.totalLots) {
      await this.completeAuction(room.id);
      return this.getStateByRoomId(room.id);
    }

    await this.beginLot(auction, room, nextIndex);
    const state = await this.getStateByRoomId(room.id);
    this.broadcast(room.id, 'auction:lot-started', state);
    return state;
  }

  private async applyBid(
    room: AuctionRoom,
    auction: Auction,
    lot: AuctionLot,
    team: AuctionTeam,
    userId: string | null,
    amount: number,
  ): Promise<AuctionState> {
    const now = Date.now();
    const nextEnd = new Date(now + DUEL_RESPONSE_MS);

    auction.currentBid = roundMoney(amount);
    auction.currentBidderTeamId = team.id;
    auction.lotEndsAt = nextEnd;
    const duel = this.getDuelState(auction);
    duel.participants.forEach((participant) => {
      if (!ACTIVE_DUEL_STATUSES.has(participant.status)) return;
      participant.status =
        participant.teamId === team.id ? 'active' : 'pending_response';
    });
    duel.status = this.duelStatus(duel);
    const waitingTeams = duel.participants.some(
      (participant) => participant.status === 'waiting',
    );
    duel.openSlotEndsAt =
      this.duelSeatCount(duel) < 2 && waitingTeams
        ? nextEnd.getTime()
        : null;

    const runtime = this.runtimes.get(room.id);
    if (runtime) {
      runtime.currentBid = auction.currentBid;
      runtime.currentBidderTeamId = team.id;
      runtime.endsAt = nextEnd.getTime();
    }

    const createdAt = new Date(now);
    const bidState: AuctionBidState = {
      id: `pending-${now}`,
      lotId: lot.id,
      teamId: team.id,
      teamName: team.name,
      teamShortCode: team.shortCode,
      teamColor: team.color,
      userId,
      userName: team.user?.name || null,
      amount: roundMoney(amount),
      createdAt,
    };

    // Send the live change before awaiting persistence so every connected
    // participant (including the bidder) sees the bid and refreshed deadline
    // immediately. Keep persistence inside the room queue to serialize writes.
    const payload: AuctionBidEvent = {
      roomId: room.id,
      bid: bidState,
      auction: {
        id: auction.id,
        phase: auction.phase,
        currentLotIndex: auction.currentLotIndex,
        currentBid: auction.currentBid,
        currentBidderTeamId: auction.currentBidderTeamId,
        lotEndsAt: nextEnd,
      },
      duelState: duel,
      serverTime: createdAt.toISOString(),
    };
    this.broadcast(room.id, 'auction:bid', payload);

    await Promise.all([
      this.auctionRepository.save(auction),
      this.bidRepository.save(
        this.bidRepository.create({
          auctionId: auction.id,
          lotId: lot.id,
          teamId: team.id,
          userId,
          amount: roundMoney(amount),
        }),
      ),
    ]);

    this.scheduleCpuBid(room.id);
    const state = await this.getStateByRoomId(room.id);
    return state;
  }

  private async concludeLot(roomId: string): Promise<void> {
    return this.enqueue(roomId, () => this.concludeLotLocked(roomId));
  }

  private async concludeLotLocked(roomId: string): Promise<void> {
    const runtime = this.runtimes.get(roomId);
    if (!runtime || runtime.concluding || runtime.phase !== 'bidding') return;
    runtime.concluding = true;

    try {
      if (runtime.timer) clearInterval(runtime.timer);
      if (runtime.cpuTimeout) clearTimeout(runtime.cpuTimeout);
      runtime.timer = null;
      runtime.cpuTimeout = null;
      runtime.endsAt = null;

      const room = await this.findRoomByRoomId(roomId, true);
      if (!room || !room.auction) return;
      const auction = room.auction;
      if (auction.status !== 'live' || auction.phase !== 'bidding') return;

      const duel = this.getDuelState(auction);
      const timedOut = duel.participants.find(
        (participant) => participant.status === 'pending_response',
      );
      if (timedOut) {
        timedOut.status = 'timed_out';
        duel.status = this.duelStatus(duel);
        const hasWaitingTeam = duel.participants.some(
          (participant) => participant.status === 'waiting',
        );
        if (hasWaitingTeam) {
          const nextEndsAt = Date.now() + DUEL_RESPONSE_MS;
          duel.openSlotEndsAt = nextEndsAt;
          auction.lotEndsAt = new Date(nextEndsAt);
          await this.persistDuelState(auction);
          this.broadcastDuel(roomId, auction);
          this.activateRuntime(room, auction, auction.lotEndsAt);
          return;
        }
      } else if (
        duel.openSlotEndsAt &&
        duel.openSlotEndsAt <= Date.now() &&
        this.duelSeatCount(duel) < 2
      ) {
        // The open-seat entry window elapsed without another valid bid.
        duel.openSlotEndsAt = null;
      }
      if (timedOut) {
        await this.persistDuelState(auction);
      }

      const lot = await this.lotRepository.findOne({
        where: {
          auctionId: auction.id,
          lotNumber: auction.currentLotIndex + 1,
        },
      });
      if (!lot) return;

      const team = auction.currentBidderTeamId
        ? await this.teamRepository.findOne({
            where: { id: auction.currentBidderTeamId },
            relations: ['user'],
          })
        : null;

      let result: 'sold' | 'unsold' = 'unsold';
      if (team) {
        result = 'sold';
        lot.status = 'sold';
        lot.soldToTeamId = team.id;
        lot.soldPrice = auction.currentBid;
        lot.soldAt = new Date();
        await this.lotRepository.save(lot);

        team.purse = roundMoney(team.purse - auction.currentBid);
        team.spent = roundMoney(team.spent + auction.currentBid);
        await this.teamRepository.save(team);
      } else {
        lot.status = 'unsold';
        lot.soldToTeamId = null;
        lot.soldPrice = null;
        lot.soldAt = null;
        await this.lotRepository.save(lot);
      }

      auction.phase = result;
      auction.lotEndsAt = null;
      duel.status = result;
      await this.auctionRepository.save(auction);

      runtime.phase = result;
      runtime.concluding = false;

      const lotState = this.lotToState(lot);
      const teamState = team
        ? {
            id: team.id,
            name: team.name,
            shortCode: team.shortCode,
            color: team.color,
            crest: team.crest,
            purse: team.purse,
            spent: team.spent,
          }
        : null;
      const event: AuctionLotResultEvent = {
        result,
        lot: lotState,
        team: teamState,
      };
      this.broadcast(roomId, 'auction:lot-result', event);

      runtime.autoNextTimeout = setTimeout(() => {
        this.autoAdvanceLot(roomId, auction.currentLotIndex).catch((error) =>
          this.logger.error(
            `Failed to auto-advance room ${roomId}: ${error.message}`,
          ),
        );
      }, SOLD_BANNER_MS);
    } catch (error) {
      this.logger.error(`Failed to conclude lot in room ${roomId}: ${error.message}`);
      throw error;
    } finally {
      // Every exit path (including early returns) must release the one-shot
      // conclusion flag, otherwise the runtime timer skips all future lots.
      runtime.concluding = false;
    }
  }

  /**
   * Auto-advance only if the host has not already moved on. The host can press
   * "next lot" during the sold-banner window, which cancels the pending timer;
   * this extra check protects against the timer callback already being queued.
   */
  private async autoAdvanceLot(
    roomId: string,
    concludedLotIndex: number,
  ): Promise<void> {
    const auction = await this.auctionRepository.findOne({
      where: { roomId },
    });
    if (!auction || auction.status !== 'live') return;
    if (auction.currentLotIndex !== concludedLotIndex) return;
    if (auction.phase !== 'sold' && auction.phase !== 'unsold') return;
    await this.advanceLot(roomId);
  }

  private async completeAuction(roomId: string): Promise<void> {
    const room = await this.findRoomByRoomId(roomId, true);
    if (!room || !room.auction) return;

    this.clearRuntimeTimeouts(roomId);
    const auction = room.auction;
    auction.status = 'completed';
    auction.phase = 'completed';
    auction.completedAt = new Date();
    auction.lotEndsAt = null;
    await this.auctionRepository.save(auction);

    room.status = 'completed';
    await this.roomRepository.update(room.id, { status: 'completed' });

    const runtime = this.runtimes.get(roomId);
    if (runtime) {
      runtime.phase = 'completed';
      runtime.endsAt = null;
    }

    const state = await this.getStateByRoomId(roomId);
    const standings = [...state.teams].sort(
      (a, b) =>
        Number(b.compositionMet) - Number(a.compositionMet) ||
        b.points - a.points ||
        b.squadPoints - a.squadPoints ||
        b.playerCount - a.playerCount ||
        b.spent - a.spent ||
        b.purse - a.purse,
    );
    const champion =
      standings.find((team) => team.compositionMet && team.playerCount > 0) ||
      null;
    const event: AuctionCompletedEvent = { state, standings, champion };
    this.broadcast(roomId, 'auction:completed', event);
  }

  private activateRuntime(
    room: AuctionRoom,
    auction: Auction,
    endsAt: Date,
  ): void {
    this.clearRuntimeTimeouts(room.id);

    const runtime: RoomRuntime = {
      roomId: room.id,
      auctionId: auction.id,
      phase: 'bidding',
      currentLotIndex: auction.currentLotIndex,
      currentBid: auction.currentBid,
      currentBidderTeamId: auction.currentBidderTeamId,
      endsAt: endsAt.getTime(),
      timer: null,
      lastTickAt: 0,
      cpuTimeout: null,
      autoNextTimeout: null,
      concluding: false,
      claimEndsAt: auction.duelState?.claimEndsAt || null,
    };

    runtime.timer = setInterval(() => this.onTick(room.id), 100);
    this.runtimes.set(room.id, runtime);
    this.scheduleCpuBid(room.id);
  }

  private onTick(roomId: string): void {
    const runtime = this.runtimes.get(roomId);
    if (!runtime || runtime.phase !== 'bidding' || !runtime.endsAt) return;

    const now = Date.now();
    const timeLeftMs = runtime.endsAt - now;

    if (timeLeftMs <= 0) {
      if (!runtime.concluding) {
        this.concludeLot(roomId).catch((error) =>
          this.logger.error(
            `Timer failed to close lot in room ${roomId}: ${error.message}`,
          ),
        );
      }
      return;
    }

    if (now - runtime.lastTickAt >= BID_REFRESH_MS) {
      runtime.lastTickAt = now;
      const timerEvent: AuctionTimerEvent = {
        roomId,
        auctionId: runtime.auctionId,
        phase: runtime.phase,
        currentLotIndex: runtime.currentLotIndex,
        currentBid: runtime.currentBid,
        currentBidderTeamId: runtime.currentBidderTeamId,
        lotEndsAt: new Date(runtime.endsAt).toISOString(),
        timeLeftMs,
        serverTime: new Date().toISOString(),
      };
      this.broadcast(roomId, 'auction:timer', timerEvent);
    }
  }

  private async expireDuelClaim(roomId: string): Promise<void> {
    return this.enqueue(roomId, async () => {
      const runtime = this.runtimes.get(roomId);
      const room = await this.findRoomByRoomId(roomId, true);
      const auction = room?.auction;
      if (
        !runtime ||
        !room ||
        !auction ||
        !auction.duelState?.claimTeamId ||
        !auction.duelState.claimEndsAt ||
        auction.duelState.claimEndsAt > Date.now()
      ) {
        return;
      }

      const duel = this.getDuelState(auction);
      const claimant = duel.participants.find(
        (participant) => participant.teamId === duel.claimTeamId,
      );
      if (claimant) claimant.status = 'timed_out';
      duel.claimTeamId = null;
      duel.claimEndsAt = null;
      runtime.claimEndsAt = null;
      this.offerNextDuelSlot(duel);
      duel.status = this.duelStatus(duel);

      if (duel.claimTeamId) {
        this.applyDuelClaimDeadline(roomId, auction, duel);
        await this.persistDuelState(auction);
        this.broadcastDuel(roomId, auction);
        return;
      }

      await this.persistDuelState(auction);
      this.broadcastDuel(roomId, auction);
      await this.concludeLotLocked(roomId);
    });
  }

  private scheduleCpuBid(roomId: string): void {
    const runtime = this.runtimes.get(roomId);
    if (!runtime || runtime.phase !== 'bidding') return;

    if (runtime.cpuTimeout) clearTimeout(runtime.cpuTimeout);
    const delay = 1600 + Math.random() * 1500;
    runtime.cpuTimeout = setTimeout(() => {
      this.runCpuBid(roomId).catch((error) =>
        this.logger.error(
          `CPU bid failed in room ${roomId}: ${error.message}`,
        ),
      );
    }, delay);
  }

  private async runCpuBid(roomId: string): Promise<void> {
    return this.enqueue(roomId, () => this.runCpuBidLocked(roomId));
  }

  private async runCpuBidLocked(roomId: string): Promise<void> {
    const runtime = this.runtimes.get(roomId);
    if (!runtime || runtime.phase !== 'bidding') return;

    const room = await this.findRoomByRoomId(roomId, true);
    if (!room || !room.auction) return;
    const auction = room.auction;
    if (auction.status !== 'live' || auction.phase !== 'bidding') return;

    const currentLot = await this.lotRepository.findOne({
      where: { auctionId: auction.id, lotNumber: auction.currentLotIndex + 1 },
    });
    if (!currentLot) return;

    const teams = await this.teamRepository.find({
      where: { roomId, isCpu: true },
    });
    const soldLots = await this.lotRepository.find({
      where: { auctionId: auction.id, status: 'sold' },
      select: {
        soldToTeamId: true,
        role: true,
        roleGroup: true,
        points: true,
      },
      order: { lotNumber: 'ASC' },
    });
    const soldCounts = new Map<string, number>();
    const teamDepartments = new Map<
      string,
      Record<PlayerDepartment, number>
    >();
    soldLots.forEach((lot) => {
      if (lot.soldToTeamId) {
        soldCounts.set(
          lot.soldToTeamId,
          (soldCounts.get(lot.soldToTeamId) || 0) + 1,
        );
        const counts =
          teamDepartments.get(lot.soldToTeamId) || emptyDepartmentCounts();
        counts[departmentForPlayer(lot)] += 1;
        teamDepartments.set(lot.soldToTeamId, counts);
      }
    });

    const noBidYet = !auction.currentBidderTeamId;
    const amount = noBidYet
      ? auction.currentBid
      : nextBidAmount(auction.currentBid);
    const currentBidderIsHuman = stateTeamIsHuman(
      room,
      auction.currentBidderTeamId,
    );
    const duel = this.getDuelState(auction);
    const openSeatAvailable = this.duelSeatCount(duel) < 2;
    const activeDuelTeamIds = new Set(
      duel.participants
        .filter((participant) => ACTIVE_DUEL_STATUSES.has(participant.status))
        .map((participant) => participant.teamId),
    );

    const eligible = teams.filter((team) => {
      const participant = duel.participants.find(
        (item) => item.teamId === team.id,
      );
      const canJoinOpenSeat =
        openSeatAvailable && participant?.status === 'waiting';
      if (!activeDuelTeamIds.has(team.id) && !canJoinOpenSeat) return false;
      if (team.id === auction.currentBidderTeamId) return false;
      const playerCount = soldCounts.get(team.id) || 0;
      if (playerCount >= room.squadSize) return false;
      if (team.purse < amount) return false;

      // Keep CPU squads balanced: do not buy a player if that pick would make
      // the final department minimums impossible to complete with the slots
      // left. Planning against the final squad size avoids a late jump in the
      // minimums that the CPU cannot recover from.
      const nextCount = playerCount + 1;
      const requirements = squadRequirements(room.squadSize);
      const counts = teamDepartments.get(team.id) || emptyDepartmentCounts();
      const department = departmentForPlayer(currentLot);
      const afterPick = {
        ...counts,
        [department]: counts[department] + 1,
      };
      const slotsLeftAfter = room.squadSize - nextCount;
      if (!canMeetRequirements(afterPick, requirements, slotsLeftAfter)) {
        return false;
      }

      const max = maxBidForTeam(team.purse, playerCount, room.squadSize);
      const cpuMax = cpuMaxPrice(
        currentLot.basePrice,
        currentLot.tier,
        team.aggression,
        room.cpuDifficulty,
      );
      return amount <= Math.min(max, cpuMax);
    });

    if (eligible.length === 0) return;

    const weighted = eligible.flatMap((team) => {
      const slotsLeft =
        room.squadSize - (soldCounts.get(team.id) || 0);
      const weight = Math.max(
        1,
        Math.round(team.aggression * 10 + Math.min(slotsLeft, 6)),
      );
      return Array.from({ length: weight }, () => team);
    });
    const team = weighted[Math.floor(Math.random() * weighted.length)];

    const max = maxBidForTeam(
      team.purse,
      soldCounts.get(team.id) || 0,
      room.squadSize,
    );
    const cpuMax = cpuMaxPrice(
      currentLot.basePrice,
      currentLot.tier,
      team.aggression,
      room.cpuDifficulty,
    );
    const headroom = Math.min(max, cpuMax) - amount;
    const chance =
      0.32 +
      team.aggression * 0.38 +
      Math.min(0.16, headroom / 30) +
      (currentBidderIsHuman ? 0.12 : 0);

    if (Math.random() > chance) {
      this.scheduleCpuBid(roomId);
      return;
    }

    const cpuParticipant = duel.participants.find(
      (participant) => participant.teamId === team.id,
    );
    if (cpuParticipant && !ACTIVE_DUEL_STATUSES.has(cpuParticipant.status)) {
      cpuParticipant.status = auction.currentBidderTeamId
        ? 'pending_response'
        : 'active';
    }
    await this.applyBid(room, auction, currentLot, team, null, amount);
  }

  private async generateUniqueCode(): Promise<string> {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const code = generateRoomCode();
      const exists = await this.roomRepository.exists({ where: { code } });
      if (!exists) return code;
    }
    throw new ConflictException('Could not generate a unique room code');
  }

  private async findRoomByCode(
    code: string,
    withRelations: boolean,
  ): Promise<AuctionRoom | null> {
    if (!code) return null;
    return this.roomRepository.findOne({
      where: { code },
      relations: withRelations
        ? [
            'host',
            'members',
            'members.user',
            'teams',
            'teams.user',
            'auction',
          ]
        : [],
    });
  }

  private async findRoomByRoomId(
    roomId: string,
    withRelations: boolean,
  ): Promise<AuctionRoom | null> {
    return this.roomRepository.findOne({
      where: { id: roomId },
      relations: withRelations
        ? [
            'host',
            'members',
            'members.user',
            'teams',
            'teams.user',
            'auction',
          ]
        : [],
    });
  }

  private async buildState(room: AuctionRoom): Promise<AuctionState> {
    const auction = room.auction || null;
    const lotsOffset = auction
      ? Math.floor(auction.currentLotIndex / LOTS_PAGE_SIZE) * LOTS_PAGE_SIZE
      : 0;
    const [lots, soldLots] = auction
      ? await Promise.all([
          this.lotRepository.find({
            where: { auctionId: auction.id },
            order: { lotNumber: 'ASC' },
            skip: lotsOffset,
            take: LOTS_PAGE_SIZE,
          }),
          this.lotRepository.find({
            where: { auctionId: auction.id, status: 'sold' },
            select: {
              soldToTeamId: true,
              role: true,
              roleGroup: true,
              points: true,
            },
            order: { lotNumber: 'ASC' },
          }),
        ])
      : [[], []];
    const currentLotForBids = auction
      ? lots.find((lot) => lot.lotNumber === auction.currentLotIndex + 1)
      : null;
    const bids = currentLotForBids
      ? await this.bidRepository.find({
          where: { auctionId: auction!.id, lotId: currentLotForBids.id },
          relations: ['team', 'user'],
          order: { createdAt: 'DESC' },
          take: 20,
        })
      : [];

    if (
      auction &&
      auction.status === 'live' &&
      auction.phase === 'bidding' &&
      auction.lotEndsAt &&
      !this.runtimes.has(room.id)
    ) {
      this.activateRuntime(room, auction, auction.lotEndsAt);
    } else if (
      auction &&
      auction.status === 'live' &&
      (auction.phase === 'sold' || auction.phase === 'unsold') &&
      !this.runtimes.has(room.id)
    ) {
      // Recover the sold/unsold banner transition after a server restart. A
      // browser reconnect can otherwise land on a closed lot with no timer
      // left to advance it.
      const runtime: RoomRuntime = {
        roomId: room.id,
        auctionId: auction.id,
        phase: auction.phase,
        currentLotIndex: auction.currentLotIndex,
        currentBid: auction.currentBid,
        currentBidderTeamId: auction.currentBidderTeamId,
        endsAt: null,
        timer: null,
        lastTickAt: 0,
        cpuTimeout: null,
      autoNextTimeout: null,
      concluding: false,
      claimEndsAt: auction.duelState?.claimEndsAt || null,
      };
      runtime.autoNextTimeout = setTimeout(() => {
        this.autoAdvanceLot(room.id, auction.currentLotIndex).catch((error) =>
          this.logger.error(
            `Failed to recover auto-advance for room ${room.id}: ${error.message}`,
          ),
        );
      }, SOLD_BANNER_MS);
      this.runtimes.set(room.id, runtime);
    }

    const lotStates = lots.map((lot) => this.lotToState(lot));
    const squadCounts = new Map<string, number>();
    const departmentCountsByTeam = new Map<
      string,
      ReturnType<typeof emptyDepartmentCounts>
    >();
    const squadPointsByTeam = new Map<string, number>();
    soldLots.forEach((lot) => {
      if (!lot.soldToTeamId) return;
      const teamId = lot.soldToTeamId;
      squadCounts.set(teamId, (squadCounts.get(teamId) || 0) + 1);
      const counts =
        departmentCountsByTeam.get(teamId) || emptyDepartmentCounts();
      counts[departmentForPlayer(lot)] += 1;
      departmentCountsByTeam.set(teamId, counts);
      squadPointsByTeam.set(
        teamId,
        (squadPointsByTeam.get(teamId) || 0) + (Number(lot.points) || 0),
      );
    });

    const teamStates: AuctionTeamState[] = (room.teams || [])
      .map((team) => {
        const playerCount = squadCounts.get(team.id) || 0;
        const requirements = squadRequirements(playerCount);
        const departmentCounts =
          departmentCountsByTeam.get(team.id) || emptyDepartmentCounts();
        const compositionMet = meetsRequirements(
          departmentCounts,
          requirements,
        );
        const squadPoints = squadPointsByTeam.get(team.id) || 0;
        return {
          id: team.id,
          userId: team.userId,
          userName: team.user?.name || null,
          name: team.name,
          shortCode: team.shortCode,
          color: team.color,
          crest: team.crest,
          isCpu: team.isCpu,
          purse: team.purse,
          spent: team.spent,
          playerCount,
          maxBid: maxBidForTeam(team.purse, playerCount, room.squadSize),
          points: compositionMet ? squadPoints : 0,
          squadPoints,
          compositionMet,
          requirements,
          departmentCounts,
          // Squad detail is sent through the user-scoped auction:my-squad
          // event; keeping it out of room-wide state avoids resending every
          // team's full roster on each bid.
          squad: [],
        };
      })
      .sort((a, b) => {
        if (a.userId === room.hostId) return -1;
        if (b.userId === room.hostId) return 1;
        return a.shortCode.localeCompare(b.shortCode);
      });

    const memberStates = (room.members || []).map((member) => ({
      userId: member.userId,
      name: member.user?.name || 'Player',
      email: member.user?.email || null,
      role: member.role,
      joinedAt: member.joinedAt,
    }));

    const roomState: AuctionRoomState = {
      id: room.id,
      code: room.code,
      name: room.name,
      status: room.status,
      hostId: room.hostId,
      hostName: room.host?.name || 'Host',
      createdAt: room.createdAt,
      settings: {
        startingPurse: room.startingPurse,
        squadSize: room.squadSize,
        bidTimer: room.bidTimer,
        maxTeams: room.maxTeams,
        cpuDifficulty: room.cpuDifficulty,
        fillCpu: room.fillCpu,
      },
    };

    const bidStates: AuctionBidState[] = bids.map((bid) => ({
      id: bid.id,
      lotId: bid.lotId,
      teamId: bid.teamId,
      teamName: bid.team?.name || 'Unknown team',
      teamShortCode: bid.team?.shortCode || '—',
      teamColor: bid.team?.color || '#647188',
      userId: bid.userId,
      userName: bid.user?.name || null,
      amount: bid.amount,
      createdAt: bid.createdAt,
    }));

    return {
      room: roomState,
      auction: auction
        ? {
            id: auction.id,
            status: auction.status,
            phase: auction.phase,
            currentLotIndex: auction.currentLotIndex,
            totalLots: auction.totalLots,
            currentBid: auction.currentBid,
            currentBidderTeamId: auction.currentBidderTeamId,
            lotEndsAt: auction.lotEndsAt,
            startedAt: auction.startedAt,
            completedAt: auction.completedAt,
            duelState: auction.duelState,
          }
        : null,
      teams: teamStates,
      members: memberStates,
      lots: lotStates,
      lotsOffset,
      hasMoreLots: Boolean(auction && lotsOffset + lotStates.length < auction.totalLots),
      currentLot: auction
        ? lotStates[auction.currentLotIndex - lotsOffset] || null
        : null,
      bids: bidStates,
      serverTime: new Date().toISOString(),
    };
  }

  private lotToState(lot: AuctionLot): AuctionLotState {
    return {
      id: lot.id,
      lotNumber: lot.lotNumber,
      playerName: lot.playerName,
      initials: lot.initials,
      shirtNumber: lot.shirtNumber,
      role: lot.role,
      roleGroup: lot.roleGroup,
      country: lot.country,
      flag: lot.flag,
      age: lot.age,
      hand: lot.hand,
      style: lot.style,
      tier: lot.tier,
      note: lot.note,
      basePrice: lot.basePrice,
      points: Number(lot.points) || 0,
      stats: lot.stats || [],
      status: lot.status,
      soldToTeamId: lot.soldToTeamId,
      soldPrice: lot.soldPrice,
      soldAt: lot.soldAt,
    };
  }

  /**
   * Serialise state mutations per room. Multiple sockets, CPU bidders and the
   * lot timer all race for the same auction row; without this, two bids can
   * read the same purse and one can overwrite the other.
   */
  private enqueue<T>(roomId: string, task: () => Promise<T>): Promise<T> {
    const previous = this.roomQueues.get(roomId) || Promise.resolve();
    const run = previous.then(task, task);
    this.roomQueues.set(roomId, run);

    const cleanup = () => {
      if (this.roomQueues.get(roomId) === run) {
        this.roomQueues.delete(roomId);
      }
    };
    run.then(cleanup, cleanup);

    return run;
  }

  private clearRuntimeTimeouts(roomId: string): void {
    const runtime = this.runtimes.get(roomId);
    if (!runtime) return;
    if (runtime.timer) clearInterval(runtime.timer);
    if (runtime.cpuTimeout) clearTimeout(runtime.cpuTimeout);
    if (runtime.autoNextTimeout) clearTimeout(runtime.autoNextTimeout);
    this.runtimes.delete(roomId);
  }

  private broadcast(roomId: string, event: string, payload: unknown): void {
    this.broadcaster?.(roomId, event, payload);
  }
}

function stateTeamIsHuman(
  room: AuctionRoom,
  teamId: string | null,
): boolean {
  if (!teamId) return false;
  const team = (room.teams || []).find((item) => item.id === teamId);
  return Boolean(team && !team.isCpu);
}
