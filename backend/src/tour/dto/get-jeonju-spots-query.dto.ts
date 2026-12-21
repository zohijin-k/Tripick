import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { KNOWN_CONTENT_TYPE_IDS, MAX_CONTENT_TYPES } from '../../config/jeonju.constants';

/**
 * "12,14" 또는 contentTypes=12&contentTypes=14 를 받아 공백을 지우고 중복을 없앤 배열로 바꾼다.
 * 형식이 잘못된 값은 그대로 남겨 아래 검증에서 400으로 거절한다.
 */
export function parseContentTypes(value: unknown): unknown {
  if (value === undefined || value === null || value === '') return undefined;
  const tokens = (Array.isArray(value) ? value : [value]).flatMap((item) =>
    typeof item === 'string' ? item.split(',') : [item],
  );
  const normalized = tokens.map((token) => (typeof token === 'string' ? token.trim() : token));
  return [...new Set(normalized)];
}

export class GetJeonjuSpotsQueryDto {
  @ApiPropertyOptional({
    description: `콤마로 구분된 TourAPI contentTypeId 목록 (기본값: 12,14 = 관광지,문화시설). 허용: ${KNOWN_CONTENT_TYPE_IDS.join(',')} · 최대 ${MAX_CONTENT_TYPES}개`,
    example: '12,14',
    type: String,
  })
  @IsOptional()
  @Transform(({ value }) => parseContentTypes(value))
  @IsArray()
  @ArrayMinSize(1, { message: 'contentTypes에 값이 하나 이상 필요합니다.' })
  @ArrayMaxSize(MAX_CONTENT_TYPES, { message: `contentTypes는 최대 ${MAX_CONTENT_TYPES}개까지 지정할 수 있습니다.` })
  @IsIn(KNOWN_CONTENT_TYPE_IDS, {
    each: true,
    message: `contentTypes는 ${KNOWN_CONTENT_TYPE_IDS.join(',')} 중에서만 고를 수 있습니다.`,
  })
  contentTypes?: string[];

  @ApiPropertyOptional({ description: '페이지 번호 (기본값: 1, 최대 100)', example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  page?: number;

  @ApiPropertyOptional({ description: '페이지당 개수 (기본값: 50, 최대 100)', example: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}
