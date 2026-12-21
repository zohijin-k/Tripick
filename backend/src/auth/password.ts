import { pbkdf2, randomBytes, scrypt, ScryptOptions, timingSafeEqual } from 'crypto';

// scrypt 파라미터: N=2^15, r=8, p=1 → 해시 1회당 약 32MiB 메모리.
// Render 무료 인스턴스(512MiB)에서 동시 로그인 몇 건을 감당할 수 있는 수준으로 잡았다.
const SCRYPT_N = 32768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 32;
const SALT_BYTES = 16;
// 허용 상한: 저장값을 조작해 서버 자원을 고갈시키지 못하게 막는다.
const MAX_SCRYPT_N = 1 << 20;
const MAX_SCRYPT_R = 32;
const MAX_SCRYPT_P = 16;

// 기존(레거시) 형식: "<saltHex>:<hashHex>" = PBKDF2-SHA256, 120,000회, 32바이트
const LEGACY_PBKDF2_ITERATIONS = 120000;
const LEGACY_PBKDF2_KEYLEN = 32;

function scryptAsync(password: string, salt: Buffer, keylen: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, options, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

function pbkdf2Async(password: string, salt: string, iterations: number, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    pbkdf2(password, salt, iterations, keylen, 'sha256', (error, key) => (error ? reject(error) : resolve(key)));
  });
}

function scryptOptions(N: number, r: number, p: number): ScryptOptions {
  // maxmem 기본값(32MiB)은 N=2^15, r=8에서 경계에 걸리므로 넉넉히 잡는다.
  return { N, r, p, maxmem: 256 * N * r + 1024 * 1024 };
}

function safeEqual(a: Buffer, b: Buffer) {
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

/** 새 비밀번호 해시: "scrypt$N$r$p$<saltHex>$<hashHex>" */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const hash = await scryptAsync(password, salt, SCRYPT_KEYLEN, scryptOptions(SCRYPT_N, SCRYPT_R, SCRYPT_P));
  return ['scrypt', SCRYPT_N, SCRYPT_R, SCRYPT_P, salt.toString('hex'), hash.toString('hex')].join('$');
}

export interface PasswordVerification {
  valid: boolean;
  /** 맞았지만 예전 형식·약한 파라미터라 새 형식으로 다시 저장해야 하는지 */
  needsRehash: boolean;
}

export async function verifyPassword(password: string, stored: string): Promise<PasswordVerification> {
  const invalid = { valid: false, needsRehash: false };
  if (typeof stored !== 'string' || stored.length === 0) return invalid;

  if (stored.startsWith('scrypt$')) {
    const parts = stored.split('$');
    if (parts.length !== 6) return invalid;
    const [, nRaw, rRaw, pRaw, saltHex, hashHex] = parts;
    const [N, r, p] = [Number(nRaw), Number(rRaw), Number(pRaw)];
    const validParams =
      Number.isInteger(N) && N > 1 && N <= MAX_SCRYPT_N && (N & (N - 1)) === 0 &&
      Number.isInteger(r) && r > 0 && r <= MAX_SCRYPT_R &&
      Number.isInteger(p) && p > 0 && p <= MAX_SCRYPT_P;
    if (!validParams || !/^[0-9a-f]+$/i.test(saltHex) || !/^[0-9a-f]+$/i.test(hashHex)) return invalid;
    const expected = Buffer.from(hashHex, 'hex');
    try {
      const actual = await scryptAsync(password, Buffer.from(saltHex, 'hex'), expected.length, scryptOptions(N, r, p));
      const valid = safeEqual(actual, expected);
      return { valid, needsRehash: valid && (N < SCRYPT_N || r < SCRYPT_R || p < SCRYPT_P) };
    } catch {
      return invalid;
    }
  }

  // 레거시 PBKDF2: salt 문자열(hex 텍스트 그대로)을 salt로 사용했다.
  const [salt, hashHex, ...rest] = stored.split(':');
  if (!salt || !hashHex || rest.length > 0 || !/^[0-9a-f]+$/i.test(hashHex)) return invalid;
  const expected = Buffer.from(hashHex, 'hex');
  if (expected.length !== LEGACY_PBKDF2_KEYLEN) return invalid;
  const actual = await pbkdf2Async(password, salt, LEGACY_PBKDF2_ITERATIONS, LEGACY_PBKDF2_KEYLEN);
  const valid = safeEqual(actual, expected);
  return { valid, needsRehash: valid };
}
