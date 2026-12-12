import { BadRequestException } from '@nestjs/common';
import { AuctionGateway } from './auction.gateway';

function makeSocket(auth: Record<string, unknown> = { token: 'valid-token' }) {
  const rooms = new Set<string>();
  const socket: any = {
    id: 'socket-1',
    data: {},
    handshake: { auth, query: {}, headers: {} },
    rooms,
    join: jest.fn(async (channel: string) => {
      rooms.add(channel);
    }),
    leave: jest.fn(async (channel: string) => {
      rooms.delete(channel);
    }),
    emit: jest.fn(),
    disconnect: jest.fn(),
  };
  return socket;
}

function makeGateway() {
  const service = {
    setBroadcaster: jest.fn(),
    getRoomIdForMember: jest.fn(),
    placeBid: jest.fn(),
    placeBidInRoom: jest.fn(),
  };
  const jwt = {
    verify: jest.fn(),
  };
  const gateway = new AuctionGateway(service as any, jwt as any);

  const emit = jest.fn();
  const namespace = { to: jest.fn(() => ({ emit })) };
  (gateway as any).server = namespace;
  gateway.afterInit(namespace as any);

  return { gateway, service, jwt, namespace, emit };
}

describe('AuctionGateway', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('authenticates a socket from the handshake token', () => {
    const { gateway, jwt } = makeGateway();
    jwt.verify.mockReturnValue({ sub: 'user-1', email: 'ankit@example.com' });
    const socket = makeSocket();

    gateway.handleConnection(socket);

    expect(jwt.verify).toHaveBeenCalledWith('valid-token');
    expect(socket.data.user).toEqual({
      id: 'user-1',
      email: 'ankit@example.com',
    });
    expect(socket.disconnect).not.toHaveBeenCalled();
  });

  it('accepts a Bearer-prefixed token', () => {
    const { gateway, jwt } = makeGateway();
    jwt.verify.mockReturnValue({ sub: 'user-1', email: 'ankit@example.com' });
    const socket = makeSocket({ token: 'Bearer abc.def.ghi' });

    gateway.handleConnection(socket);

    expect(jwt.verify).toHaveBeenCalledWith('abc.def.ghi');
  });

  it('disconnects unauthenticated sockets', () => {
    const { gateway } = makeGateway();
    const socket = makeSocket({});

    gateway.handleConnection(socket);

    expect(socket.emit).toHaveBeenCalledWith(
      'auction:error',
      expect.objectContaining({ code: 'UNAUTHORIZED' }),
    );
    expect(socket.disconnect).toHaveBeenCalledWith(true);
  });

  it('subscribes a member to room broadcasts', async () => {
    const { gateway, service, jwt } = makeGateway();
    service.getRoomIdForMember.mockResolvedValue('room-2');
    jwt.verify.mockReturnValue({ sub: 'user-2', email: 'player@example.com' });
    const socket = makeSocket();
    gateway.handleConnection(socket);

    const result = await gateway.handleSubscribe(socket, { code: 'BID-2222' });

    expect(service.getRoomIdForMember).toHaveBeenCalledWith(
      'user-2',
      'BID-2222',
    );
    expect(socket.join).toHaveBeenCalledWith('auction:room:room-2');
    expect(result).toEqual({ ok: true });
  });

  it('routes a bid through the service without trusting client state', async () => {
    const { gateway, service, jwt } = makeGateway();
    const state = { room: { id: 'room-1' } } as any;
    service.placeBidInRoom.mockResolvedValue(state);
    jwt.verify.mockReturnValue({ sub: 'user-1', email: 'ankit@example.com' });
    const socket = makeSocket();
    gateway.handleConnection(socket);
    socket.data.auctionRoomId = 'room-1';

    const result = await gateway.handleBid(socket, {
      code: 'BID-1234',
      amount: 2.5,
    });

    expect(service.placeBidInRoom).toHaveBeenCalledWith('user-1', {
      code: 'BID-1234',
      amount: 2.5,
    }, 'room-1');
    expect(result).toEqual({ ok: true });
  });

  it('returns an auction:error and does not throw when the service rejects', async () => {
    const { gateway, service, jwt } = makeGateway();
    service.placeBidInRoom.mockRejectedValue(new BadRequestException('Purse too small'));
    jwt.verify.mockReturnValue({ sub: 'user-1', email: 'ankit@example.com' });
    const socket = makeSocket();
    gateway.handleConnection(socket);
    socket.data.auctionRoomId = 'room-1';

    const result = await gateway.handleBid(socket, { code: 'BID-1234' });

    expect(result).toMatchObject({ ok: false });
    expect(socket.emit).toHaveBeenCalledWith(
      'auction:error',
      expect.objectContaining({
        event: 'auction:bid',
        message: 'Purse too small',
        statusCode: 400,
      }),
    );
  });

  it('broadcasts service events to the room channel', () => {
    const { service, namespace, emit } = makeGateway();
    const broadcaster = service.setBroadcaster.mock.calls[0][0];

    broadcaster('room-9', 'auction:timer', { timeLeftMs: 4200 });

    expect(namespace.to).toHaveBeenCalledWith('auction:room:room-9');
    expect(emit).toHaveBeenCalledWith('auction:timer', {
      timeLeftMs: 4200,
    });
  });

  it('marks presence online/offline when sockets join and disconnect', async () => {
    const { gateway, service, jwt } = makeGateway();
    jwt.verify.mockReturnValue({ sub: 'user-1', email: 'ankit@example.com' });
    const socket = makeSocket();
    gateway.handleConnection(socket);

    service.getRoomIdForMember.mockResolvedValue('room-1');
    await gateway.handleSubscribe(socket, { code: 'BID-1234' });
    expect(socket.join).toHaveBeenCalledWith('auction:room:room-1');

    gateway.handleDisconnect(socket);

    expect(socket.leave).not.toHaveBeenCalled();
    expect(service.setBroadcaster).toHaveBeenCalled();
  });
});
