import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { AppModule } from './app.module';
import cors from 'cors';

async function bootstrap() {
  process.env.TZ = process.env.TZ || 'UTC';

  const app = await NestFactory.create(AppModule);
  app.useWebSocketAdapter(new IoAdapter(app));

  app.use(
    cors({
      origin: true,
      methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
      allowedHeaders:
        'Content-Type,Accept,Authorization,X-Requested-With,x-razorpay-signature',
      credentials: true,
      preflightContinue: false,
      optionsSuccessStatus: 204,
    }),
  );

  app.getHttpAdapter().get('/health', (_req: unknown, res: any) => {
    res.status(200).json({ status: 'ok' });
  });

  const configService = app.get(ConfigService);
  const port = parseInt(
    process.env.PORT || configService.get<string>('PORT') || '5003',
    10,
  );
  await app.listen(port, '0.0.0.0');
  console.log(`Listening on port ${port}`);
}

bootstrap();
