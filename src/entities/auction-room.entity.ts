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
import { User } from './user.entity';
import { AuctionRoomMember } from './auction-room-member.entity';
import { AuctionTeam } from './auction-team.entity';
import { Auction } from './auction.entity';
import { decimalTransformer } from './decimal.transformer';
import {
  AuctionRoomStatus,
  CpuDifficulty,
} from '../auction/auction.types';

@Entity('auction_rooms')
export class AuctionRoom {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column({ length: 12 })
  code: string;

  @Column({ length: 80 })
  name: string;

  @Column({ name: 'host_id' })
  hostId: string;

  @ManyToOne(() => User, (user) => user.hostedAuctionRooms, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'host_id' })
  host: User;

  @Column({ type: 'varchar', length: 20, default: 'waiting' })
  status: AuctionRoomStatus;

  @Column({
    name: 'starting_purse',
    type: 'decimal',
    precision: 10,
    scale: 2,
    transformer: decimalTransformer,
  })
  startingPurse: number;

  @Column({ name: 'squad_size', default: 11 })
  squadSize: number;

  @Column({ name: 'bid_timer', default: 12 })
  bidTimer: number;

  @Column({ name: 'max_teams', default: 8 })
  maxTeams: number;

  @Column({
    name: 'cpu_difficulty',
    type: 'varchar',
    length: 20,
    default: 'sharp',
  })
  cpuDifficulty: CpuDifficulty;

  @Column({ name: 'fill_cpu', default: true })
  fillCpu: boolean;

  @OneToMany(() => AuctionRoomMember, (member) => member.room)
  members: AuctionRoomMember[];

  @OneToMany(() => AuctionTeam, (team) => team.room)
  teams: AuctionTeam[];

  @OneToOne(() => Auction, (auction) => auction.room)
  auction: Auction;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
