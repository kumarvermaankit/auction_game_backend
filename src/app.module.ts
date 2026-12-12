import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthController } from './controllers/auth.controller';
import { AuthService } from './services/auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { User } from './entities/user.entity';
import { AuctionRoom } from './entities/auction-room.entity';
import { AuctionRoomMember } from './entities/auction-room-member.entity';
import { AuctionTeam } from './entities/auction-team.entity';
import { Auction } from './entities/auction.entity';
import { AuctionLot } from './entities/auction-lot.entity';
import { AuctionBid } from './entities/auction-bid.entity';
import { IplTeam } from './entities/ipl-team.entity';
import { IplPlayer } from './entities/ipl-player.entity';
import { IplSeasonConfig } from './entities/ipl-season.entity';
import { AuctionModule } from './auction/auction.module';

const ENTITIES = [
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
];

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET') || 'bidwar-dev-secret-change-me',
        signOptions: { expiresIn: '30d' },
      }),
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: (config.get<string>('DB_TYPE') || 'mysql') as
          | 'mysql'
          | 'mariadb',
        host: config.get<string>('DB_HOST') || 'localhost',
        port:
          Number.parseInt(config.get<string>('DB_PORT') || '', 10) || 3306,
        username: config.get<string>('DB_USERNAME') || 'root',
        password: config.get<string>('DB_PASSWORD') || '',
        database: config.get<string>('DB_DATABASE') || 'bidwar',
        timezone: 'Z',
        entities: ENTITIES,
        synchronize: true,
      }),
    }),
    TypeOrmModule.forFeature([User]),
    AuctionModule,
  ],
  controllers: [AppController, AuthController],
  providers: [AppService, AuthService, JwtAuthGuard],
})
export class AppModule {}
