import { Body, Controller, Delete, Get, Patch, Post, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AUTH_THROTTLE } from '../common/throttle';
import { AuthService } from './auth.service';
import { CurrentUser, AuthUser } from './current-user.decorator';
import { DevLoginDto, LoginDto, RegisterDto, UpdateProfileDto } from './dto/auth.dto';
import { JwtAuthGuard } from './jwt-auth.guard';

const TOKEN_EXAMPLE = {
  accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  user: { id: 'cmabc123', email: 'walker@example.com', nickname: '전주산책러' },
};
const PROFILE_EXAMPLE = {
  id: 'cmabc123',
  email: 'walker@example.com',
  nickname: '전주산책러',
  travelStyle: '로컬',
  duration: '반나절',
  transport: '도보',
  createdAt: '2026-12-01T00:00:00.000Z',
};

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @Throttle(AUTH_THROTTLE)
  @ApiOperation({ summary: '이메일 회원가입' })
  @ApiCreatedResponse({ schema: { example: TOKEN_EXAMPLE } })
  @ApiConflictResponse({ description: '이미 가입된 이메일' })
  @ApiTooManyRequestsResponse({ description: 'IP당 요청 한도 초과' })
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('login')
  @Throttle(AUTH_THROTTLE)
  @ApiOperation({ summary: '이메일 로그인' })
  @ApiCreatedResponse({ schema: { example: TOKEN_EXAMPLE } })
  @ApiUnauthorizedResponse({ description: '이메일 또는 비밀번호 불일치' })
  @ApiTooManyRequestsResponse({ description: 'IP당 요청 한도 초과' })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Post('dev-login')
  @Throttle(AUTH_THROTTLE)
  @ApiOperation({ summary: '기기 ID 로그인 (모바일 앱 기본 로그인)', description: '같은 deviceId면 같은 계정이 발급된다.' })
  @ApiCreatedResponse({ schema: { example: TOKEN_EXAMPLE } })
  @ApiBadRequestResponse({ description: 'deviceId 누락 또는 길이 오류(8~128자)' })
  @ApiTooManyRequestsResponse({ description: 'IP당 요청 한도 초과' })
  devLogin(@Body() dto: DevLoginDto) {
    return this.authService.devLogin(dto);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '내 프로필 조회' })
  @ApiOkResponse({ schema: { example: PROFILE_EXAMPLE } })
  @ApiUnauthorizedResponse({ description: '토큰 없음·만료·탈퇴 계정' })
  me(@CurrentUser() user: AuthUser) {
    return this.authService.me(user.id);
  }

  @Patch('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '내 프로필(닉네임·여행 취향) 수정' })
  @ApiOkResponse({ schema: { example: PROFILE_EXAMPLE } })
  updateMe(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.authService.updateProfile(user.id, dto);
  }

  @Delete('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '회원 탈퇴', description: '내가 만든 코스·리뷰·체크인 기록이 모두 삭제된다.' })
  @ApiOkResponse({ schema: { example: { deleted: true } } })
  deleteMe(@CurrentUser() user: AuthUser) {
    return this.authService.deleteAccount(user.id);
  }
}
