const positiveInt = (value: string | undefined, fallback: number) => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const MINUTE_MS = 60_000;

/**
 * IP당 전역 한도. 행사장 Wi-Fi·통신사 NAT처럼 여러 사람이 IP 하나를 나눠 쓰는 경우를 고려해 넉넉히 잡는다.
 * (Render 프록시 뒤에서는 main.ts의 trust proxy 설정으로 실제 클라이언트 IP를 쓴다.)
 */
export const GLOBAL_THROTTLE = {
  name: 'default',
  ttl: MINUTE_MS,
  limit: positiveInt(process.env.THROTTLE_GLOBAL_LIMIT, 300),
};

/** 계정 생성·로그인은 IP당 분당 20회로 제한해 기기 ID를 바꿔 가며 계정을 찍어내는 것을 막는다. */
export const AUTH_THROTTLE = {
  default: { ttl: MINUTE_MS, limit: positiveInt(process.env.THROTTLE_AUTH_LIMIT, 20) },
};

export const THROTTLE_MESSAGE = '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.';
