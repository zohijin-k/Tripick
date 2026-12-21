import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsNotIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';

export const MAX_COURSE_SPOTS = 15;
export const MAX_RECOMMENDATION_REASONS = 10;
/** GET /courses/:id 와 겹치는 정적 경로. 이 이름으로 코스를 만들면 해당 코스에 접근할 수 없다. */
export const RESERVED_COURSE_IDS = ['my', 'nearby', 'ranking'];
export const COURSE_ID_PATTERN = /^[\w-]{4,64}$/;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * 장소 사진 URL은 https만 저장한다. TourAPI가 내려주는 http://tong.visitkorea.or.kr 같은 주소는
 * 같은 호스트가 https를 지원하므로 https로 올려 받고, 빈 문자열은 "사진 없음"으로 본다.
 */
const normalizeImageUrl = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (trimmed === '') return undefined;
  return trimmed.replace(/^http:\/\//i, 'https://');
};

export class SpotDto {
  @ApiPropertyOptional({ description: '클라이언트 장소 ID 또는 서버가 준 장소 ID', example: 'js-001', maxLength: 128 })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  id?: string;

  @ApiProperty({ example: '전동성당', maxLength: 100 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: '장소 이름이 필요합니다.' })
  @MaxLength(100, { message: '장소 이름은 100자 이하여야 합니다.' })
  name!: string;

  @ApiPropertyOptional({ example: '역사', maxLength: 30 })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  category?: string;

  @ApiProperty({ example: 35.8142 })
  @IsNumber()
  @IsLatitude()
  lat!: number;

  @ApiProperty({ example: 127.148 })
  @IsNumber()
  @IsLongitude()
  lng!: number;

  @ApiPropertyOptional({ example: '전북 전주시 완산구 태조로 51', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  address?: string;

  @ApiPropertyOptional({ description: 'https 이미지 주소 (http는 https로 바꿔 저장)', example: 'https://tong.visitkorea.or.kr/cms/resource/59/3351559_image2_1.jpg' })
  @IsOptional()
  @Transform(normalizeImageUrl)
  @IsUrl(
    { protocols: ['https'], require_protocol: true, require_tld: true },
    { message: '장소 사진 주소는 https URL이어야 합니다.' },
  )
  @MaxLength(2048)
  imageUrl?: string;

  @ApiPropertyOptional({ description: 'TourAPI contentId', example: '126508', maxLength: 32 })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  contentId?: string;

  /** 유저가 직접 발굴해 추가한 숨은 스팟 (TourAPI 목록 밖) */
  @ApiPropertyOptional({ description: '유저가 직접 발굴해 추가한 숨은 스팟' })
  @IsOptional()
  @IsBoolean()
  isHidden?: boolean;
}

export class CreateCourseDto {
  @ApiPropertyOptional({
    description: '코스 ID (4~64자, 영문·숫자·_·-). 같은 ID로 다시 보내면 내 코스를 수정한다.',
    example: 'smart-1766300000000',
  })
  @IsOptional()
  @IsString()
  @Matches(COURSE_ID_PATTERN, { message: '코스 ID는 영문·숫자·_·- 4~64자여야 합니다.' })
  @IsNotIn(RESERVED_COURSE_IDS, { message: '사용할 수 없는 코스 ID입니다.' })
  id?: string;

  @ApiProperty({ example: '로컬처럼 걷는 전주', maxLength: 60 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: '코스 제목이 필요합니다.' })
  @MaxLength(60, { message: '코스 제목은 60자 이하여야 합니다.' })
  title!: string;

  @ApiProperty({ example: '전주', maxLength: 40 })
  @IsString()
  @MaxLength(40)
  area!: string;

  @ApiProperty({ example: '로컬', maxLength: 20 })
  @IsString()
  @MaxLength(20)
  theme!: string;

  @ApiProperty({ example: '1.8km', maxLength: 20 })
  @IsString()
  @MaxLength(20)
  distance!: string;

  @ApiPropertyOptional({ example: '도보', maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  transport?: string;

  @ApiPropertyOptional({ type: [String], maxItems: MAX_RECOMMENDATION_REASONS })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_RECOMMENDATION_REASONS, { message: `추천 이유는 ${MAX_RECOMMENDATION_REASONS}개까지 저장할 수 있습니다.` })
  @IsString({ each: true })
  @MaxLength(200, { each: true, message: '추천 이유는 200자 이하여야 합니다.' })
  recommendationReasons?: string[];

  @ApiProperty({ type: [SpotDto], minItems: 1, maxItems: MAX_COURSE_SPOTS })
  @IsArray()
  @ArrayMinSize(1, { message: '장소가 1곳 이상 필요합니다.' })
  @ArrayMaxSize(MAX_COURSE_SPOTS, { message: `장소는 ${MAX_COURSE_SPOTS}곳까지 담을 수 있습니다.` })
  // ID가 없는 장소는 서로 다른 것으로 본다 (Symbol은 매번 고유)
  @ArrayUnique((spot: SpotDto | undefined) => spot?.id ?? Symbol(), { message: '같은 장소 ID가 중복되었습니다.' })
  @ValidateNested({ each: true })
  @Type(() => SpotDto)
  spots!: SpotDto[];
}

export class CreateReviewDto {
  @ApiProperty({ minimum: 1, maximum: 5, example: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @ApiPropertyOptional({ example: '골목이 예뻐요', maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: '리뷰는 500자 이하여야 합니다.' })
  comment?: string;
}

export class CheckInDto {
  @ApiProperty({ description: '서버 장소 ID 또는 코스 저장 때 보낸 원본 장소 ID', example: 'js-001' })
  @IsString()
  @MaxLength(128)
  spotId!: string;

  /**
   * 위치 정직성: 신규 클라이언트는 원좌표 대신 기기에서 계산한
   * 파생값(distanceMeters·speedKmh)만 전송한다. lat/lng는 구버전 APK
   * 하위호환용으로만 받고, 서버는 어떤 경우에도 원좌표를 저장하지 않는다.
   */
  @ApiPropertyOptional({ description: '기기에서 계산한 장소까지의 거리(m). GPS 체크인은 50 이하', example: 12 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  distanceMeters?: number;

  @ApiPropertyOptional({ description: '기기에서 계산한 직전 이동 속도(km/h)', example: 4.2 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  speedKmh?: number;

  /** @deprecated 구버전 APK 하위호환용 — 저장되지 않음 */
  @ApiPropertyOptional({ deprecated: true, description: '구버전 앱 하위호환용. 저장하지 않는다.' })
  @IsOptional()
  @IsNumber()
  @IsLatitude()
  lat?: number;

  /** @deprecated 구버전 APK 하위호환용 — 저장되지 않음 */
  @ApiPropertyOptional({ deprecated: true, description: '구버전 앱 하위호환용. 저장하지 않는다.' })
  @IsOptional()
  @IsNumber()
  @IsLongitude()
  lng?: number;

  @ApiPropertyOptional({ description: '체험 모드(가상 이동) 체크인. 랭킹 점수에서 제외된다.' })
  @IsOptional()
  @IsBoolean()
  isManual?: boolean;
}

export class RateCheckInDto {
  @ApiProperty({ minimum: 1, maximum: 5, example: 4 })
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;
}

export class NearbyCourseQueryDto {
  @ApiProperty({ example: 35.8146 })
  @Type(() => Number)
  @IsNumber()
  @IsLatitude()
  lat!: number;

  @ApiProperty({ example: 127.1523 })
  @Type(() => Number)
  @IsNumber()
  @IsLongitude()
  lng!: number;

  @ApiPropertyOptional({ minimum: 100, maximum: 10000, default: 1200 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(100)
  @Max(10000)
  radius?: number;
}
