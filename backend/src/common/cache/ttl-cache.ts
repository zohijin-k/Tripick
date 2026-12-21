interface Entry<T> {
  value: T;
  expiresAt: number;
}

/**
 * 프로세스 메모리 TTL 캐시. 만료된 값도 지우지 않고 남겨 두어
 * 외부 API가 실패할 때 마지막 정상 응답(stale)을 대신 내려줄 수 있다.
 * maxEntries를 넘으면 가장 오래 쓰이지 않은 항목부터 버린다.
 */
export class TtlCache<T> {
  private readonly entries = new Map<string, Entry<T>>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries = 100,
    private readonly now: () => number = Date.now,
  ) {}

  /** 아직 만료되지 않은 값만 돌려준다. */
  get(key: string): T | undefined {
    const entry = this.touch(key);
    return entry && entry.expiresAt > this.now() ? entry.value : undefined;
  }

  /** 만료 여부와 관계없이 마지막으로 저장한 값을 돌려준다. */
  getStale(key: string): T | undefined {
    return this.touch(key)?.value;
  }

  set(key: string, value: T): void {
    this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: this.now() + this.ttlMs });
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value as string;
      this.entries.delete(oldest);
    }
  }

  clear(): void {
    this.entries.clear();
  }

  get size(): number {
    return this.entries.size;
  }

  private touch(key: string): Entry<T> | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    // Map은 삽입 순서를 유지하므로 다시 넣어 최근 사용으로 표시한다.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry;
  }
}
