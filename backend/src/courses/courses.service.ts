import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CourseListCache } from '../common/cache/course-list-cache.service';
import { PrismaService } from '../prisma/prisma.service';
import { CheckInDto, CreateCourseDto, CreateReviewDto, SpotDto } from './dto/course.dto';

type Tx = Prisma.TransactionClient;
/**
 * 랭킹 정렬: TRIPICK 점수 → 수행자 수 → 조회자 수 순으로 비교한다.
 * 점수가 100점 상한에 함께 걸려 동점이 되면, 더 많이 걸어 보고 더 많이 찾아본 코스가 앞선다.
 */
export function compareRanking(
  a: { tripickScore: { totalScore: number }; performers: number; viewerCount: number },
  b: { tripickScore: { totalScore: number }; performers: number; viewerCount: number },
): number {
  return (
    b.tripickScore.totalScore - a.tripickScore.totalScore ||
    b.performers - a.performers ||
    b.viewerCount - a.viewerCount
  );
}

type CourseWithData = NonNullable<Awaited<ReturnType<CoursesService['loadCourse']>>>;
type CourseDto = ReturnType<CoursesService['toCourseDto']>;
interface CachedCourse {
  creatorId: string | null;
  dto: CourseDto;
}

const REVIEW_FULL_WEIGHT_COMPLETION = 70;
const REVIEW_PARTIAL_WEIGHT = 1 / 3;
/** 앱 TraceScreen의 MAX_HUMAN_SPEED_MPS와 같은 값 (40m/s = 144km/h) */
const MAX_HUMAN_SPEED_MPS = 40;
const MAX_HUMAN_SPEED_KMH = MAX_HUMAN_SPEED_MPS * 3.6;
const CHECK_IN_RADIUS_M = 50;
/** 두 장소 모두 반경 50m 안에서 체크인할 수 있으므로 장소 간 거리에서 최대 100m를 빼고 속도를 본다. */
const CHECK_IN_DISTANCE_SLACK_M = CHECK_IN_RADIUS_M * 2;
/** 앱 utils/courseMetrics.ts의 MIN_VERIFIED_PERFORMERS와 같은 값 */
const MIN_VERIFIED_PERFORMERS = 5;
const HANOK_CENTER = { lat: 35.8146, lng: 127.1523 };
const HANOK_CORE_RADIUS_M = 600;
// 숨은 전주 보너스 = 분산 보너스(한옥 코어 외 코스) + 발굴 보너스(검증된 숨은 스팟)
const DISPERSION_BONUS = 0.2; // 한옥마을 코어 외 코스 +20%
const HIDDEN_SPOT_BONUS = 0.1; // 검증된 숨은 스팟 1개당 +10%
const HIDDEN_SPOT_BONUS_CAP = 0.2; // 발굴 보너스 상한 +20%
const HIDDEN_SPOT_VERIFY_THRESHOLD = 2; // 코스 제작자를 뺀 GPS 체크인 2회 이상이어야 "검증된" 숨은 스팟

@Injectable()
export class CoursesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly courseListCache: CourseListCache,
  ) {}

  /** 전체 코스: 검증 랭킹(수행자 5명↑·평점 있음) 코스가 먼저, 그 안에서 랭킹 순 */
  async findAll() {
    const courses = await this.listCourses();
    return [...courses]
      .sort((a, b) => Number(b.dto.isVerified) - Number(a.dto.isVerified) || compareRanking(a.dto, b.dto))
      .map((course) => course.dto);
  }

  /** 검증 랭킹: 앱과 같은 기준(수행자 5명 이상 + 평점 있음)을 통과한 코스만 점수 순 */
  async findRanking() {
    const courses = await this.listCourses();
    return courses
      .filter((course) => course.dto.isVerified)
      .sort((a, b) => compareRanking(a.dto, b.dto))
      .map((course) => course.dto);
  }

  async findMine(userId: string) {
    const courses = await this.listCourses();
    return courses.filter((course) => course.creatorId === userId).map((course) => course.dto);
  }

  async findNearby(userId: string, lat: number, lng: number, radius: number) {
    const [user, courses] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { travelStyle: true } }),
      this.listCourses(),
    ]);

    return courses
      .map(({ dto }) => {
        const distances = dto.spots
          .filter((spot) => spot.lat != null && spot.lng != null)
          .map((spot) => this.distanceMeters(lat, lng, spot.lat!, spot.lng!));
        const distanceMeters = distances.length > 0 ? Math.min(...distances) : Number.POSITIVE_INFINITY;
        const preferenceBonus = user?.travelStyle === dto.theme ? 20 : 0;
        return { ...dto, distanceMeters, preferenceBonus };
      })
      .filter((course) => course.distanceMeters <= radius)
      .sort((a, b) =>
        b.preferenceBonus - a.preferenceBonus ||
        a.distanceMeters - b.distanceMeters ||
        b.tripickScore.totalScore - a.tripickScore.totalScore,
      )
      .slice(0, 5);
  }

  /**
   * 코스 상세를 본 사람으로 기록한다 (동점 정렬용). 같은 사람은 한 번만, 제작자 본인은 세지 않는다.
   * 순위 계산에만 쓰이고 즉시성이 필요 없어, 목록 캐시는 비우지 않는다 (최대 30초 뒤 반영).
   */
  async recordView(courseId: string, userId: string) {
    const course = await this.prisma.course.findUnique({ where: { id: courseId }, select: { creatorId: true } });
    if (!course) throw new NotFoundException('코스를 찾을 수 없습니다.');
    if (course.creatorId !== userId) {
      await this.prisma.courseView.upsert({
        where: { courseId_userId: { courseId, userId } },
        create: { courseId, userId },
        update: {},
      });
    }
    return { recorded: course.creatorId !== userId };
  }

  async findOne(id: string) {
    const course = await this.loadCourse(id);
    if (!course) throw new NotFoundException('코스를 찾을 수 없습니다.');
    return this.toCourseDto(course);
  }

  async create(userId: string, dto: CreateCourseDto) {
    const existing = dto.id
      ? await this.prisma.course.findUnique({ where: { id: dto.id }, include: { spots: true } })
      : null;
    // 시드 코스는 creatorId가 null이라 누구의 코스도 아니다 → 수정 불가
    if (existing && existing.creatorId !== userId) {
      throw new ForbiddenException('내가 만든 코스만 수정할 수 있습니다.');
    }

    const courseData = {
      title: dto.title,
      area: dto.area,
      theme: dto.theme,
      distance: dto.distance,
      transport: dto.transport,
      recommendationReasons: dto.recommendationReasons ?? [],
    };

    if (!existing) {
      // 같은 ID로 동시에 만들면 한쪽은 P2002 → 전역 필터가 409로 응답한다.
      const created = await this.prisma.course.create({
        data: {
          ...(dto.id ? { id: dto.id } : {}),
          ...courseData,
          creatorId: userId,
          spots: { create: dto.spots.map((spot, order) => this.toSpotData(spot, order)) },
        },
        include: this.courseInclude(),
      });
      this.courseListCache.invalidate();
      return this.toCourseDto(created);
    }

    // 스팟을 지우고 다시 만들면 다른 사용자의 체크인까지 연쇄 삭제된다.
    // 같은 장소는 그 자리에서 고치고, 빠진 장소만 삭제한다.
    const remaining = [...existing.spots];
    const planned = dto.spots.map((spot, order) => {
      const index = remaining.findIndex((item) => this.isSamePlace(item, spot));
      const kept = index >= 0 ? remaining.splice(index, 1)[0] : null;
      const data = this.toSpotData(spot, order);
      // 앱이 서버 스팟 ID로 다시 보내도 처음 저장한 원본 ID를 유지한다.
      return { id: kept?.id, data: kept ? { ...data, sourceSpotId: kept.sourceSpotId } : data };
    });

    const updated = await this.prisma.$transaction(async (tx) => {
      // 진행 중인 체크인과 엇갈리지 않도록 이 코스의 트레이스를 먼저 잠근다 (체크인도 트레이스를 먼저 잠근다).
      await tx.$queryRaw`SELECT id FROM "TraceSession" WHERE "courseId" = ${existing.id} ORDER BY id FOR UPDATE`;
      await tx.courseSpot.deleteMany({ where: { id: { in: remaining.map((spot) => spot.id) } } });
      for (const { id, data } of planned) {
        if (id) await tx.courseSpot.update({ where: { id }, data });
        else await tx.courseSpot.create({ data: { ...data, courseId: existing.id } });
      }
      // 장소 수가 바뀌면 저장된 완주율도 남은 체크인에 맞춘다.
      const traces = await tx.traceSession.findMany({
        where: { courseId: existing.id },
        include: { _count: { select: { checkIns: true } } },
      });
      const traceIdsByCount = new Map<number, string[]>();
      for (const { id, _count } of traces) {
        traceIdsByCount.set(_count.checkIns, [...(traceIdsByCount.get(_count.checkIns) ?? []), id]);
      }
      const now = new Date();
      for (const [count, ids] of traceIdsByCount) {
        const completionRate = this.completionRate(count, planned.length);
        if (completionRate === 100) {
          // 남은 장소를 모두 들렀다면 지금 완주한 것으로 기록하고, 이미 완주 시각이 있으면 그대로 둔다.
          await tx.traceSession.updateMany({ where: { id: { in: ids } }, data: { completionRate } });
          await tx.traceSession.updateMany({
            where: { id: { in: ids }, completedAt: null },
            data: { completedAt: now },
          });
        } else {
          await tx.traceSession.updateMany({
            where: { id: { in: ids } },
            data: { completionRate, completedAt: null },
          });
        }
      }
      return tx.course.update({
        where: { id: existing.id },
        data: courseData,
        include: this.courseInclude(),
      });
    });
    this.courseListCache.invalidate();
    return this.toCourseDto(updated);
  }

  private toSpotData(spot: SpotDto, order: number) {
    return {
      sourceSpotId: spot.id,
      name: spot.name,
      category: spot.category,
      lat: spot.lat,
      lng: spot.lng,
      address: spot.address,
      imageUrl: spot.imageUrl,
      contentId: spot.contentId,
      isHidden: spot.isHidden ?? false,
      order,
    };
  }

  /** ID가 같아도 체크인 반경보다 멀리 옮겼으면 다른 장소로 보고 이전 체크인을 잇지 않는다. */
  private isSamePlace(
    saved: { id: string; sourceSpotId: string | null; lat: number | null; lng: number | null },
    spot: SpotDto,
  ) {
    if (!spot.id || (saved.id !== spot.id && saved.sourceSpotId !== spot.id)) return false;
    if (saved.lat == null || saved.lng == null) return true;
    return this.distanceMeters(saved.lat, saved.lng, spot.lat, spot.lng) <= CHECK_IN_RADIUS_M;
  }

  /** 내가 만든 코스만 삭제 가능 (시드 코스는 creatorId가 없어 삭제 불가) */
  async remove(courseId: string, userId: string) {
    const course = await this.prisma.course.findUnique({ where: { id: courseId }, select: { creatorId: true } });
    if (!course) throw new NotFoundException('코스를 찾을 수 없습니다.');
    if (course.creatorId !== userId) {
      throw new ForbiddenException('내가 만든 코스만 삭제할 수 있습니다.');
    }
    await this.prisma.course.delete({ where: { id: courseId } });
    this.courseListCache.invalidate();
    return { deleted: true };
  }

  /** 리뷰의 완주율·가중치는 저장값이 아니라 작성자의 현재 GPS 체크인 상태로 계산해 내려준다. */
  async getReviews(courseId: string) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { creatorId: true, _count: { select: { spots: true } } },
    });
    if (!course) throw new NotFoundException('코스를 찾을 수 없습니다.');
    const reviews = await this.prisma.review.findMany({
      where: { courseId },
      include: { user: { select: { nickname: true } } },
      orderBy: { createdAt: 'desc' },
    });
    const verifiedSpotsByUser = await this.verifiedSpotCountByUser(
      courseId,
      reviews.map((review) => review.userId),
    );
    return reviews.map((review) => {
      const { completionRate, weight } = this.reviewWeight(
        verifiedSpotsByUser.get(review.userId) ?? 0,
        course._count.spots,
        review.userId === course.creatorId,
      );
      return {
        id: review.id,
        courseId: review.courseId,
        rating: review.rating,
        comment: review.comment,
        completionRate,
        weight,
        authorName: review.user.nickname,
        createdAt: review.createdAt.toISOString(),
      };
    });
  }

  async createReview(courseId: string, userId: string, dto: CreateReviewDto) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { creatorId: true, _count: { select: { spots: true } } },
    });
    if (!course) throw new NotFoundException('코스를 찾을 수 없습니다.');
    const verified = await this.verifiedSpotCountByUser(courseId, [userId]);
    // 저장값은 작성 시점의 기록이다. 공개 지표는 읽을 때 현재 체크인 상태로 다시 계산한다.
    const { completionRate, weight } = this.reviewWeight(
      verified.get(userId) ?? 0,
      course._count.spots,
      course.creatorId === userId,
    );
    const data = { rating: dto.rating, comment: dto.comment ?? '', completionRate, weight };
    const review = await this.prisma.review.upsert({
      where: { courseId_userId: { courseId, userId } },
      update: data,
      create: { courseId, userId, ...data },
    });
    this.courseListCache.invalidate();
    return review;
  }

  async getTrace(courseId: string, userId: string) {
    await this.assertCourse(courseId);
    const trace = await this.getOrCreateTrace(courseId, userId);
    return this.toTraceDto(trace);
  }

  async checkIn(courseId: string, userId: string, dto: CheckInDto) {
    const spots = await this.loadSpots(courseId);
    const spot = spots.find((item) => item.id === dto.spotId || item.sourceSpotId === dto.spotId);
    if (!spot) throw new NotFoundException('체크인할 장소를 찾을 수 없습니다.');

    const isManual = dto.isManual === true;
    if (!isManual && (spot.lat == null || spot.lng == null)) {
      throw new BadRequestException('목적지 좌표가 없어 GPS 체크인을 검증할 수 없습니다.');
    }

    // 위치 정직성: 신규 클라는 파생값(distanceMeters·speedKmh)만 전송.
    // 구버전 APK가 lat/lng를 보내면 검증 계산에만 쓰고 원좌표는 저장하지 않는다.
    const distanceMeters =
      dto.distanceMeters ??
      (dto.lat != null && dto.lng != null && spot.lat != null && spot.lng != null
        ? this.distanceMeters(dto.lat, dto.lng, spot.lat, spot.lng)
        : isManual
          ? 0
          : null);
    const speedKmh = dto.speedKmh ?? null;
    if (!isManual) {
      if (distanceMeters == null) {
        throw new BadRequestException('체크인 거리 정보가 없어 GPS 체크인을 검증할 수 없습니다.');
      }
      if (distanceMeters > CHECK_IN_RADIUS_M) {
        throw new BadRequestException(`체크인 가능 거리(${CHECK_IN_RADIUS_M}m)를 벗어났습니다. 현재 거리: ${Math.round(distanceMeters)}m`);
      }
      if (speedKmh != null && speedKmh > MAX_HUMAN_SPEED_KMH) {
        throw new BadRequestException('비정상 이동 속도가 감지되어 체크인을 거부했습니다.');
      }
    }

    await this.getOrCreateTrace(courseId, userId);
    const result = await this.prisma.$transaction(async (tx) => {
      // 같은 사용자의 체크인·완주 처리를 한 줄로 세워 완주율과 완주 시각이 어긋나지 않게 한다.
      const trace = await this.lockTrace(tx, courseId, userId);
      const checkIns = await tx.checkIn.findMany({
        where: { traceSessionId: trace.id },
        select: {
          spotId: true,
          isManual: true,
          createdAt: true,
          spot: { select: { lat: true, lng: true } },
        },
      });
      const now = new Date();

      if (!isManual) this.assertPlausibleMove(checkIns, spot, now);

      const existingCheckIn = checkIns.find((checkIn) => checkIn.spotId === spot.id);
      // 체험 체크인이 이미 GPS로 검증된 기록을 덮어쓰지 않는다.
      if (!(isManual && existingCheckIn && !existingCheckIn.isManual)) {
        // 원좌표(lat/lng)는 어떤 경우에도 저장하지 않는다 (위치정보 미전송·미저장 원칙)
        const data = { lat: null, lng: null, distanceMeters, speedKmh, isManual, createdAt: now };
        await tx.checkIn.upsert({
          where: { traceSessionId_spotId: { traceSessionId: trace.id, spotId: spot.id } },
          update: data,
          create: { traceSessionId: trace.id, spotId: spot.id, ...data },
        });
      }
      return this.recountTrace(tx, trace, courseId);
    });
    this.courseListCache.invalidate();
    return result;
  }

  /**
   * 직전 GPS 체크인 장소에서 이번 장소까지 저장된 장소 좌표와 체크인 시각으로 이동 속도를 추정한다.
   * 기기가 보낸 속도와 별개로 서버가 직접 확인하므로, 클라이언트 값을 조작해도 순간이동은 막힌다.
   */
  private assertPlausibleMove(
    checkIns: { spotId: string; isManual: boolean; createdAt: Date; spot: { lat: number | null; lng: number | null } }[],
    target: { id: string; lat: number | null; lng: number | null },
    now: Date,
  ) {
    if (target.lat == null || target.lng == null) return;
    const previous = checkIns
      .filter((checkIn) => !checkIn.isManual && checkIn.spotId !== target.id && checkIn.spot.lat != null && checkIn.spot.lng != null)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
    if (!previous) return;
    const meters = this.distanceMeters(previous.spot.lat!, previous.spot.lng!, target.lat, target.lng);
    const minimumTravel = Math.max(0, meters - CHECK_IN_DISTANCE_SLACK_M);
    if (minimumTravel === 0) return;
    const seconds = Math.max((now.getTime() - previous.createdAt.getTime()) / 1000, 0.001);
    if (minimumTravel / seconds > MAX_HUMAN_SPEED_MPS) {
      throw new BadRequestException(
        '이전 체크인 장소에서 너무 빠르게 이동해 체크인을 보류했습니다. 실제로 이동한 뒤 다시 시도해 주세요.',
      );
    }
  }

  /** 방문 검증(체크인)된 사람만 남길 수 있는 스팟 별점 */
  async rateCheckIn(courseId: string, userId: string, spotId: string, rating: number) {
    const spots = await this.loadSpots(courseId);
    const spot = spots.find((item) => item.id === spotId || item.sourceSpotId === spotId);
    if (!spot) throw new NotFoundException('별점을 남길 장소를 찾을 수 없습니다.');

    const checkIn = await this.prisma.checkIn.findFirst({
      where: { spotId: spot.id, traceSession: { courseId, userId } },
      select: { id: true },
    });
    if (!checkIn) {
      throw new BadRequestException('체크인한 장소에만 별점을 남길 수 있습니다.');
    }

    await this.prisma.checkIn.update({ where: { id: checkIn.id }, data: { rating } });
    this.courseListCache.invalidate();
    return { spotId: spot.id, rating };
  }

  async completeTrace(courseId: string, userId: string) {
    await this.assertCourse(courseId);
    await this.getOrCreateTrace(courseId, userId);
    const trace = await this.prisma.$transaction(async (tx) =>
      this.recountTrace(tx, await this.lockTrace(tx, courseId, userId), courseId),
    );
    this.courseListCache.invalidate();
    if (trace.completionRate < 100) {
      throw new BadRequestException('아직 모든 장소를 체크인하지 않았습니다.');
    }
    // 완주 시각은 100%가 된 순간 한 번만 기록한다.
    return trace;
  }

  /** 내 체크인만 지우고 처음부터 다시 시작한다. 작성한 리뷰는 남긴다. */
  async resetTrace(courseId: string, userId: string) {
    await this.assertCourse(courseId);
    await this.prisma.traceSession.deleteMany({ where: { courseId, userId } });
    this.courseListCache.invalidate();
    return { visitedSpotIds: [], completionRate: 0, completedAt: null, isDemo: false };
  }

  /** 잠금을 잡은 트랜잭션 안에서 완주율·완주 시각을 다시 계산한다. */
  private async recountTrace(tx: Tx, trace: { id: string; completedAt: Date | null }, courseId: string) {
    const [spotCount, checkInCount] = await Promise.all([
      tx.courseSpot.count({ where: { courseId } }),
      tx.checkIn.count({ where: { traceSessionId: trace.id } }),
    ]);
    const completionRate = this.completionRate(checkInCount, spotCount);
    const updated = await tx.traceSession.update({
      where: { id: trace.id },
      data: { completionRate, completedAt: completionRate === 100 ? trace.completedAt ?? new Date() : null },
      include: { checkIns: { select: { spotId: true, isManual: true }, orderBy: { createdAt: 'asc' } } },
    });
    return this.toTraceDto(updated);
  }

  private async lockTrace(tx: Tx, courseId: string, userId: string) {
    const rows = await tx.$queryRaw<{ id: string; completedAt: Date | null }[]>`
      SELECT id, "completedAt" FROM "TraceSession"
      WHERE "courseId" = ${courseId} AND "userId" = ${userId}
      FOR UPDATE`;
    // 잠그기 직전에 같은 사용자가 기록을 초기화한 경우
    if (rows.length === 0) throw new ConflictException('진행 기록이 방금 초기화되었습니다. 다시 시도해 주세요.');
    return rows[0];
  }

  private async getOrCreateTrace(courseId: string, userId: string) {
    const args = {
      where: { courseId_userId: { courseId, userId } },
      update: {},
      create: { courseId, userId },
      include: { checkIns: { select: { spotId: true, isManual: true }, orderBy: { createdAt: 'asc' as const } } },
    };
    try {
      return await this.prisma.traceSession.upsert(args);
    } catch (error) {
      // 같은 사용자의 첫 요청 두 개가 동시에 들어와 한쪽이 먼저 만든 경우
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return this.prisma.traceSession.upsert(args);
      }
      throw error;
    }
  }

  private async assertCourse(courseId: string) {
    const count = await this.prisma.course.count({ where: { id: courseId } });
    if (count === 0) throw new NotFoundException('코스를 찾을 수 없습니다.');
  }

  /** 체크인·별점처럼 장소만 필요한 경로는 다른 사용자의 리뷰·트레이스를 읽지 않는다. */
  private async loadSpots(courseId: string) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: {
        spots: {
          orderBy: { order: 'asc' },
          select: { id: true, sourceSpotId: true, lat: true, lng: true },
        },
      },
    });
    if (!course) throw new NotFoundException('코스를 찾을 수 없습니다.');
    return course.spots;
  }

  /** 사용자별로 이 코스에서 GPS(체험 모드 제외)로 체크인한 장소 수 */
  private async verifiedSpotCountByUser(courseId: string, userIds: string[]) {
    if (userIds.length === 0) return new Map<string, number>();
    const traces = await this.prisma.traceSession.findMany({
      where: { courseId, userId: { in: userIds } },
      select: { userId: true, _count: { select: { checkIns: { where: { isManual: false } } } } },
    });
    return new Map(traces.map((trace) => [trace.userId, trace._count.checkIns]));
  }

  private async listCourses(): Promise<CachedCourse[]> {
    return this.courseListCache.getOrCompute(async () => {
      // CourseView의 기본 키가 (courseId, userId)라 한 행이 한 명이다.
      // 코스 목록과 조회 수를 같은 스냅샷에서 읽고, 제작자가 없는 시드 코스도 센다.
      const [courses, counts] = await this.prisma.$transaction([
        this.prisma.course.findMany({
          include: this.scoreInclude(),
          orderBy: { createdAt: 'desc' },
        }),
        this.prisma.$queryRaw<{ courseId: string; viewers: bigint }[]>`
          SELECT v."courseId", count(*) AS viewers
          FROM "CourseView" v JOIN "Course" c ON c.id = v."courseId"
          WHERE v."userId" IS DISTINCT FROM c."creatorId"
          GROUP BY v."courseId"
        `,
      ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
      const viewers = new Map(counts.map(row => [row.courseId, Number(row.viewers)]));
      return courses.map(course => ({
        creatorId: course.creatorId,
        dto: this.toCourseDto({ ...course, viewerCount: viewers.get(course.id) ?? 0 }),
      }));
    });
  }

  private loadCourse(id: string) {
    return this.prisma.course.findUnique({ where: { id }, include: this.courseInclude() });
  }

  private courseInclude() {
    return { ...this.scoreInclude(), views: { select: { userId: true } } };
  }

  private scoreInclude() {
    return {
      spots: { orderBy: { order: 'asc' as const } },
      reviews: { select: { userId: true, rating: true } },
      traces: {
        select: {
          userId: true,
          checkIns: { select: { spotId: true, isManual: true, rating: true, distanceMeters: true } },
        },
      },
    };
  }

  private completionRate(visited: number, total: number) {
    return total > 0 ? Math.round((visited / total) * 100) : 0;
  }

  /**
   * 리뷰 가중치: GPS 체크인이 하나도 없으면(체험 모드만, 초기화 후 포함) 0,
   * GPS 완주율 70% 이상이면 1, 그 밖에는 1/3. 코스 제작자의 셀프 리뷰는 0.
   */
  private reviewWeight(verifiedSpotCount: number, spotCount: number, isCreator: boolean) {
    const completionRate = this.completionRate(verifiedSpotCount, spotCount);
    if (isCreator || verifiedSpotCount === 0) return { completionRate, weight: 0 };
    return {
      completionRate,
      weight: completionRate >= REVIEW_FULL_WEIGHT_COMPLETION ? 1 : REVIEW_PARTIAL_WEIGHT,
    };
  }

  private toCourseDto(course: CourseWithData | (Omit<CourseWithData, 'views'> & { viewerCount: number })) {
    // 제작자 본인의 수행 기록·리뷰는 공개 지표와 점수에 넣지 않는다 (걸어 볼 수는 있다).
    const isCreator = (userId: string) => course.creatorId != null && userId === course.creatorId;
    const publicTraces = course.traces.filter((trace) => !isCreator(trace.userId));
    const publicReviews = course.reviews.filter((review) => !isCreator(review.userId));

    const verifiedSpotCountByUser = new Map<string, number>();
    for (const trace of publicTraces) {
      const verifiedSpotIds = new Set(
        trace.checkIns.filter((checkIn) => !checkIn.isManual).map((checkIn) => checkIn.spotId),
      );
      verifiedSpotCountByUser.set(trace.userId, verifiedSpotIds.size);
    }
    const startedCount = [...verifiedSpotCountByUser.values()].filter((count) => count > 0).length;
    const completedCount = [...verifiedSpotCountByUser.values()].filter(
      (count) => course.spots.length > 0 && count === course.spots.length,
    ).length;
    const completionRate = startedCount > 0 ? Math.round((completedCount / startedCount) * 100) : 0;

    const weightedReviews = publicReviews.map((review) => ({
      rating: review.rating,
      ...this.reviewWeight(verifiedSpotCountByUser.get(review.userId) ?? 0, course.spots.length, false),
    }));
    const weightSum = weightedReviews.reduce((sum, review) => sum + review.weight, 0);
    const averageRating =
      weightSum > 0
        ? Math.round((weightedReviews.reduce((sum, review) => sum + review.rating * review.weight, 0) / weightSum) * 10) / 10
        : 0;
    const performers = startedCount;
    // 스팟별 GPS 검증 체크인 수 (트레이스당 스팟 1회 유니크 → 체크인 수 = 검증한 사람 수)
    // + 검증된 방문자의 스팟 별점 집계 (체험 모드 isManual 별점은 집계 제외)
    const verifiedCheckInCountBySpot = new Map<string, number>();
    const ratingsBySpot = new Map<string, number[]>();
    for (const trace of publicTraces) {
      for (const checkIn of trace.checkIns) {
        if (!checkIn.isManual) {
          verifiedCheckInCountBySpot.set(
            checkIn.spotId,
            (verifiedCheckInCountBySpot.get(checkIn.spotId) ?? 0) + 1,
          );
          if (checkIn.rating != null) {
            const list = ratingsBySpot.get(checkIn.spotId) ?? [];
            list.push(checkIn.rating);
            ratingsBySpot.set(checkIn.spotId, list);
          }
        }
      }
    }
    const tripickScore = this.tripickScore(
      completionRate,
      averageRating,
      performers,
      course.spots,
      verifiedCheckInCountBySpot,
    );
    const verifiedReviewCount = weightedReviews.filter(
      (review) => review.weight > 0 && review.completionRate >= REVIEW_FULL_WEIGHT_COMPLETION,
    ).length;
    const countedReviewCount = weightedReviews.filter((review) => review.weight > 0).length;
    const verifiedCheckIns = publicTraces.flatMap((trace) => trace.checkIns).filter(
      (checkIn) => !checkIn.isManual,
    );
    const trustedCheckInCount = verifiedCheckIns.filter(
      (checkIn) => checkIn.distanceMeters != null && checkIn.distanceMeters <= CHECK_IN_RADIUS_M,
    ).length;
    const qualityFields = course.spots.flatMap((spot) => [
      spot.lat != null && spot.lng != null,
      Boolean(spot.address),
      Boolean(spot.imageUrl),
      Boolean(spot.contentId),
      Boolean(spot.category),
    ]);
    const filledQualityFields = qualityFields.filter(Boolean).length;

    return {
      id: course.id,
      title: course.title,
      area: course.area,
      theme: course.theme,
      distance: course.distance,
      transport: course.transport ?? undefined,
      recommendationReasons: course.recommendationReasons,
      spotCount: course.spots.length,
      completionRate,
      averageRating,
      performers,
      /** 상세를 본 고유 사용자 수 (제작자 제외) — 점수·수행자 수가 같을 때 정렬 기준 */
      viewerCount: 'viewerCount' in course
        ? course.viewerCount
        : course.views.filter((view) => !isCreator(view.userId)).length,
      /** 앱 isVerifiedCourse와 같은 기준: 수행자 5명 이상 + 평점 있음 */
      isVerified: performers >= MIN_VERIFIED_PERFORMERS && averageRating > 0,
      tripickScore,
      trustMetrics: {
        startedCount,
        completedCount,
        reviewCount: countedReviewCount,
        verifiedReviewCount,
        checkInCount: verifiedCheckIns.length,
        verifiedCheckInCount: trustedCheckInCount,
        qualityFieldCount: qualityFields.length,
        filledQualityFieldCount: filledQualityFields,
      },
      spots: course.spots.map((spot) => {
        const ratings = ratingsBySpot.get(spot.id) ?? [];
        const ratingAvg =
          ratings.length > 0
            ? Number((ratings.reduce((sum, value) => sum + value, 0) / ratings.length).toFixed(1))
            : undefined;
        return {
          id: spot.id,
          name: spot.name,
          category: spot.category ?? undefined,
          lat: spot.lat ?? undefined,
          lng: spot.lng ?? undefined,
          address: spot.address ?? undefined,
          imageUrl: spot.imageUrl ?? undefined,
          contentId: spot.contentId ?? undefined,
          isHidden: spot.isHidden,
          rating: ratingAvg,
          ratingCount: ratings.length,
        };
      }),
    };
  }

  private toTraceDto(trace: {
    checkIns: { spotId: string; isManual: boolean }[];
    completionRate: number;
    completedAt: Date | null;
  }) {
    return {
      visitedSpotIds: trace.checkIns.map((checkIn) => checkIn.spotId),
      completionRate: trace.completionRate,
      completedAt: trace.completedAt?.toISOString() ?? null,
      isDemo: trace.checkIns.length > 0 && trace.checkIns.every((checkIn) => checkIn.isManual),
    };
  }

  private tripickScore(
    completionRate: number,
    averageRating: number,
    performers: number,
    spots: { id: string; lat: number | null; lng: number | null; isHidden: boolean }[],
    verifiedCheckInCountBySpot: Map<string, number>,
  ) {
    const performerScore = Math.min(100, Number(((Math.log10(performers + 1) / Math.log10(100)) * 100).toFixed(2)));
    const ratingScore = Number(((averageRating / 5) * 100).toFixed(2));
    const baseScore = 0.5 * completionRate + 0.3 * ratingScore + 0.2 * performerScore;

    // 숨은 전주 보너스: 분산(한옥 코어 외) + 발굴(검증된 숨은 스팟)
    const dispersionBonus = this.isHanokCoreCourse(spots) ? 0 : DISPERSION_BONUS;
    // 숨은 스팟 = isHidden으로 명시된 유저 발굴 스팟, 타인 GPS 체크인 임계치 이상이면 "검증됨"
    const verifiedHiddenSpotCount = spots.filter(
      (spot) =>
        spot.isHidden &&
        (verifiedCheckInCountBySpot.get(spot.id) ?? 0) >= HIDDEN_SPOT_VERIFY_THRESHOLD,
    ).length;
    const discoveryBonus = Math.min(HIDDEN_SPOT_BONUS_CAP, verifiedHiddenSpotCount * HIDDEN_SPOT_BONUS);
    const hiddenBonus = Number((dispersionBonus + discoveryBonus).toFixed(2));

    const totalScore = Number(Math.min(100, baseScore * (1 + hiddenBonus)).toFixed(2));
    return {
      performerScore,
      ratingScore,
      dispersionBonus,
      discoveryBonus,
      hiddenBonus,
      verifiedHiddenSpotCount,
      totalScore,
    };
  }

  private isHanokCoreCourse(spots: { lat: number | null; lng: number | null }[]) {
    const withCoords = spots.filter(
      (spot): spot is { lat: number; lng: number } => spot.lat != null && spot.lng != null,
    );
    if (withCoords.length === 0) return false;
    const inCore = withCoords.filter(
      (spot) => this.distanceMeters(HANOK_CENTER.lat, HANOK_CENTER.lng, spot.lat, spot.lng) <= HANOK_CORE_RADIUS_M,
    ).length;
    return inCore / withCoords.length > 0.5;
  }

  private distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number) {
    const toRad = (value: number) => (value * Math.PI) / 180;
    const earthRadius = 6371000;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
}
