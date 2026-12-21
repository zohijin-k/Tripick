import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export const TRAVEL_STYLES = ['감성', '역사', '야경', '먹거리', '자연', '로컬'] as const;
export const DURATIONS = ['짧은 코스', '반나절', '하루'] as const;
export const TRANSPORTS = ['도보', '대중교통', '자전거'] as const;

export class RegisterDto {
  @ApiProperty({ example: 'walker@example.com', maxLength: 254 })
  @IsEmail({}, { message: '올바른 이메일 형식이 아닙니다.' })
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: '전주산책러', minLength: 2, maxLength: 20 })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: '닉네임은 2자 이상이어야 합니다.' })
  @MaxLength(20, { message: '닉네임은 20자 이하여야 합니다.' })
  nickname!: string;

  @ApiProperty({ example: 'secret123', minLength: 6, maxLength: 128 })
  @IsString()
  @MinLength(6, { message: '비밀번호는 6자 이상이어야 합니다.' })
  @MaxLength(128, { message: '비밀번호는 128자 이하여야 합니다.' })
  password!: string;
}

export class LoginDto {
  @ApiProperty({ example: 'walker@example.com', maxLength: 254 })
  @IsEmail({}, { message: '올바른 이메일 형식이 아닙니다.' })
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'secret123', minLength: 6, maxLength: 128 })
  @IsString()
  @MinLength(6)
  @MaxLength(128)
  password!: string;
}

export class DevLoginDto {
  @ApiProperty({
    description: '앱 설치마다 한 번 만드는 기기 식별자. 같은 값이면 같은 계정으로 로그인한다.',
    example: 'rn-1766300000000-k3j9x2a1b',
    minLength: 8,
    maxLength: 128,
  })
  @Transform(trim)
  @IsString({ message: 'deviceId가 필요합니다.' })
  @MinLength(8, { message: 'deviceId는 8자 이상이어야 합니다.' })
  @MaxLength(128, { message: 'deviceId는 128자 이하여야 합니다.' })
  deviceId!: string;
}

export class UpdateProfileDto {
  @ApiPropertyOptional({ example: '전주산책러', minLength: 2, maxLength: 20 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: '닉네임은 2자 이상이어야 합니다.' })
  @MaxLength(20, { message: '닉네임은 20자 이하여야 합니다.' })
  nickname?: string;

  @ApiPropertyOptional({ enum: TRAVEL_STYLES, nullable: true })
  @IsOptional()
  @IsIn(TRAVEL_STYLES)
  travelStyle?: string;

  @ApiPropertyOptional({ enum: DURATIONS, nullable: true })
  @IsOptional()
  @IsIn(DURATIONS)
  duration?: string;

  @ApiPropertyOptional({ enum: TRANSPORTS, nullable: true })
  @IsOptional()
  @IsIn(TRANSPORTS)
  transport?: string;
}
