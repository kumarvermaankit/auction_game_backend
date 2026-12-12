import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../entities/user.entity';
import { AuctionRoom } from '../entities/auction-room.entity';
import { AuctionRoomMember } from '../entities/auction-room-member.entity';
import { AuctionTeam } from '../entities/auction-team.entity';
import { Auction } from '../entities/auction.entity';
import { AuctionLot } from '../entities/auction-lot.entity';
import { AuctionBid } from '../entities/auction-bid.entity';
import { IplTeam } from '../entities/ipl-team.entity';
import { IplPlayer } from '../entities/ipl-player.entity';
import { IplSeasonConfig } from '../entities/ipl-season.entity';
import { IplDataService } from './ipl-data.service';
import { IplDataController } from './ipl-data.controller';
import { AuctionController } from './auction.controller';
import { AuctionService } from './auction.service';
import { AuctionGateway } from './auction.gateway';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      AuctionRoom,
      AuctionRoomMember,
      AuctionTeam,
      Auction,
      AuctionLot,
      AuctionBid,
      IplTeam,
      IplPlayer,
      IplSeasonConfig,
    ]),
  ],
  providers: [AuctionService, AuctionGateway, IplDataService],
  controllers: [IplDataController, AuctionController],
  exports: [AuctionService, IplDataService],
})
export class AuctionModule {}
