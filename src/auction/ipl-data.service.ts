import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { Repository } from 'typeorm';
import { IplPlayer } from '../entities/ipl-player.entity';
import { IplSeasonConfig } from '../entities/ipl-season.entity';
import { IplTeam } from '../entities/ipl-team.entity';
import { AuctionFranchise, AuctionPoolPlayer } from './auction.types';
import {
  mapIplPlayerToSeedPlayer,
  mapIplTeamToFranchise,
} from './ipl-data.mapper';
import {
  RawIplPlayer,
  RawPlayersFile,
  RawTeamsFile,
} from './ipl-data.types';

const TEAMS_FILE = 'teams.json';
const PLAYERS_FILE = 'players_auction_ready.json';
const AUCTION_STATUS = 'auction_shortlist';

/**
 * Loads the real IPL 2027 retention/auction dataset into MySQL.
 *
 * The import is idempotent: teams are keyed by their short code, players by
 * their dataset `player_id`, and the season by its year. Re-running the app
 * updates those rows in place and never deletes unrelated data.
 */
@Injectable()
export class IplDataService implements OnModuleInit {
  private readonly logger = new Logger(IplDataService.name);
  private imported = false;
  private importPromise: Promise<void> | null = null;

  constructor(
    @InjectRepository(IplTeam)
    private readonly teamRepository: Repository<IplTeam>,
    @InjectRepository(IplPlayer)
    private readonly playerRepository: Repository<IplPlayer>,
    @InjectRepository(IplSeasonConfig)
    private readonly seasonRepository: Repository<IplSeasonConfig>,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.ensureImported();
    } catch (error) {
      // The reminder app must keep working even if the auction dataset cannot
      // be loaded. The auction endpoints retry and surface a clear error.
      this.logger.error(
        `IPL dataset import failed: ${(error as Error).message}`,
      );
    }
  }

  async ensureImported(): Promise<void> {
    if (this.imported) return;
    if (!this.importPromise) {
      this.importPromise = this.importDataset()
        .then(() => {
          this.imported = true;
        })
        .catch((error) => {
          this.importPromise = null;
          throw error;
        });
    }
    return this.importPromise;
  }

  async listFranchises(): Promise<AuctionFranchise[]> {
    await this.ensureImported();
    const teams = await this.teamRepository.find({ order: { code: 'ASC' } });
    return teams.map(mapIplTeamToFranchise);
  }

  async getAuctionPool(): Promise<AuctionPoolPlayer[]> {
    await this.ensureImported();
    const players = await this.playerRepository.find({
      where: { squadStatus: AUCTION_STATUS },
      order: { listSerial: 'ASC', name: 'ASC' },
    });
    return players.map((player) => ({
      ...mapIplPlayerToSeedPlayer(player),
      playerId: player.playerId,
    }));
  }

  async getDatasetCounts(): Promise<{
    season: number | null;
    teams: number;
    players: number;
    auctionShortlist: number;
    retained: number;
  }> {
    await this.ensureImported();
    const [season, teams, players, auctionShortlist, retained] =
      await Promise.all([
        this.seasonRepository.find({ order: { season: 'DESC' }, take: 1 }),
        this.teamRepository.count(),
        this.playerRepository.count(),
        this.playerRepository.count({ where: { squadStatus: AUCTION_STATUS } }),
        this.playerRepository.count({ where: { squadStatus: 'retained' } }),
      ]);
    return {
      season: season[0]?.season ?? null,
      teams,
      players,
      auctionShortlist,
      retained,
    };
  }

  private async importDataset(): Promise<void> {
    const teamsFile = this.readJson<RawTeamsFile>(TEAMS_FILE);
    const playersFile = this.readJson<RawPlayersFile>(PLAYERS_FILE);

    await this.importSeason(teamsFile, playersFile);
    await this.importTeams(teamsFile);
    await this.importPlayers(playersFile);

    this.logger.log(
      `Imported IPL ${teamsFile.season}: ${Object.keys(teamsFile.teams).length} teams, ${playersFile.players.length} players`,
    );
  }

  private async importSeason(
    data: RawTeamsFile,
    playersFile: RawPlayersFile,
  ): Promise<void> {
    await this.seasonRepository.upsert({
      season: data.season,
      currency: data.currency,
      purseUnit: data.purse_unit,
      auctionPursePerTeamCr: data.auction_purse_per_team_cr,
      maxSquadSize: data.max_squad_size,
      maxOverseasPlayersPerTeam: data.max_overseas_players_per_team,
      totalRetainedPlayers: data.total_retained_players,
      totalRetainedOverseasPlayers: data.total_retained_overseas_players,
      totalAvailableSlots: data.total_available_slots,
      totalAvailableOverseasSlots: data.total_available_overseas_slots,
      playersDatasetName: playersFile.dataset || null,
      playersDatasetCount: playersFile.player_count ?? playersFile.players.length,
      pointsScale: playersFile.points_scale || null,
      source: data.source || null,
    }, ['season']);
  }

  private async importTeams(data: RawTeamsFile): Promise<void> {
    const rows = Object.entries(data.teams).map(([code, team]) => ({
      code,
      teamName: team.team_name,
      season: data.season,
      purseRemainingCr: team.purse_remaining_cr,
      purseSpentOrCommittedCr: team.purse_spent_or_committed_cr,
      retainedPlayerCount: team.retained_player_count,
      retainedOverseasCount: team.retained_overseas_count,
      retainedIndianCount: team.retained_indian_count,
      availableSquadSlots: team.available_squad_slots,
      availableOverseasSlots: team.available_overseas_slots,
      availableIndianSlots: team.available_indian_slots,
      maxSquadSize: team.max_squad_size,
      maxOverseasPlayers: team.max_overseas_players,
      playerIds: team.player_ids || [],
    }));

    if (rows.length > 0) await this.teamRepository.upsert(rows, ['code']);
  }

  private async importPlayers(data: RawPlayersFile): Promise<void> {
    const rows = data.players.map((player) => this.toPlayerRow(player));
    if (rows.length === 0) return;

    await this.playerRepository.upsert(rows, ['playerId']);
  }

  private toPlayerRow(player: RawIplPlayer) {
    const battingPosition = player.batting_position;
    const auction = player.auction;
    const breakdown = player.points_breakdown;

    return {
      playerId: player.player_id,
      name: player.name,
      points: numberOrZero(player.points),
      role: player.role,
      secondaryRoles: player.secondary_roles || [],
      battingHand: player.batting_hand,
      bowlingStyle: player.bowling_style,
      playerType: player.player_type,
      country: player.country,
      squadStatus: player.squad_status,
      teamCode: player.team,
      typicalBattingPosition:
        battingPosition?.typical_batting_position ?? null,
      battingPositionMedian: battingPosition?.batting_position_median ?? null,
      battingOrderRole: battingPosition?.batting_order_role ?? null,
      positionSampleInnings: numberOrZero(
        battingPosition?.position_sample_innings,
      ),
      positionSource: battingPosition?.position_source ?? null,
      positionConfidence: battingPosition?.position_confidence ?? null,
      listSerial: auction?.list_serial ?? null,
      setNumber: auction?.set_number ?? null,
      setCode: auction?.set_code ?? null,
      reservePriceInrLakh: numberOrNull(auction?.reserve_price_inr_lakh),
      cappedStatus: auction?.capped_status ?? null,
      recentIpl20242026: numberOrZero(breakdown?.recent_ipl_2024_2026),
      iplCareer: numberOrZero(breakdown?.ipl_career),
      international: numberOrZero(breakdown?.international),
      internationalFormat: breakdown?.international_format ?? null,
      domesticT20: numberOrZero(breakdown?.domestic_t20),
      ratingStatus: player.rating_status,
      imageUrl: player.image_url,
      imageSourceUrl: player.image_source_url,
    };
  }

  private readJson<T>(filename: string): T {
    const candidates = [
      join(__dirname, 'data', filename),
      join(process.cwd(), 'src', 'auction', 'data', filename),
      join(process.cwd(), 'dist', 'auction', 'data', filename),
    ];
    const found = candidates.find((candidate) => existsSync(candidate));
    if (!found) {
      throw new Error(
        `IPL dataset file ${filename} was not found. Expected it under src/auction/data.`,
      );
    }
    return JSON.parse(readFileSync(found, 'utf8')) as T;
  }
}

function numberOrZero(value: number | null | undefined): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function numberOrNull(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
