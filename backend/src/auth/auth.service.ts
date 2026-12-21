import { ConflictException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'crypto';
import { Prisma } from '@prisma/client';
import { CourseListCache } from '../common/cache/course-list-cache.service';
import { PrismaService } from '../prisma/prisma.service';
import { DevLoginDto, LoginDto, RegisterDto, UpdateProfileDto } from './dto/auth.dto';
import { hashPassword, verifyPassword } from './password';

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  /** 없는 이메일로 로그인해도 응답 시간이 같도록 비교에 쓰는 더미 해시 */
  private dummyHash: Promise<string> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly courseListCache: CourseListCache,
  ) {}

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException('이미 가입된 이메일입니다.');

    const user = await this.prisma.user
      .create({ data: { email, nickname: dto.nickname, passwordHash: await hashPassword(dto.password) } })
      .catch((error: unknown) => {
        // 확인과 저장 사이에 같은 이메일이 먼저 가입한 경우
        if (isUniqueViolation(error)) {
          throw new ConflictException('이미 가입된 이메일입니다.');
        }
        throw error;
      });
    return this.issueToken(user.id, user.email, user.nickname);
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    const result = await verifyPassword(dto.password, user?.passwordHash ?? (await this.getDummyHash()));
    if (!user || !result.valid) {
      throw new UnauthorizedException('이메일 또는 비밀번호가 올바르지 않습니다.');
    }
    if (result.needsRehash) {
      // 예전 PBKDF2 해시는 로그인에 성공한 순간 scrypt로 바꿔 저장한다. 실패해도 로그인은 진행한다.
      try {
        await this.prisma.user.update({
          where: { id: user.id },
          data: { passwordHash: await hashPassword(dto.password) },
        });
      } catch (error) {
        this.logger.warn(`비밀번호 해시 갱신 실패 (user=${user.id}): ${(error as Error).message}`);
      }
    }
    return this.issueToken(user.id, user.email, user.nickname);
  }

  async devLogin(dto: DevLoginDto) {
    // 기존 계정과 같은 이메일을 만들기 위해 해시 방식(sha1 앞 10자리)은 바꾸지 않는다.
    const suffix = createHash('sha1').update(dto.deviceId).digest('hex').slice(0, 10);
    const email = `dev-${suffix}@tripick.local`;
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) return this.issueToken(existing.id, existing.email, existing.nickname);

    const user = await this.prisma.user
      .create({
        data: {
          email,
          nickname: 'TRIPICK 로컬 사용자',
          // 기기 로그인 계정은 비밀번호 로그인을 쓰지 않는다 → 아무도 모르는 임의 값
          passwordHash: await hashPassword(randomBytes(24).toString('hex')),
        },
      })
      .catch(async (error: unknown) => {
        // 같은 기기에서 동시에 두 번 요청한 경우 먼저 만든 계정을 쓴다.
        if (isUniqueViolation(error)) return this.prisma.user.findUniqueOrThrow({ where: { email } });
        throw error;
      });
    return this.issueToken(user.id, user.email, user.nickname);
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        nickname: true,
        travelStyle: true,
        duration: true,
        transport: true,
        createdAt: true,
      },
    });
    if (!user) throw new UnauthorizedException('사용자를 찾을 수 없습니다.');
    return user;
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    return this.prisma.user.update({
      where: { id: userId },
      data: dto,
      select: {
        id: true,
        email: true,
        nickname: true,
        travelStyle: true,
        duration: true,
        transport: true,
        createdAt: true,
      },
    });
  }

  async deleteAccount(userId: string) {
    await this.prisma.$transaction(async (tx) => {
      // User-created courses are part of the account and must not survive deletion.
      await tx.course.deleteMany({ where: { creatorId: userId } });
      await tx.user.delete({ where: { id: userId } });
    });
    this.courseListCache.invalidate();
    return { deleted: true };
  }

  private issueToken(id: string, email: string, nickname: string) {
    return {
      accessToken: this.jwtService.sign({ sub: id, email }),
      user: { id, email, nickname },
    };
  }

  private getDummyHash() {
    this.dummyHash ??= hashPassword(randomBytes(16).toString('hex'));
    return this.dummyHash;
  }
}
