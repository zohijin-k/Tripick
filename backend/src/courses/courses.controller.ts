import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CheckInDto, CreateCourseDto, CreateReviewDto, NearbyCourseQueryDto, RateCheckInDto } from './dto/course.dto';
import { CoursesService } from './courses.service';

const TRACE_EXAMPLE = {
  visitedSpotIds: ['cmspot1', 'cmspot2'],
  completionRate: 67,
  completedAt: null,
  isDemo: false,
};
const COURSE_ID_PARAM = { name: 'id', description: '코스 ID', example: 'gaekridan-cafe' };

@ApiTags('courses')
@Controller('courses')
export class CoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  @Get()
  @ApiOperation({
    summary: '전체 코스 목록',
    description: '검증 랭킹 코스(수행자 5명 이상·평점 있음, isVerified=true)가 먼저, 그 안에서 TRIPICK Score 순. 최대 30초 캐시.',
  })
  findAll() {
    return this.coursesService.findAll();
  }

  @Get('ranking')
  @ApiOperation({
    summary: '검증 랭킹',
    description: '수행자 5명 이상이면서 평점이 있는 코스만 TRIPICK Score 순으로 반환한다. 조건을 만족하는 코스가 없으면 빈 배열.',
  })
  ranking() {
    return this.coursesService.findRanking();
  }

  @Get('nearby')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '내 주변 코스 (최대 5개, 취향 일치 우선)' })
  @ApiUnauthorizedResponse({ description: '로그인 필요' })
  nearby(@CurrentUser() user: AuthUser, @Query() query: NearbyCourseQueryDto) {
    return this.coursesService.findNearby(user.id, query.lat, query.lng, query.radius ?? 1200);
  }

  @Get('my')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '내가 만든 코스' })
  myCourses(@CurrentUser() user: AuthUser) {
    return this.coursesService.findMine(user.id);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '코스 생성·수정', description: '같은 id로 다시 보내면 내 코스를 수정한다. 다른 사용자의 체크인은 보존된다.' })
  @ApiCreatedResponse({ description: '저장된 코스' })
  @ApiBadRequestResponse({ description: '입력값 검증 실패' })
  @ApiForbiddenResponse({ description: '남의 코스·시드 코스 수정 시도' })
  @ApiConflictResponse({ description: '같은 ID로 동시에 생성됨' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateCourseDto) {
    return this.coursesService.create(user.id, dto);
  }

  @Get(':id')
  @ApiParam(COURSE_ID_PARAM)
  @ApiOperation({ summary: '코스 상세' })
  @ApiNotFoundResponse({ description: '코스 없음' })
  findOne(@Param('id') id: string) {
    return this.coursesService.findOne(id);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiParam(COURSE_ID_PARAM)
  @ApiOperation({ summary: '내 코스 삭제' })
  @ApiOkResponse({ schema: { example: { deleted: true } } })
  @ApiForbiddenResponse({ description: '내가 만든 코스가 아님' })
  @ApiNotFoundResponse({ description: '코스 없음' })
  remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.coursesService.remove(id, user.id);
  }

  @Get(':id/reviews')
  @ApiParam(COURSE_ID_PARAM)
  @ApiOperation({ summary: '코스 리뷰 목록', description: 'weight·completionRate는 작성자의 현재 GPS 체크인 상태로 계산된다.' })
  reviews(@Param('id') id: string) {
    return this.coursesService.getReviews(id);
  }

  @Post(':id/reviews')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiParam(COURSE_ID_PARAM)
  @ApiOperation({
    summary: '리뷰 작성·수정',
    description: 'GPS 완주율 70% 이상 가중치 1, 미만 1/3, GPS 체크인이 없거나 코스 제작자면 0.',
  })
  createReview(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateReviewDto,
  ) {
    return this.coursesService.createReview(id, user.id, dto);
  }

  @Get(':id/trace')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiParam(COURSE_ID_PARAM)
  @ApiOperation({ summary: '내 수행 진행 상황' })
  @ApiOkResponse({ schema: { example: TRACE_EXAMPLE } })
  getTrace(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.coursesService.getTrace(id, user.id);
  }

  @Delete(':id/trace')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiParam(COURSE_ID_PARAM)
  @ApiOperation({ summary: '내 수행 기록 초기화 (리뷰는 유지)' })
  @ApiOkResponse({ schema: { example: { visitedSpotIds: [], completionRate: 0, completedAt: null, isDemo: false } } })
  resetTrace(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.coursesService.resetTrace(id, user.id);
  }

  @Post(':id/checkins')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiParam(COURSE_ID_PARAM)
  @ApiOperation({
    summary: '장소 체크인',
    description:
      '원좌표 대신 기기에서 계산한 distanceMeters·speedKmh만 받는다. GPS 체크인은 50m 이내여야 하며, ' +
      '직전 GPS 체크인 장소에서의 이동 속도(장소 좌표·시각 기준, 반경 여유 100m)가 40m/s를 넘으면 거부한다.',
  })
  @ApiCreatedResponse({ schema: { example: TRACE_EXAMPLE } })
  @ApiBadRequestResponse({ description: '반경 밖·비정상 속도·거리 정보 없음' })
  checkIn(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CheckInDto,
  ) {
    return this.coursesService.checkIn(id, user.id, dto);
  }

  @Post(':id/views')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiParam(COURSE_ID_PARAM)
  @ApiOperation({
    summary: '코스 조회 기록',
    description: '상세 화면을 본 사용자를 기록한다. 같은 사람은 한 번만 세고, 제작자 본인은 세지 않는다. 점수·수행자 수가 같을 때 정렬 기준으로 쓰인다.',
  })
  @ApiCreatedResponse({ schema: { example: { recorded: true } } })
  recordView(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.coursesService.recordView(id, user.id);
  }

  @Post(':id/checkins/:spotId/rating')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiParam(COURSE_ID_PARAM)
  @ApiParam({ name: 'spotId', description: '서버 장소 ID 또는 원본 장소 ID' })
  @ApiOperation({ summary: '체크인한 장소에 별점 남기기' })
  @ApiCreatedResponse({ schema: { example: { spotId: 'cmspot1', rating: 5 } } })
  @ApiBadRequestResponse({ description: '체크인하지 않은 장소' })
  rateCheckIn(
    @Param('id') id: string,
    @Param('spotId') spotId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: RateCheckInDto,
  ) {
    return this.coursesService.rateCheckIn(id, user.id, spotId, dto.rating);
  }

  @Post(':id/trace/complete')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiParam(COURSE_ID_PARAM)
  @ApiOperation({ summary: '완주 처리', description: '모든 장소를 체크인했을 때만 성공. 완주 시각은 처음 완주한 때로 유지된다.' })
  @ApiCreatedResponse({ schema: { example: { ...TRACE_EXAMPLE, completionRate: 100, completedAt: '2026-12-21T03:00:00.000Z' } } })
  @ApiBadRequestResponse({ description: '아직 모든 장소를 체크인하지 않음' })
  completeTrace(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.coursesService.completeTrace(id, user.id);
  }
}
