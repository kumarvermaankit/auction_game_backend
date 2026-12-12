import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { AuctionRoom } from './auction-room.entity';
import { AuctionTeam } from './auction-team.entity';
import { AuctionLot } from './auction-lot.entity';
import { AuctionBid } from './auction-bid.entity';
import { decimalTransformer } from './decimal.transformer';
import {
  AuctionDuelState,
  AuctionPhase,
  AuctionStatus,
} from '../auction/auction.types';

@Entity('auctions')
export class Auction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column({ name: 'room_id' })
  roomId: string;

  @OneToOne(() => AuctionRoom, (room) => room.auction, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'room_id' })
  room: AuctionRoom;

  @Column({ type: 'varchar', length: 20, default: 'waiting' })
  status: AuctionStatus;

  @Column({ type: 'varchar', length: 20, default: 'idle' })
  phase: AuctionPhase;

  @Column({ name: 'current_lot_index', default: 0 })
  currentLotIndex: number;

  @Column({ name: 'total_lots', default: 0 })
  totalLots: number;

  @Column({
    name: 'current_bid',
    type: 'decimal',
    precision: 10,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  currentBid: number;

  @Index()
  @Column({ name: 'current_bidder_team_id', type: 'varchar', length: 36, nullable: true })
  currentBidderTeamId: string | null;

  @ManyToOne(() => AuctionTeam, (team) => team.leadingAuctions, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'current_bidder_team_id' })
  currentBidderTeam: AuctionTeam | null;

  @Column({ name: 'lot_ends_at', type: 'datetime', nullable: true })
  lotEndsAt: Date | null;

  @Column({ name: 'duel_state', type: 'simple-json', nullable: true })
  duelState: AuctionDuelState | null;

  @Column({ name: 'started_at', type: 'datetime', nullable: true })
  startedAt: Date | null;

  @Column({ name: 'completed_at', type: 'datetime', nullable: true })
  completedAt: Date | null;

  @OneToMany(() => AuctionLot, (lot) => lot.auction)
  lots: AuctionLot[];

  @OneToMany(() => AuctionBid, (bid) => bid.auction)
  bids: AuctionBid[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
