import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Namespace, Socket } from 'socket.io';
import { AuctionService } from './auction.service';
import {
  AuctionErrorEvent,
  BidPayload,
  RoomStatePayload,
} from './auction.types';
import { AuthUser } from '../guards/jwt-auth.guard';

const ROOM_CHANNEL_PREFIX = 'auction:room:';

function roomChannel(roomId: string): string {
  return `${ROOM_CHANNEL_PREFIX}${roomId}`;
}

interface SocketData {
  user?: AuthUser;
  auctionRooms?: Set<string>;
  auctionRoomId?: string;
}

@WebSocketGateway({
  namespace: '/auction',
  cors: { origin: true, credentials: true },
})
export class AuctionGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  private server: Namespace;

  private readonly logger = new Logger(AuctionGateway.name);

  /** roomId -> userId -> set of connected socket ids */
  private readonly presence = new Map<string, Map<string, Set<string>>>();

  constructor(
    private readonly auctionService: AuctionService,
    private readonly jwtService: JwtService,
  ) {}

  afterInit(server: Namespace): void {
    this.auctionService.setBroadcaster((roomId, event, payload) => {
      server.to(roomChannel(roomId)).emit(event, payload);
    });
    this.logger.log('Auction socket namespace ready at /auction');
  }

  handleConnection(client: Socket): void {
    try {
      const user = this.authenticate(client);
      const data = client.data as SocketData;
      data.user = user;
      data.auctionRooms = new Set();
      this.logger.debug(`Socket ${client.id} authenticated as ${user.email}`);
    } catch (error) {
      client.emit('auction:error', {
        code: 'UNAUTHORIZED',
        message: 'Authentication failed. Provide a valid access token.',
      } satisfies AuctionErrorEvent);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    const data = client.data as SocketData;
    const rooms = data.auctionRooms;
    if (!rooms || !data.user) return;

    rooms.forEach((roomId) => {
      this.removePresence(roomId, data.user.id, client.id);
      const remaining = this.presence.get(roomId)?.get(data.user.id);
      if (!remaining || remaining.size === 0) {
        this.server.to(roomChannel(roomId)).emit('room:presence', {
          roomId,
          userId: data.user.id,
          online: false,
        });
      }
    });
    rooms.clear();
  }

  @SubscribeMessage('auction:subscribe')
  async handleSubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: RoomStatePayload = {},
  ) {
    return this.guard(client, 'auction:subscribe', async () => {
      const user = this.requireUser(client);
      const roomId = await this.auctionService.getRoomIdForMember(
        user.id,
        payload?.code,
      );
      await this.enterRoom(client, roomId);
      (client.data as SocketData).auctionRoomId = roomId;
      return { ok: true };
    });
  }

  @SubscribeMessage('auction:bid')
  async handleBid(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: BidPayload = {},
  ) {
    return this.guard(client, 'auction:bid', async () => {
      const user = this.requireUser(client);
      const roomId = (client.data as SocketData).auctionRoomId;
      if (!roomId) {
        throw new Error('Subscribe to an auction room before bidding');
      }
      await this.auctionService.placeBidInRoom(user.id, payload || {}, roomId);
      return { ok: true };
    });
  }

  private authenticate(client: Socket): AuthUser {
    const token = this.extractToken(client);
    if (!token) {
      throw new Error('Missing access token');
    }

    const payload = this.jwtService.verify<{ sub?: string; email?: string }>(
      token,
    );
    if (!payload?.sub) {
      throw new Error('Malformed access token');
    }
    return { id: payload.sub, email: payload.email || '' };
  }

  private extractToken(client: Socket): string | null {
    const auth = client.handshake.auth as Record<string, unknown> | undefined;
    const query = client.handshake.query || {};
    const header = client.handshake.headers?.authorization;

    const candidates: unknown[] = [
      auth?.token,
      auth?.accessToken,
      query.token,
    ];
    if (typeof header === 'string' && header.startsWith('Bearer ')) {
      candidates.push(header.slice(7));
    }

    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate.trim()) {
        return candidate.replace(/^Bearer\s+/i, '').trim();
      }
    }
    return null;
  }

  private requireUser(client: Socket): AuthUser {
    const user = (client.data as SocketData).user;
    if (!user) {
      throw new Error('Socket is not authenticated');
    }
    return user;
  }

  private async enterRoom(client: Socket, roomId: string): Promise<void> {
    const data = client.data as SocketData;
    const channel = roomChannel(roomId);

    if (!client.rooms.has(channel)) {
      await client.join(channel);
    }
    data.auctionRooms?.add(roomId);

    const user = data.user;
    if (!user) return;

    let roomPresence = this.presence.get(roomId);
    if (!roomPresence) {
      roomPresence = new Map();
      this.presence.set(roomId, roomPresence);
    }

    let sockets = roomPresence.get(user.id);
    const isFirstSocket = !sockets || sockets.size === 0;
    if (!sockets) {
      sockets = new Set();
      roomPresence.set(user.id, sockets);
    }
    sockets.add(client.id);

    if (isFirstSocket) {
      this.server.to(channel).emit('room:presence', {
        roomId,
        userId: user.id,
        online: true,
      });
    }
  }

  private async exitRoom(client: Socket, roomId: string): Promise<void> {
    const data = client.data as SocketData;
    const channel = roomChannel(roomId);
    data.auctionRooms?.delete(roomId);
    await client.leave(channel);

    if (data.user) {
      this.removePresence(roomId, data.user.id, client.id);
      const remaining = this.presence.get(roomId)?.get(data.user.id);
      if (!remaining || remaining.size === 0) {
        this.server.to(channel).emit('room:presence', {
          roomId,
          userId: data.user.id,
          online: false,
        });
      }
    }
  }

  private removePresence(
    roomId: string,
    userId: string,
    socketId: string,
  ): void {
    const roomPresence = this.presence.get(roomId);
    if (!roomPresence) return;

    const sockets = roomPresence.get(userId);
    if (!sockets) return;
    sockets.delete(socketId);

    if (sockets.size === 0) {
      roomPresence.delete(userId);
    }
    if (roomPresence.size === 0) {
      this.presence.delete(roomId);
    }
  }

  private async guard<T>(
    client: Socket,
    event: string,
    action: () => Promise<T>,
  ): Promise<T | { ok: false; error: AuctionErrorEvent }> {
    try {
      return await action();
    } catch (error) {
      const httpStatus =
        typeof error?.getStatus === 'function' ? error.getStatus() : undefined;
      const payload: AuctionErrorEvent = {
        event,
        message:
          error?.message || 'Something went wrong while handling the request',
        code: httpStatus ? `HTTP_${httpStatus}` : 'AUCTION_ERROR',
        statusCode: httpStatus,
      };
      this.logger.warn(`${event} failed: ${payload.message}`);
      client.emit('auction:error', payload);
      return { ok: false, error: payload };
    }
  }
}
