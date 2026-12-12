export type AuctionRoomStatus = 'waiting' | 'live' | 'completed' | 'cancelled';

export type AuctionStatus = 'waiting' | 'live' | 'completed';

export type AuctionPhase = 'idle' | 'bidding' | 'sold' | 'unsold' | 'completed';

export type AuctionLotStatus = 'pending' | 'live' | 'sold' | 'unsold';

export type DuelStatus =
  | 'waiting'
  | 'open'
  | 'active'
  | 'paused'
  | 'sold'
  | 'unsold';

export type DuelParticipantStatus =
  | 'active'
  | 'pending_response'
  | 'waiting'
  | 'claiming'
  | 'exited'
  | 'timed_out';

export type CpuDifficulty = 'casual' | 'sharp' | 'ruthless';

export type PlayerRoleGroup = 'bat' | 'all' | 'pace' | 'spin';

export type PlayerDepartment = 'bat' | 'bowl' | 'all';

export type PlayerStat = [label: string, value: string];

export interface SquadRequirements {
  bat: number;
  bowl: number;
  all: number;
}

export interface AuctionFranchise {
  id: string;
  name: string;
  shortCode: string;
  color: string;
  crest: string;
  aggression: number;
  purseRemainingCr: number;
  purseSpentOrCommittedCr: number;
}

export interface SeedPlayer {
  name: string;
  initials: string;
  shirtNumber: string;
  role: string;
  roleGroup: PlayerRoleGroup;
  country: string;
  flag: string;
  age: number;
  hand: string;
  style: string;
  basePrice: number;
  tier: string;
  note: string;
  stats: PlayerStat[];
  points: number;
}

/** A real database player ready to be turned into an auction lot. */
export interface AuctionPoolPlayer extends SeedPlayer {
  playerId: string;
}

export interface RoomTeamInput {
  name?: string;
  shortCode?: string;
  color?: string;
  crest?: string;
}

export interface AuctionSettingsInput {
  startingPurse?: number;
  squadSize?: number;
  bidTimer?: number;
  maxTeams?: number;
  cpuDifficulty?: CpuDifficulty | string;
}

export interface CreateRoomPayload {
  name?: string;
  team?: RoomTeamInput;
  settings?: AuctionSettingsInput;
  fillCpu?: boolean;
}

export interface JoinRoomPayload {
  code?: string;
  team?: RoomTeamInput;
}

export interface StartAuctionPayload {
  code?: string;
}

export interface BidPayload {
  code?: string;
  amount?: number;
  increment?: number;
}

export interface NextLotPayload {
  code?: string;
}

export interface RoomStatePayload {
  code?: string;
}

export interface AuctionRoomSettings {
  startingPurse: number;
  squadSize: number;
  bidTimer: number;
  maxTeams: number;
  cpuDifficulty: CpuDifficulty;
  fillCpu: boolean;
}

export interface AuctionRoomState {
  id: string;
  code: string;
  name: string;
  status: AuctionRoomStatus;
  hostId: string;
  hostName: string;
  createdAt: Date;
  settings: AuctionRoomSettings;
}

export interface AuctionStateSummary {
  id: string;
  status: AuctionStatus;
  phase: AuctionPhase;
  currentLotIndex: number;
  totalLots: number;
  currentBid: number;
  currentBidderTeamId: string | null;
  lotEndsAt: Date | null;
  startedAt: Date | null;
  completedAt: Date | null;
  duelState: AuctionDuelState | null;
}

export interface AuctionDuelParticipant {
  teamId: string;
  userId: string | null;
  teamName: string;
  isCpu: boolean;
  status: DuelParticipantStatus;
  joinedAt: number;
}

export interface AuctionDuelState {
  status: DuelStatus;
  maxParticipants: 2;
  participants: AuctionDuelParticipant[];
  claimTeamId: string | null;
  claimEndsAt: number | null;
  openSlotEndsAt?: number | null;
}

export interface AuctionTeamSquadPlayer {
  lotId: string;
  lotNumber: number;
  name: string;
  initials: string;
  role: string;
  roleGroup: PlayerRoleGroup;
  department: PlayerDepartment;
  country: string;
  tier: string;
  price: number;
  points: number;
}

export interface AuctionTeamState {
  id: string;
  userId: string | null;
  userName: string | null;
  name: string;
  shortCode: string;
  color: string;
  crest: string;
  isCpu: boolean;
  purse: number;
  spent: number;
  playerCount: number;
  maxBid: number;
  points: number;
  squadPoints: number;
  compositionMet: boolean;
  requirements: SquadRequirements;
  departmentCounts: Record<PlayerDepartment, number>;
  squad: AuctionTeamSquadPlayer[];
}

export interface AuctionMemberState {
  userId: string;
  name: string;
  email: string | null;
  role: 'host' | 'player';
  joinedAt: Date;
}

export interface AuctionLotState {
  id: string;
  lotNumber: number;
  playerName: string;
  initials: string;
  shirtNumber: string;
  role: string;
  roleGroup: PlayerRoleGroup;
  country: string;
  flag: string;
  age: number;
  hand: string;
  style: string;
  tier: string;
  note: string;
  basePrice: number;
  points: number;
  stats: PlayerStat[];
  status: AuctionLotStatus;
  soldToTeamId: string | null;
  soldPrice: number | null;
  soldAt: Date | null;
}

export interface AuctionBidState {
  id: string;
  lotId: string;
  teamId: string;
  teamName: string;
  teamShortCode: string;
  teamColor: string;
  userId: string | null;
  userName: string | null;
  amount: number;
  createdAt: Date;
}

export interface AuctionState {
  room: AuctionRoomState;
  auction: AuctionStateSummary | null;
  teams: AuctionTeamState[];
  members: AuctionMemberState[];
  lots: AuctionLotState[];
  lotsOffset: number;
  hasMoreLots: boolean;
  currentLot: AuctionLotState | null;
  bids: AuctionBidState[];
  serverTime: string;
}

export interface AuctionTimerEvent {
  roomId: string;
  auctionId: string;
  phase: AuctionPhase;
  currentLotIndex: number;
  currentBid: number;
  currentBidderTeamId: string | null;
  lotEndsAt: string | null;
  timeLeftMs: number;
  serverTime: string;
  duelState?: AuctionDuelState | null;
}

export interface AuctionBidEvent {
  bid: AuctionBidState;
  state?: AuctionState;
  duelState?: AuctionDuelState | null;
  roomId?: string;
  auction?: Pick<
    AuctionStateSummary,
    | 'id'
    | 'phase'
    | 'currentLotIndex'
    | 'currentBid'
    | 'currentBidderTeamId'
    | 'lotEndsAt'
  >;
  serverTime?: string;
}

export interface AuctionLotResultEvent {
  result: 'sold' | 'unsold';
  lot: AuctionLotState;
  team: (Pick<AuctionTeamState, 'id' | 'name'> &
    Partial<AuctionTeamState>) | null;
  state?: AuctionState;
}

export interface AuctionCompletedEvent {
  state: AuctionState;
  standings: AuctionTeamState[];
  champion: AuctionTeamState | null;
}

export interface AuctionErrorEvent {
  event?: string;
  message: string;
  code?: string;
  statusCode?: number;
}
