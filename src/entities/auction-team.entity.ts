import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from './user.entity';
import { AuctionRoom } from './auction-room.entity';
import { AuctionLot } from './auction-lot.entity';
import { AuctionBid } from './auction-bid.entity';
import { Auction } from './auction.entity';
import { decimalTransformer } from './decimal.transformer';

@Entity('auction_teams')
@Index('UQ_auction_teams_room_short_code', ['roomId', 'shortCode'], {
  unique: true,
})
@Index('UQ_auction_teams_room_user', ['roomId', 'userId'], { unique: true })
export class AuctionTeam {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'room_id' })
  roomId: string;

  @ManyToOne(() => AuctionRoom, (room) => room.teams, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'room_id' })
  room: AuctionRoom;

  @Index()
  @Column({ name: 'user_id', type: 'varchar', length: 36, nullable: true })
  userId: string | null;

  @ManyToOne(() => User, (user) => user.auctionTeams, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'user_id' })
  user: User | null;

  @Column({ length: 80 })
  name: string;

  @Column({ name: 'short_code', length: 6 })
  shortCode: string;

  @Column({ length: 20 })
  color: string;

  @Column({ length: 6 })
  crest: string;

  @Index()
  @Column({ name: 'franchise_code', type: 'varchar', length: 6, nullable: true })
  franchiseCode: string | null;

  @Column({ name: 'is_cpu', default: false })
  isCpu: boolean;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    transformer: decimalTransformer,
  })
  purse: number;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  spent: number;

  @Column({
    type: 'decimal',
    precision: 4,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  aggression: number;

  @OneToMany(() => AuctionLot, (lot) => lot.soldToTeam)
  wonLots: AuctionLot[];

  @OneToMany(() => AuctionBid, (bid) => bid.team)
  bids: AuctionBid[];

  @OneToMany(() => Auction, (auction) => auction.currentBidderTeam)
  leadingAuctions: Auction[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
