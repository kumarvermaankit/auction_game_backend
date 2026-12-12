import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from './decimal.transformer';
import { IplPlayer } from './ipl-player.entity';

/**
 * One real IPL franchise for a season. Every field from `teams.json` is kept,
 * including the exact `player_ids` list that came with the dataset.
 */
@Entity('ipl_teams')
export class IplTeam {
  @PrimaryColumn({ length: 6 })
  code: string;

  @Index()
  @Column({ name: 'team_name', length: 80 })
  teamName: string;

  @Index()
  @Column()
  season: number;

  @Column({
    name: 'purse_remaining_cr',
    type: 'decimal',
    precision: 10,
    scale: 2,
    transformer: decimalTransformer,
  })
  purseRemainingCr: number;

  @Column({
    name: 'purse_spent_or_committed_cr',
    type: 'decimal',
    precision: 10,
    scale: 2,
    transformer: decimalTransformer,
  })
  purseSpentOrCommittedCr: number;

  @Column({ name: 'retained_player_count' })
  retainedPlayerCount: number;

  @Column({ name: 'retained_overseas_count' })
  retainedOverseasCount: number;

  @Column({ name: 'retained_indian_count' })
  retainedIndianCount: number;

  @Column({ name: 'available_squad_slots' })
  availableSquadSlots: number;

  @Column({ name: 'available_overseas_slots' })
  availableOverseasSlots: number;

  @Column({ name: 'available_indian_slots' })
  availableIndianSlots: number;

  @Column({ name: 'max_squad_size' })
  maxSquadSize: number;

  @Column({ name: 'max_overseas_players' })
  maxOverseasPlayers: number;

  @Column({ name: 'player_ids', type: 'simple-json', nullable: true })
  playerIds: string[] | null;

  @OneToMany(() => IplPlayer, (player) => player.team)
  players: IplPlayer[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
