export interface RawBattingPosition {
  typical_batting_position: number | null;
  batting_position_median: number | null;
  batting_order_role: string | null;
  position_sample_innings: number | null;
  position_source: string | null;
  position_confidence: string | null;
}

export interface RawAuctionInfo {
  list_serial: number | null;
  set_number: number | null;
  set_code: string | null;
  reserve_price_inr_lakh: number | null;
  capped_status: string | null;
}

export interface RawPointsBreakdown {
  recent_ipl_2024_2026: number | null;
  ipl_career: number | null;
  international: number | null;
  international_format: string | null;
  domestic_t20: number | null;
}

export interface RawIplPlayer {
  player_id: string;
  name: string;
  points: number;
  role: string;
  secondary_roles: string[] | null;
  batting_hand: string | null;
  bowling_style: string | null;
  player_type: string | null;
  country: string | null;
  squad_status: string;
  team: string | null;
  batting_position: RawBattingPosition | null;
  auction: RawAuctionInfo | null;
  points_breakdown: RawPointsBreakdown | null;
  rating_status: string | null;
  image_url: string | null;
  image_source_url: string | null;
}

export interface RawIplTeam {
  team_name: string;
  purse_remaining_cr: number;
  purse_spent_or_committed_cr: number;
  retained_player_count: number;
  retained_overseas_count: number;
  retained_indian_count: number;
  available_squad_slots: number;
  available_overseas_slots: number;
  available_indian_slots: number;
  max_squad_size: number;
  max_overseas_players: number;
  player_ids: string[] | null;
}

export interface RawTeamsFile {
  season: number;
  currency: string;
  purse_unit: string;
  auction_purse_per_team_cr: number;
  max_squad_size: number;
  max_overseas_players_per_team: number;
  total_retained_players: number;
  total_retained_overseas_players: number;
  total_available_slots: number;
  total_available_overseas_slots: number;
  source?: Record<string, unknown> | null;
  teams: Record<string, RawIplTeam>;
}

export interface RawPlayersFile {
  dataset?: string;
  player_count?: number;
  points_scale?: string;
  players: RawIplPlayer[];
}
