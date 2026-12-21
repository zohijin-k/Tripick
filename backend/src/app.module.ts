import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module';
import { AppCacheModule } from './common/cache/cache.module';
import { HealthModule } from './common/health/health.module';
import { GLOBAL_THROTTLE, THROTTLE_MESSAGE } from './common/throttle';
import configuration from './config/configuration';
import { CoursesModule } from './courses/courses.module';
import { PrismaModule } from './prisma/prisma.module';
import { TourModule } from './tour/tour.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
    // 추적 키는 req.ip — Render 프록시 뒤에서는 main.ts의 trust proxy로 실제 클라이언트 IP가 된다.
    ThrottlerModule.forRoot({ throttlers: [GLOBAL_THROTTLE], errorMessage: THROTTLE_MESSAGE }),
    PrismaModule,
    AppCacheModule,
    AuthModule,
    HealthModule,
    CoursesModule,
    TourModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
