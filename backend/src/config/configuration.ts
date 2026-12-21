export interface AppConfig {
  port: number;
  tourApi: {
    key?: string;
    baseUrl: string;
  };
  jwt: {
    secret: string;
  };
  corsOrigins: string[];
}

/** 로컬 개발·테스트 전용. 운영(NODE_ENV=production)에서는 절대 쓰지 않는다. */
const DEV_ONLY_JWT_SECRET = 'tripick-local-dev-secret';
export const MIN_PRODUCTION_JWT_SECRET_LENGTH = 32;

/**
 * JWT 서명 키를 정한다. 운영에서 키가 없거나 짧으면 누구나 토큰을 위조할 수 있으므로
 * 서버를 띄우지 않고 오류를 던진다.
 */
export function resolveJwtSecret(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.JWT_SECRET?.trim();
  if (env.NODE_ENV === 'production') {
    if (!secret || secret.length < MIN_PRODUCTION_JWT_SECRET_LENGTH) {
      throw new Error(
        `운영 환경에서는 ${MIN_PRODUCTION_JWT_SECRET_LENGTH}자 이상의 JWT_SECRET이 필요합니다. 서버를 시작하지 않습니다.`,
      );
    }
    return secret;
  }
  return secret || DEV_ONLY_JWT_SECRET;
}

export default (): AppConfig => ({
  port: parseInt(process.env.PORT ?? '3000', 10),
  tourApi: {
    key: process.env.TOUR_API_KEY,
    baseUrl: process.env.TOUR_API_BASE_URL ?? 'https://apis.data.go.kr/B551011/KorService2',
  },
  jwt: {
    secret: resolveJwtSecret(),
  },
  corsOrigins: (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
});
