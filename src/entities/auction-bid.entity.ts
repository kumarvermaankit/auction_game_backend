import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Auction } from './auction.entity';
import { AuctionLot } from './auction-lot.entity';
import { AuctionTeam } from './auction-team.entity';
import { User } from './user.entity';
import { decimalTransformer } from './decimal.transformer';

@Entity('auction_bids')
@Index('IDX_auction_bids_auction_created', ['auctionId', 'createdAt'])
export class AuctionBid {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'auction_id' })
  auctionId: string;

  @ManyToOne(() => Auction, (auction) => auction.bids, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'auction_id' })
  auction: Auction;

  @Index()
  @Column({ name: 'lot_id' })
  lotId: string;

  @ManyToOne(() => AuctionLot, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'lot_id' })
  lot: AuctionLot;

  @Index()
  @Column({ name: 'team_id' })
  teamId: string;

  @ManyToOne(() => AuctionTeam, (team) => team.bids, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'team_id' })
  team: AuctionTeam;

  @Index()
  @Column({ name: 'user_id', type: 'varchar', length: 36, nullable: true })
  userId: string | null;

  @ManyToOne(() => User, (user) => user.auctionBids, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'user_id' })
  user: User | null;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    transformer: decimalTransformer,
  })
  amount: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
