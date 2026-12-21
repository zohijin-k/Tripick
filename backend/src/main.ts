import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

const logger = new Logger('Bootstrap');

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Render는 프록시 1단 뒤에서 동작한다. 가장 가까운 프록시가 붙인 X-Forwarded-For만 믿어
  // req.ip(요청 제한 기준)가 실제 클라이언트 IP가 되게 한다.
  app.set('trust proxy', 1);
  app.use(
    helmet({
      // JSON API이므로 다른 출처(웹·앱)에서 응답을 읽을 수 있어야 한다. 접근 제어는 CORS가 담당한다.
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  const allowedOrigins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  // 개발: origin 설정이 없으면 전체 허용(RN 실기기/시뮬레이터, 웹 MVP 모두 접근 가능).
  // 배포: CORS_ORIGINS 환경변수로 허용 도메인을 제한한다.
  app.enableCors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });

  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();

  const swaggerConfig = new DocumentBuilder()
    .setTitle('TRIPICK Backend API')
    .setDescription(
      'TRIPICK NestJS 백엔드 — 걷기 코스·GPS 체크인·리뷰·TRIPICK Score 랭킹, TourAPI 프록시.\n\n' +
        '인증이 필요한 API는 POST /api/auth/dev-login 으로 받은 accessToken을 Authorize에 넣어 호출한다.',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api-docs', app, document);

  const port = process.env.PORT ?? 3000;
  await app.listen(port);
  logger.log(`TRIPICK Backend running on http://localhost:${port}/api (docs: http://localhost:${port}/api-docs)`);
}

bootstrap().catch((error: unknown) => {
  logger.error('서버를 시작하지 못했습니다.', error instanceof Error ? error.stack : String(error));
  process.exit(1);
});
