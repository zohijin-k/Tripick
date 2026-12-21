import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { PrismaService } from '../../prisma/prisma.service';

const DB_CHECK_TIMEOUT_MS = 3000;

@ApiTags('health')
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: '서버·DB 상태 확인', description: 'DB에 SELECT 1을 보내 연결을 확인한다. DB가 응답하지 않으면 503.' })
  @ApiOkResponse({ schema: { example: { status: 'ok', service: 'tripick-backend', db: 'up' } } })
  @ApiServiceUnavailableResponse({ schema: { example: { status: 'error', service: 'tripick-backend', db: 'down' } } })
  async check(@Res({ passthrough: true }) res: Response) {
    const dbUp = await this.pingDatabase();
    if (!dbUp) res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return { status: dbUp ? 'ok' : 'error', service: 'tripick-backend', db: dbUp ? 'up' : 'down' };
  }

  private async pingDatabase() {
    let timer: NodeJS.Timeout | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), DB_CHECK_TIMEOUT_MS);
      });
      await Promise.race([this.prisma.$queryRaw`SELECT 1`, timeout]);
      return true;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }
}
