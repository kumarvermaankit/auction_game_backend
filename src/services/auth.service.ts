import {
  Injectable,
  Logger,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { User } from '../entities/user.entity';

export interface JwtPayload {
  sub: string;
  email: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly jwtService: JwtService,
  ) {}

  async register(data: {
    email: string;
    password: string;
    name: string;
    phone?: string;
  }): Promise<{ user: Partial<User>; token: string }> {
    const email = data.email?.trim().toLowerCase();
    if (!email || !data.password || !data.name?.trim()) {
      throw new BadRequestException('Email, password, and name are required');
    }
    if (data.password.length < 6) {
      throw new BadRequestException('Password must be at least 6 characters');
    }

    const existing = await this.userRepository.findOne({ where: { email } });
    if (existing) {
      throw new ConflictException(
        'Account with this email already exists. Please log in.',
      );
    }

    const passwordHash = await bcrypt.hash(data.password, 10);
    const user = await this.userRepository.save(
      this.userRepository.create({
        email,
        passwordHash,
        name: data.name.trim(),
        country: 'IN',
        preferredContactMethod: 'email',
        isActive: true,
        plan: 'free',
      }),
    );

    this.logger.log(`Registered user: ${user.id} email=${email}`);
    return { user: this.sanitize(user), token: this.sign(user) };
  }

  async login(
    email: string,
    password: string,
  ): Promise<{ user: Partial<User>; token: string }> {
    if (!email || !password) {
      throw new BadRequestException('Email and password are required');
    }
    const user = await this.userRepository.findOne({
      where: { email: email.trim().toLowerCase() },
    });
    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    this.logger.log(`User logged in: ${user.id}`);
    return { user: this.sanitize(user), token: this.sign(user) };
  }

  async getProfile(userId: string): Promise<Partial<User>> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');
    return this.sanitize(user);
  }

  private sign(user: User): string {
    const payload: JwtPayload = { sub: user.id, email: user.email };
    return this.jwtService.sign(payload);
  }

  private sanitize(user: User): Partial<User> {
    const { passwordHash, ...rest } = user;
    return rest;
  }
}
