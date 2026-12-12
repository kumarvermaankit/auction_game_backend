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
import { User } from './user.entity';
import { AuctionRoom } from './auction-room.entity';

@Entity('auction_room_members')
@Unique('UQ_auction_room_members_room_user', ['roomId', 'userId'])
export class AuctionRoomMember {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'room_id' })
  roomId: string;

  @ManyToOne(() => AuctionRoom, (room) => room.members, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'room_id' })
  room: AuctionRoom;

  @Index()
  @Column({ name: 'user_id' })
  userId: string;

  @ManyToOne(() => User, (user) => user.auctionRoomMemberships, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'varchar', length: 20, default: 'player' })
  role: 'host' | 'player';

  @CreateDateColumn({ name: 'joined_at' })
  joinedAt: Date;
}
