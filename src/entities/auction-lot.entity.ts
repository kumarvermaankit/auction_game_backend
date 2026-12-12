import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Auction } from './auction.entity';
import { AuctionTeam } from './auction-team.entity';
import { IplPlayer } from './ipl-player.entity';
import { decimalTransformer } from './decimal.transformer';
import {
  AuctionLotStatus,
  PlayerRoleGroup,
  PlayerStat,
} from '../auction/auction.types';

@Entity('auction_lots')
@Unique('UQ_auction_lots_auction_number', ['auctionId', 'lotNumber'])
export class AuctionLot {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'auction_id' })
  auctionId: string;

  @ManyToOne(() => Auction, (auction) => auction.lots, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'auction_id' })
  auction: Auction;

  @Column({ name: 'lot_number' })
  lotNumber: number;

  @Column({ name: 'player_name', length: 80 })
  playerName: string;

  @Index()
  @Column({ name: 'player_id', type: 'varchar', length: 120, nullable: true })
  playerId: string | null;

  @ManyToOne(() => IplPlayer, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'player_id' })
  player: IplPlayer | null;

  @Column({ length: 4 })
  initials: string;

  @Column({ name: 'shirt_number', length: 4 })
  shirtNumber: string;

  @Column({ length: 30 })
  role: string;

  @Column({ name: 'role_group', type: 'varchar', length: 10 })
  roleGroup: PlayerRoleGroup;

  @Column({ length: 40 })
  country: string;

  @Column({ length: 8, default: '' })
  flag: string;

  @Column({ default: 0 })
  age: number;

  @Column({ length: 40, default: '' })
  hand: string;

  @Column({ length: 60, default: '' })
  style: string;

  @Column({ length: 30, default: 'Capped' })
  tier: string;

  @Column({ length: 120, default: '' })
  note: string;

  @Column({
    name: 'base_price',
    type: 'decimal',
    precision: 10,
    scale: 2,
    transformer: decimalTransformer,
  })
  basePrice: number;

  @Column({ type: 'simple-json', nullable: true })
  stats: PlayerStat[];

  @Column({
    type: 'decimal',
    precision: 6,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  points: number;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: AuctionLotStatus;

  @Index()
  @Column({ name: 'sold_to_team_id', type: 'varchar', length: 36, nullable: true })
  soldToTeamId: string | null;

  @ManyToOne(() => AuctionTeam, (team) => team.wonLots, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'sold_to_team_id' })
  soldToTeam: AuctionTeam | null;

  @Column({
    name: 'sold_price',
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  soldPrice: number | null;

  @Column({ name: 'sold_at', type: 'datetime', nullable: true })
  soldAt: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
