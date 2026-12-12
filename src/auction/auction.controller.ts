import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../decorators/current-user.decorator';
import { AuthUser, JwtAuthGuard } from '../guards/jwt-auth.guard';
import {
  CreateRoomPayload,
  JoinRoomPayload,
} from './auction.types';
import { AuctionService } from './auction.service';

@Controller('auction/rooms')
@UseGuards(JwtAuthGuard)
export class AuctionController {
  constructor(private readonly auctionService: AuctionService) {}

  @Post()
  async createRoom(
    @CurrentUser() user: AuthUser,
    @Body() payload: CreateRoomPayload = {},
  ) {
    return {
      state: await this.auctionService.createRoom(user.id, payload || {}),
    };
  }

  @Post('join')
  async joinRoom(
    @CurrentUser() user: AuthUser,
    @Body() payload: JoinRoomPayload = {},
  ) {
    return {
      state: await this.auctionService.joinRoom(user.id, payload || {}),
    };
  }

  @Get(':code')
  async getState(
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
  ) {
    await this.auctionService.getRoomIdForMember(user.id, code);
    return { state: await this.auctionService.getState(code) };
  }

  @Get(':code/squad')
  async getMySquad(
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
  ) {
    return this.auctionService.getUserSquad(user.id, code);
  }

  @Post(':code/start')
  async startAuction(
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
  ) {
    return {
      state: await this.auctionService.startAuction(user.id, code),
    };
  }

  @Post(':code/next')
  async nextLot(
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
  ) {
    return {
      state: await this.auctionService.nextLot(user.id, code),
    };
  }

  @Post(':code/leave')
  async leaveRoom(
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
  ) {
    await this.auctionService.leaveRoom(user.id, code);
    return { ok: true };
  }

  @Post(':code/duel/join')
  async joinDuel(
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
  ) {
    return { state: await this.auctionService.joinDuel(user.id, code) };
  }

  @Post(':code/duel/claim')
  async claimDuelSlot(
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
  ) {
    return { state: await this.auctionService.claimDuelSlot(user.id, code) };
  }

  @Post(':code/duel/exit')
  async exitDuel(
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
  ) {
    return { state: await this.auctionService.exitDuel(user.id, code) };
  }
}
