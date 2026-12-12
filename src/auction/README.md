# Auction backend

Socket.IO auction engine for the BIDWAR prototype in `ipl-auction/`. The UI is
unchanged; this module is the server-authoritative backend it can connect to.

## Layout

| File | Purpose |
| --- | --- |
| `auction.gateway.ts` | `/auction` namespace, JWT handshake auth, room channels, presence |
| `auction.service.ts` | Room/auction state machine, bidding, CPU bidders, timers |
| `auction.seed.ts` | Room defaults and limits (real franchises/players come from MySQL) |
| `ipl-data.service.ts` | Idempotent import of the real season/team/player JSON |
| `ipl-data.mapper.ts` | Real-player and real-franchise auction presentation mapping |
| `data/` | Source JSON snapshots for IPL 2027 |
| `auction.utils.ts` | Room codes, bid ladder, max-bid rules, CPU valuations |
| `auction.types.ts` | Domain and socket payload types |
| `../entities/auction-*.entity.ts` | TypeORM entities and foreign keys |
| `../entities/decimal.transformer.ts` | MySQL `DECIMAL` → JS number |

## Data model

```
users ──< auction_rooms            (host_id)
users ──< auction_room_members >── auction_rooms
users ──< auction_teams            (user_id nullable for CPU teams)
auction_rooms ──< auction_teams
auction_rooms ──1 auctions
auctions ──< auction_lots
auctions ──< auction_bids
auction_lots ──< auction_bids
auction_teams ──< auction_lots     (sold_to_team_id)
auction_teams ──< auction_bids
auction_teams ──< auctions         (current_bidder_team_id)
ipl_season_configs ── season purse, squad and dataset metadata
ipl_teams ──< ipl_players          (team_code; retained players)
ipl_players ──< auction_lots       (player_id; auction shortlist snapshots)
```

All relationships use real foreign keys. Deleting a room cascades through its
members, teams, lots, and bids. Deleting a user cascades hosted rooms and
memberships, while their teams/bids are kept with `user_id = NULL`.

Money columns are `DECIMAL(10,2)` and are normalised to numbers by
`decimalTransformer`.

At startup, `IplDataService` idempotently imports the season metadata, all 10
franchises, and all 466 players. `ipl_players` stores all fields from the player
JSON, including nested batting-position, auction, and points-breakdown fields;
`ipl_teams` stores every team field, including its retained `player_ids`.
Existing rows are updated by their stable season/team/player IDs; unrelated
reminder data is not touched.

The auction pool is the 282 players whose `squad_status` is
`auction_shortlist`. Retained players are stored and linked to their franchise
but are not re-auctioned. The auction uses each real player's supplied `points`
value and maps reserve price from lakh to crore; players without a reserve price
open at ₹0.20 Cr.

## Connecting

The namespace is `/auction` and the JWT is read from the handshake `auth` object
(or an `Authorization: Bearer …` header).

```js
import { io } from 'socket.io-client';

const socket = io('http://localhost:5003/auction', {
  auth: { token: accessToken },
});
```

Get `accessToken` from `POST /auth/login` or `POST /auth/register`; both return
`{ success, user, token }`.

Every handler also returns an acknowledgement object when the client passes a
callback. Errors are emitted as `auction:error` and returned as
`{ ok: false, error }`.

## Client → server

| Event | Payload | Notes |
| --- | --- | --- |
| `room:list` | — | Waiting rooms, newest first |
| `room:create` | `{ name?, team?, settings?, fillCpu? }` | Creator becomes host and owns a team |
| `room:join` | `{ code, team? }` | Room must be `waiting` |
| `room:leave` | `{ code }` | Host cannot leave; cannot leave a live auction |
| `room:state` | `{ code }` | Fetch and subscribe to a room |
| `auction:state` | `{ code }` | Alias for `room:state` |
| `auction:start` | `{ code }` | Host only; fills CPU teams if `fillCpu` |
| `auction:bid` | `{ code, amount?, increment? }` | See bidding rules |
| `auction:next-lot` | `{ code }` | Host only; skips the sold/unsold banner |

Settings:

```ts
{
  startingPurse?: number; // 10 – 500, default 100 (₹ Cr)
  squadSize?: number;     // 5 – 15, default 11
  bidTimer?: number;      // 5 – 30 seconds, default 12
  maxTeams?: number;      // 2 – 10, default 8
  cpuDifficulty?: 'casual' | 'sharp' | 'ruthless';
}
```

### Bidding rules

- The server owns the current bid, timer, purses, squads and bid history.
- If `amount` is omitted, the server applies the next legal increment:
  `+0.10` below 1, `+0.25` below 3, `+0.50` below 6, `+0.75` below 10, `+1` after.
- The opening bid is the player's base price.
- A team cannot outbid itself, exceed its purse reserve, or exceed squad size.
- Anti-snipe: a bid placed with less than 5.5 seconds left raises the time
  remaining to 5.5 seconds (never above the room's `bidTimer`).
- A lot is sold to the leading team when the timer expires, or goes unsold if
  nobody bid. The next lot starts automatically after a 6-second sold banner,
  or immediately when the host emits `auction:next-lot`.

### Squad points and composition

Every player has a deterministic `points` value derived from their seeded
caliber stats (runs, strike rate, average, wickets, economy, best figures,
matches), tier and base price. The value is stored on the lot so historical
auctions keep the same rating.

Teams are split into three departments:

| Department | Players |
| --- | --- |
| `bat` | Batters and wicket-keepers |
| `bowl` | Pacers and spinners |
| `all` | All-rounders |

The required minimums scale with the number of players in the squad: roughly
40% batters, 40% bowlers and 20% all-rounders, with at least one batter and one
bowler from two players upward and at least one all-rounder from three players
upward. A one-player squad has no department requirement yet.

**A team's player points only count when it meets every department minimum.**
`AuctionTeamState` exposes `squadPoints` (the gross total), `points` (the
counted total, zero when the composition is invalid), `requirements`,
`departmentCounts` and `compositionMet`.

At the end of the auction, `auction:completed` ranks qualified teams by
`points`, then breaks ties by gross points, squad size and spend. The
`champion` field is the highest-scoring qualified team, or `null` if no team
met its composition minimums.

CPU teams use the same rule when bidding: they avoid a pick that would make the
remaining department minimums impossible to complete with their open squad
slots.

## Server → room

Sockets join `auction:room:<roomId>` after create/join/state. The server emits:

| Event | Payload |
| --- | --- |
| `room:created` | `AuctionState` (to creator) |
| `room:member-joined` / `room:member-left` | `AuctionState` / `{ roomId, userId }` |
| `room:presence` | `{ roomId, userId, online }` |
| `auction:started` | `AuctionState` |
| `auction:state` | `AuctionState` |
| `auction:lot-started` | `AuctionState` |
| `auction:bid` | `{ bid: AuctionBidState, state: AuctionState }` |
| `auction:timer` | `{ lotEndsAt, timeLeftMs, currentBid, … }` (about 1/sec) |
| `auction:lot-result` | `{ result: 'sold' \| 'unsold', lot, team, state }` |
| `auction:completed` | `{ state, standings, champion }` |
| `auction:error` | `{ event?, message, code?, statusCode? }` |

`AuctionState` contains the room, settings, teams with purses, squads, points
and composition requirements, the member list, every lot, the current lot, and
the latest 20 bids.

## Configuration

Database settings are read from the environment file through `ConfigService`:
`DB_TYPE`, `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD` and `DB_DATABASE`.
Copy `.env.example` to `.env` and fill in the values for your database.

## Testing

Unit tests (no database required):

```bash
npx jest src/auction
```

Build:

```bash
npm run build
```

Manual smoke test against a running server:

1. Register or log in and copy `token` from the response.
2. Connect to `http://localhost:5003/auction` with `auth: { token }`.
3. Emit `room:create` with `{ name: 'Test room' }`.
4. Emit `auction:start` with the returned `state.room.code`.
5. Emit `auction:bid` and watch `auction:bid`, `auction:timer`, and
   `auction:lot-result` arrive.

> **Database warning:** `AppModule` uses `synchronize: true`. Starting the app
> will create the `auction_*` tables in whichever database `.env` points at.
> Point `DB_*` at a development database before booting.

## Current limitations

- Timers live in process memory. Run a single instance, or move the timer/state
  machine into a shared store before scaling horizontally.
- Bids are guarded by a per-room async queue. Multi-instance deployments would
  need a database transaction or distributed lock instead.
- Bids, purses, and lots are written in separate statements, so a mid-write
  database failure is not rolled back atomically yet.
