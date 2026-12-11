import { timingSafeEqual } from 'node:crypto';

export const MAX_JSON_BODY_BYTES = 64 * 1024;

export const TEXT_FIELD_LIMITS = {
  header: 80,
  footer: 80,
  buttonText: 40,
  urlButtonText: 40,
  memberName: 80,
  rewardText: 160,
  body: 2000,
  code: 12,
  token: 128,
  dedupeKey: 128,
  session: 64,
} as const;

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'X-XSS-Protection': '0',
};

export const HTML_CSP_HEADER =
  "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'";

export function parseAllowedOrigins(raw: string | undefined, extraDefaults: readonly string[] = []): string[] {
  const candidates = [
    ...extraDefaults,
    ...(raw ? raw.split(/[\s,]+/) : []),
  ];
  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const item of candidates) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
      if (!seen.has(parsed.origin)) {
        seen.add(parsed.origin);
        normalized.push(parsed.origin);
      }
    } catch {
      // ignore invalid origin entries
    }
  }
  return normalized;
}

export function resolveCorsHeaders(
  originHeader: string | undefined,
  hostHeader: string | undefined,
  allowedOrigins: readonly string[]
): { readonly headers: Record<string, string>; readonly originAllowed: boolean } {
  if (!originHeader || !originHeader.trim()) {
    return { headers: { Vary: 'Origin' }, originAllowed: true };
  }
  let requestOrigin = '';
  try {
    requestOrigin = new URL(originHeader.trim()).origin;
  } catch {
    return { headers: { Vary: 'Origin' }, originAllowed: false };
  }

  const selfOriginHttp = hostHeader?.trim() ? `http://${hostHeader.trim()}` : '';
  const selfOriginHttps = hostHeader?.trim() ? `https://${hostHeader.trim()}` : '';
  const allowed =
    allowedOrigins.includes(requestOrigin) ||
    (selfOriginHttp !== '' && requestOrigin === selfOriginHttp) ||
    (selfOriginHttps !== '' && requestOrigin === selfOriginHttps);

  if (!allowed) {
    return { headers: { Vary: 'Origin' }, originAllowed: false };
  }

  return {
    headers: {
      'Access-Control-Allow-Origin': requestOrigin,
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-api-key',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      Vary: 'Origin',
    },
    originAllowed: true,
  };
}

/**
 * Strips disallowed ASCII control characters and enforces maximum field length.
 */
export function sanitizeBoundedText(
  raw: string | undefined,
  fieldName: string,
  maxLength: number
): string | undefined {
  if (raw === undefined) return undefined;
  const cleaned = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (!cleaned) return undefined;
  if (cleaned.length > maxLength) {
    throw new Error(`Field "${fieldName}" melebihi batas maksimal ${maxLength} karakter.`);
  }
  return cleaned;
}

/**
 * Validates that a supplied URL uses http/https without embedded credentials and
 * belongs to the configured `ALLOWED_ORIGINS` allowlist.
 */
export function validateAllowedHttpUrl(
  rawUrl: string | undefined,
  fieldName: string,
  allowedOrigins: readonly string[]
): string | undefined {
  if (rawUrl === undefined) return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > 1024) {
    throw new Error(`Field "${fieldName}" terlalu panjang.`);
  }

  const probe = trimmed
    .replaceAll('{token}', 'token_sample')
    .replaceAll('{code}', '123456')
    .replaceAll('{phone}', '628123456789');

  let parsed: URL;
  try {
    parsed = new URL(probe);
  } catch {
    throw new Error(`Field "${fieldName}" bukan URL http/https yang valid.`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Field "${fieldName}" wajib menggunakan protokol http atau https.`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`Field "${fieldName}" tidak boleh mengandung kredensial URL.`);
  }
  if (!allowedOrigins.includes(parsed.origin)) {
    throw new Error(`Origin URL pada "${fieldName}" tidak termasuk dalam allowlist ALLOWED_ORIGINS.`);
  }
  return trimmed;
}

/**
 * Validates OTP code syntax (alphanumeric/digits, max length).
 */
export function validateOtpInput(rawCode: string | undefined): string | undefined {
  if (rawCode === undefined) return undefined;
  const trimmed = rawCode.trim();
  if (!trimmed) return undefined;
  if (!/^\d{4,12}$/.test(trimmed)) {
    throw new Error('Field "code" wajib berupa 4 sampai 12 digit angka.');
  }
  return trimmed;
}

/**
 * Validates activation token format (safe alphanumeric/hex/hyphen/underscore).
 */
export function validateTokenInput(rawToken: string | undefined, fieldName = 'token'): string | undefined {
  if (rawToken === undefined) return undefined;
  const trimmed = rawToken.trim();
  if (!trimmed) return undefined;
  if (!/^[A-Za-z0-9_-]{12,128}$/.test(trimmed)) {
    throw new Error(`Format "${fieldName}" tidak valid.`);
  }
  return trimmed;
}

/**
 * Constant-time token comparison.
 */
export function constantTimeTokenEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

/**
 * Redacts sensitive tokens, API keys, and OTPs from diagnostic strings.
 */
export function redactSensitiveText(message: string): string {
  return message
    .replace(/prg_k1_[a-f0-9]+/gi, 'prg_k1_[REDACTED]')
    .replace(/\bBearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/\b([0-9a-f]{32,})\b/gi, '[REDACTED_TOKEN]');
}

export interface RateLimitDecision {
  readonly allowed: boolean;
  readonly retryAfterSec: number;
  readonly error?: string;
}

export interface RateLimiterOptions {
  readonly enabled?: boolean;
  readonly ipWindowMs?: number;
  readonly ipMaxRequests?: number;
  readonly phoneCooldownMs?: number;
  readonly phoneWindowMs?: number;
  readonly phoneMaxRequests?: number;
  readonly verifyFailWindowMs?: number;
  readonly verifyMaxFailures?: number;
}

export class RequestSecurityLimiter {
  private readonly enabled: boolean;
  private readonly ipWindowMs: number;
  private readonly ipMaxRequests: number;
  private readonly phoneCooldownMs: number;
  private readonly phoneWindowMs: number;
  private readonly phoneMaxRequests: number;
  private readonly verifyFailWindowMs: number;
  private readonly verifyMaxFailures: number;

  private readonly ipHits = new Map<string, number[]>();
  private readonly phoneHits = new Map<string, number[]>();
  private readonly verifyFails = new Map<string, number[]>();
  private lastPruneAt = 0;

  constructor(options: RateLimiterOptions = {}) {
    this.enabled = options.enabled ?? true;
    this.ipWindowMs = options.ipWindowMs ?? 60_000;
    this.ipMaxRequests = options.ipMaxRequests ?? 60;
    this.phoneCooldownMs = options.phoneCooldownMs ?? 30_000;
    this.phoneWindowMs = options.phoneWindowMs ?? 300_000;
    this.phoneMaxRequests = options.phoneMaxRequests ?? 5;
    this.verifyFailWindowMs = options.verifyFailWindowMs ?? 300_000;
    this.verifyMaxFailures = options.verifyMaxFailures ?? 8;
  }

  private pruneWindow(timestamps: number[], cutoff: number): number[] {
    let idx = 0;
    while (idx < timestamps.length && timestamps[idx]! <= cutoff) {
      idx += 1;
    }
    return idx > 0 ? timestamps.slice(idx) : timestamps;
  }

  private maybeCleanup(now: number): void {
    if (now - this.lastPruneAt < 60_000) return;
    this.lastPruneAt = now;
    const ipCut = now - this.ipWindowMs;
    for (const [k, arr] of this.ipHits.entries()) {
      const next = this.pruneWindow(arr, ipCut);
      if (next.length === 0) this.ipHits.delete(k);
      else this.ipHits.set(k, next);
    }
    const phoneCut = now - this.phoneWindowMs;
    for (const [k, arr] of this.phoneHits.entries()) {
      const next = this.pruneWindow(arr, phoneCut);
      if (next.length === 0) this.phoneHits.delete(k);
      else this.phoneHits.set(k, next);
    }
    const failCut = now - this.verifyFailWindowMs;
    for (const [k, arr] of this.verifyFails.entries()) {
      const next = this.pruneWindow(arr, failCut);
      if (next.length === 0) this.verifyFails.delete(k);
      else this.verifyFails.set(k, next);
    }
  }

  checkIp(ip: string, now = Date.now()): RateLimitDecision {
    if (!this.enabled) return { allowed: true, retryAfterSec: 0 };
    this.maybeCleanup(now);
    const key = ip.trim() || 'unknown';
    const recent = this.pruneWindow(this.ipHits.get(key) ?? [], now - this.ipWindowMs);
    if (recent.length >= this.ipMaxRequests) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.ipWindowMs - now) / 1000));
      this.ipHits.set(key, recent);
      return {
        allowed: false,
        retryAfterSec,
        error: `Terlalu banyak permintaan dari IP ini. Coba lagi dalam ${retryAfterSec} detik.`,
      };
    }
    recent.push(now);
    this.ipHits.set(key, recent);
    return { allowed: true, retryAfterSec: 0 };
  }

  checkPhoneSend(phoneKey: string, now = Date.now()): RateLimitDecision {
    if (!this.enabled) return { allowed: true, retryAfterSec: 0 };
    this.maybeCleanup(now);
    const key = phoneKey.trim();
    const recent = this.pruneWindow(this.phoneHits.get(key) ?? [], now - this.phoneWindowMs);
    const latest = recent[recent.length - 1];
    if (latest !== undefined && now - latest < this.phoneCooldownMs) {
      const retryAfterSec = Math.max(1, Math.ceil((latest + this.phoneCooldownMs - now) / 1000));
      this.phoneHits.set(key, recent);
      return {
        allowed: false,
        retryAfterSec,
        error: `Mohon tunggu ${retryAfterSec} detik sebelum mengirim OTP/aktivasi lagi ke nomor ini.`,
      };
    }
    if (recent.length >= this.phoneMaxRequests) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.phoneWindowMs - now) / 1000));
      this.phoneHits.set(key, recent);
      return {
        allowed: false,
        retryAfterSec,
        error: `Batas pengiriman OTP/aktivasi ke nomor ini tercapai (${this.phoneMaxRequests}x per 5 menit). Coba lagi dalam ${retryAfterSec} detik.`,
      };
    }
    recent.push(now);
    this.phoneHits.set(key, recent);
    return { allowed: true, retryAfterSec: 0 };
  }

  checkVerifyAllowed(scopeKey: string, now = Date.now()): RateLimitDecision {
    if (!this.enabled) return { allowed: true, retryAfterSec: 0 };
    this.maybeCleanup(now);
    const key = scopeKey.trim() || 'unknown';
    const recent = this.pruneWindow(this.verifyFails.get(key) ?? [], now - this.verifyFailWindowMs);
    this.verifyFails.set(key, recent);
    if (recent.length >= this.verifyMaxFailures) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.verifyFailWindowMs - now) / 1000));
      return {
        allowed: false,
        retryAfterSec,
        error: `Terlalu banyak percobaan verifikasi gagal. Coba lagi dalam ${retryAfterSec} detik.`,
      };
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  recordVerifyFailure(scopeKey: string, now = Date.now()): void {
    if (!this.enabled) return;
    const key = scopeKey.trim() || 'unknown';
    const recent = this.pruneWindow(this.verifyFails.get(key) ?? [], now - this.verifyFailWindowMs);
    recent.push(now);
    this.verifyFails.set(key, recent);
  }

  clearVerifyFailures(scopeKey: string): void {
    this.verifyFails.delete(scopeKey.trim() || 'unknown');
  }
}
