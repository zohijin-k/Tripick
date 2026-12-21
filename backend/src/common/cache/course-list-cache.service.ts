import { Injectable } from '@nestjs/common';

const COURSE_LIST_TTL_MS = 30_000;

/**
 * 계산 비용이 큰 코스 목록(점수·신뢰 지표 포함)을 짧게 캐시한다.
 * 코스·체크인·리뷰·트레이스·계정 등 점수에 영향을 주는 쓰기가 일어나면 invalidate()로 즉시 비운다.
 * 계산 도중 무효화가 일어나면 그 결과는 저장하지 않아 오래된 값이 남지 않는다.
 * (단일 인스턴스 기준. 여러 인스턴스로 확장하면 최대 TTL만큼 지연될 수 있다.)
 */
@Injectable()
export class CourseListCache {
  private version = 0;
  private cached: { version: number; expiresAt: number; value: unknown } | null = null;
  private inflight: { version: number; promise: Promise<unknown> } | null = null;

  async getOrCompute<T>(compute: () => Promise<T>): Promise<T> {
    const version = this.version;
    if (this.cached && this.cached.version === version && this.cached.expiresAt > Date.now()) {
      return this.cached.value as T;
    }
    if (this.inflight && this.inflight.version === version) {
      return this.inflight.promise as Promise<T>;
    }
    const promise = compute().then((value) => {
      if (this.version === version) {
        this.cached = { version, expiresAt: Date.now() + COURSE_LIST_TTL_MS, value };
      }
      return value;
    });
    this.inflight = { version, promise };
    try {
      return await promise;
    } finally {
      if (this.inflight?.promise === promise) this.inflight = null;
    }
  }

  invalidate(): void {
    this.version += 1;
    this.cached = null;
    this.inflight = null;
  }
}
