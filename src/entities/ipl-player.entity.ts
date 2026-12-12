import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from './decimal.transformer';
import { IplTeam } from './ipl-team.entity';

/**
 * A real IPL player from `players_auction_ready.json`. The columns mirror the
 * nested JSON objects (`batting_position`, `auction`, `points_breakdown`) so
 * every field in the source file is persisted without lossy re-shaping.
 */
@Entity('ipl_players')
export class IplPlayer {
  @PrimaryColumn({ name: 'player_id', length: 120 })
  playerId: string;

  @Index()
  @Column({ length: 120 })
  name: string;

  @Column({
    type: 'decimal',
    precision: 6,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  points: number;

  @Index()
  @Column({ length: 30 })
  role: string;

  @Column({ name: 'secondary_roles', type: 'simple-json', nullable: true })
  secondaryRoles: string[] | null;

  @Column({ name: 'batting_hand', length: 40, nullable: true })
  battingHand: string | null;

  @Column({ name: 'bowling_style', length: 80, nullable: true })
  bowlingStyle: string | null;

  @Index()
  @Column({ name: 'player_type', length: 50, nullable: true })
  playerType: string | null;

  @Column({ length: 60, nullable: true })
  country: string | null;

  @Index()
  @Column({ name: 'squad_status', length: 30 })
  squadStatus: string;

  @Index()
  @Column({ name: 'team_code', type: 'varchar', length: 6, nullable: true })
  teamCode: string | null;

  @ManyToOne(() => IplTeam, (team) => team.players, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'team_code', referencedColumnName: 'code' })
  team: IplTeam | null;

  @Column({ name: 'typical_batting_position', nullable: true })
  typicalBattingPosition: number | null;

  @Column({ name: 'batting_position_median', nullable: true })
  battingPositionMedian: number | null;

  @Column({ name: 'batting_order_role', length: 80, nullable: true })
  battingOrderRole: string | null;

  @Column({ name: 'position_sample_innings', default: 0 })
  positionSampleInnings: number;

  @Column({ name: 'position_source', length: 60, nullable: true })
  positionSource: string | null;

  @Column({ name: 'position_confidence', length: 20, nullable: true })
  positionConfidence: string | null;

  @Column({ name: 'list_serial', nullable: true })
  listSerial: number | null;

  @Column({ name: 'set_number', nullable: true })
  setNumber: number | null;

  @Index()
  @Column({ name: 'set_code', length: 10, nullable: true })
  setCode: string | null;

  @Column({
    name: 'reserve_price_inr_lakh',
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  reservePriceInrLakh: number | null;

  @Column({ name: 'capped_status', length: 50, nullable: true })
  cappedStatus: string | null;

  @Column({
    name: 'recent_ipl_2024_2026',
    type: 'decimal',
    precision: 6,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  recentIpl20242026: number;

  @Column({
    name: 'ipl_career',
    type: 'decimal',
    precision: 6,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  iplCareer: number;

  @Column({
    type: 'decimal',
    precision: 6,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  international: number;

  @Column({ name: 'international_format', length: 20, nullable: true })
  internationalFormat: string | null;

  @Column({
    name: 'domestic_t20',
    type: 'decimal',
    precision: 6,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  domesticT20: number;

  @Column({ name: 'rating_status', length: 80, nullable: true })
  ratingStatus: string | null;

  @Column({ name: 'image_url', type: 'text', nullable: true })
  imageUrl: string | null;

  @Column({ name: 'image_source_url', type: 'text', nullable: true })
  imageSourceUrl: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
