import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { LogLevel } from 'zapo-js';
import { parseAllowedOrigins } from './server/security';
import { DEFAULT_CUSTOM_PAIRING_CODE } from './wa/pairing';

function loadDotEnv(envPath: string): void {
  if (!existsSync(envPath)) {
    return;
  }
  const raw = readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadDotEnv(resolve(process.cwd(), '.env'));

export type AppLogLevel = LogLevel | 'silent';
const VALID_LOG_LEVELS = new Set<AppLogLevel>(['silent', 'trace', 'debug', 'info', 'warn', 'error']);
export type PairingModeConfig = 'qr' | 'pairing';

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function parseLogLevel(raw: string | undefined): AppLogLevel {
  const normalized = (raw ?? 'silent').trim().toLowerCase() as AppLogLevel;
  return VALID_LOG_LEVELS.has(normalized) ? normalized : 'silent';
}

function parsePairingMode(raw: string | undefined): PairingModeConfig {
  const normalized = (raw ?? 'qr').trim().toLowerCase();
  return normalized === 'pairing' ? 'pairing' : 'qr';
}

export interface WabaConfig {
  readonly phoneNumberId: string;
  readonly accessToken: string;
  readonly apiVersion: string;
  readonly otpTemplateName: string;
  readonly activationTemplateName: string;
  readonly templateLang: string;
}

export interface SecurityConfig {
  readonly ipMaxPerMinute: number;
  readonly otpCooldownMs: number;
  readonly otpMaxPerPhone: number;
  readonly otpWindowMs: number;
}

export interface AppConfig {
  readonly botName: string;
  readonly sessionId: string;
  readonly dbPath: string;
  readonly host: string;
  readonly port: number;
  readonly apiKey: string;
  readonly extraApiKeys: readonly string[];
  readonly appUrl: string;
  readonly publicPrgSpinUrl: string;
  readonly allowedOrigins: readonly string[];
  readonly pairingMode: PairingModeConfig;
  readonly pairingPhone: string;
  readonly pairingCode: string;
  readonly otpLength: number;
  readonly otpTtlMinutes: number;
  readonly defaultCountryCode: string;
  readonly defaultOtpVerifyUrl: string;
  readonly defaultPrgSpinUrl: string;
  readonly logLevel: AppLogLevel;
  readonly waba: WabaConfig;
  readonly security: SecurityConfig;
}

const resolvedPort = parsePositiveInt(process.env.PORT, 3000);
const rawConfiguredAppUrl =
  process.env.PUBLIC_PRG_SPIN_URL?.trim() ||
  process.env.APP_URL?.trim() ||
  process.env.PRG_SPIN_URL?.trim() ||
  process.env.DEFAULT_PRG_SPIN_URL?.trim() ||
  'https://prgspin.web.id';
const resolvedPrgSpinUrl =
  /localhost|127\.0\.0\.1|0\.0\.0\.0|\{APP_URL\}/i.test(rawConfiguredAppUrl)
    ? 'https://prgspin.web.id'
    : rawConfiguredAppUrl.replace(/\/$/, '');
const resolvedApiKeys = Array.from(
  new Set(
    [process.env.PRG_BOT_API_KEY?.trim() || '', process.env.API_KEY?.trim() || ''].filter(Boolean)
  )
);

export const config: AppConfig = {
  botName: process.env.BOT_NAME?.trim() || 'PRG BOT',
  sessionId: process.env.SESSION_ID?.trim() || 'prg-bot',
  dbPath: resolve(process.cwd(), process.env.DB_PATH?.trim() || '.auth/prg-bot.sqlite'),
  host: process.env.HOST?.trim() || '127.0.0.1',
  port: resolvedPort,
  apiKey: resolvedApiKeys[0] ?? '',
  extraApiKeys: resolvedApiKeys,
  appUrl: resolvedPrgSpinUrl,
  publicPrgSpinUrl: resolvedPrgSpinUrl,
  allowedOrigins: parseAllowedOrigins(process.env.ALLOWED_ORIGINS, [
    'https://prgspin.web.id',
    'https://www.prgspin.web.id',
    'http://localhost:3002',
    'http://127.0.0.1:3002',
    `http://localhost:${resolvedPort}`,
    `http://127.0.0.1:${resolvedPort}`,
    resolvedPrgSpinUrl,
  ]),
  pairingMode: parsePairingMode(process.env.PAIRING_MODE),
  pairingPhone: process.env.PAIRING_PHONE?.trim() || '',
  pairingCode: process.env.PAIRING_CODE?.trim() || DEFAULT_CUSTOM_PAIRING_CODE,
  otpLength: Math.min(12, Math.max(4, parsePositiveInt(process.env.OTP_LENGTH, 6))),
  otpTtlMinutes: parsePositiveInt(process.env.OTP_TTL_MINUTES, 5),
  defaultCountryCode: (process.env.DEFAULT_COUNTRY_CODE?.trim() || '62').replace(/\D/g, '') || '62',
  defaultOtpVerifyUrl:
    process.env.DEFAULT_OTP_VERIFY_URL?.trim() || process.env.PRG_SPIN_VERIFY_URL?.trim() || '',
  defaultPrgSpinUrl: resolvedPrgSpinUrl,
  logLevel: parseLogLevel(process.env.LOG_LEVEL),
  waba: {
    phoneNumberId: process.env.WABA_PHONE_NUMBER_ID?.trim() || '',
    accessToken: process.env.WABA_ACCESS_TOKEN?.trim() || '',
    apiVersion: process.env.WABA_API_VERSION?.trim() || 'v21.0',
    otpTemplateName: process.env.WABA_OTP_TEMPLATE?.trim() || 'prg_otp_button',
    activationTemplateName: process.env.WABA_ACTIVATION_TEMPLATE?.trim() || 'prg_activation_button',
    templateLang: process.env.WABA_TEMPLATE_LANG?.trim() || 'id',
  },
  security: {
    ipMaxPerMinute: parsePositiveInt(process.env.RATE_LIMIT_IP_MAX, 60),
    otpCooldownMs: parsePositiveInt(process.env.OTP_COOLDOWN_MS, 30_000),
    otpMaxPerPhone: parsePositiveInt(process.env.OTP_MAX_PER_PHONE, 5),
    otpWindowMs: parsePositiveInt(process.env.OTP_WINDOW_MS, 300_000),
  },
};
