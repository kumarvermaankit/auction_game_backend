import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from './decimal.transformer';

/**
 * Top-level metadata from the IPL retention/auction dataset. There is one row
 * per season and it keeps the purse, squad and overseas limits that the
 * auction game reads when it seeds a room.
 */
@Entity('ipl_season_configs')
export class IplSeasonConfig {
  @PrimaryColumn()
  season: number;

  @Column({ length: 8, default: 'INR' })
  currency: string;

  @Column({ name: 'purse_unit', length: 20, default: 'crore' })
  purseUnit: string;

  @Column({
    name: 'auction_purse_per_team_cr',
    type: 'decimal',
    precision: 10,
    scale: 2,
    transformer: decimalTransformer,
  })
  auctionPursePerTeamCr: number;

  @Column({ name: 'max_squad_size' })
  maxSquadSize: number;

  @Column({ name: 'max_overseas_players_per_team' })
  maxOverseasPlayersPerTeam: number;

  @Column({ name: 'total_retained_players' })
  totalRetainedPlayers: number;

  @Column({ name: 'total_retained_overseas_players' })
  totalRetainedOverseasPlayers: number;

  @Column({ name: 'total_available_slots' })
  totalAvailableSlots: number;

  @Column({ name: 'total_available_overseas_slots' })
  totalAvailableOverseasSlots: number;

  @Column({ name: 'players_dataset_name', type: 'text', nullable: true })
  playersDatasetName: string | null;

  @Column({ name: 'players_dataset_count', nullable: true })
  playersDatasetCount: number | null;

  @Column({ name: 'points_scale', length: 40, nullable: true })
  pointsScale: string | null;

  @Column({ type: 'simple-json', nullable: true })
  source: Record<string, unknown> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
