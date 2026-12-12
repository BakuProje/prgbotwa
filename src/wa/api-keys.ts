import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { normalizePhoneDigits } from './jid';

export type ApiKeyRole = 'admin' | 'operator' | 'viewer';

export interface StoredApiKey {
  id: string;
  name: string;
  key: string;
  role: ApiKeyRole;
  sessions: string[];
  allowedIps: string[];
  allowedChats: string[];
  expiresAt: number | null;
  lastUsedAt: number | null;
  createdAt: number;
}

export interface PublicApiKeyView {
  readonly id: string;
  readonly name: string;
  readonly maskedKey: string;
  readonly role: ApiKeyRole;
  readonly sessions: readonly string[];
  readonly allowedIps: readonly string[];
  readonly allowedChats: readonly string[];
  readonly expiresAt: number | null;
  readonly active: boolean;
  readonly lastUsedAt: number | null;
  readonly createdAt: number;
}

export interface ApiKeyMutationInput {
  readonly name?: string;
  readonly role?: ApiKeyRole;
  readonly sessions?: readonly string[];
  readonly allowedIps?: readonly string[];
  readonly allowedChats?: readonly string[];
  readonly expiresAt?: number | null;
}

export interface ApiAuthResult {
  readonly ok: boolean;
  readonly statusCode?: number;
  readonly error?: string;
  readonly record?: StoredApiKey;
}

function generateApiKeyToken(): string {
  return `prg_k1_${randomBytes(16).toString('hex')}`;
}

export function maskApiKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.length <= 10) {
    return `${trimmed.slice(0, 4)}****`;
  }
  return `${trimmed.slice(0, 12)}****`;
}

function normalizeRole(role: unknown): ApiKeyRole {
  if (role === 'admin' || role === 'operator' || role === 'viewer') {
    return role;
  }
  throw new Error('Peran harus berupa admin, operator, atau viewer.');
}

function cleanStringList(values: readonly string[] | undefined): string[] {
  if (!Array.isArray(values)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of values) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function normalizeIpAddress(ip: string): string {
  const trimmed = ip.trim().toLowerCase();
  if (trimmed === '::1') return '127.0.0.1';
  if (trimmed.startsWith('::ffff:')) {
    return trimmed.slice(7);
  }
  return trimmed;
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number.parseInt(part, 10);
    if (octet < 0 || octet > 255) return null;
    num = ((num << 8) | octet) >>> 0;
  }
  return num;
}

function ipMatchesRule(clientIpRaw: string, ruleRaw: string): boolean {
  const clientIp = normalizeIpAddress(clientIpRaw);
  const rule = normalizeIpAddress(ruleRaw);
  if (!rule) return false;
  if (clientIp === rule) return true;

  const slashIdx = rule.indexOf('/');
  if (slashIdx > 0) {
    const baseStr = rule.slice(0, slashIdx);
    const prefix = Number.parseInt(rule.slice(slashIdx + 1), 10);
    const clientInt = ipv4ToInt(clientIp);
    const baseInt = ipv4ToInt(baseStr);
    if (clientInt !== null && baseInt !== null && Number.isInteger(prefix) && prefix >= 0 && prefix <= 32) {
      const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
      return (clientInt & mask) === (baseInt & mask);
    }
  }
  return false;
}

function constantTimeEquals(a: string, b: string): boolean {
  const hashA = createHash('sha256').update(a, 'utf8').digest();
  const hashB = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(hashA, hashB);
}

export class ApiKeyStore {
  private readonly filePath: string;
  private readonly persist: boolean;
  private readonly extraEnvKeys: readonly string[];
  private readonly records: StoredApiKey[] = [];
  private lastWriteAt = 0;

  constructor(
    dbPath: string,
    initialAdminKey = '',
    persist = true,
    extraEnvKeys: readonly string[] = []
  ) {
    this.filePath = join(dirname(dbPath), 'api-keys.json');
    this.persist = persist;
    this.extraEnvKeys = Array.from(
      new Set(extraEnvKeys.map((k) => k.trim()).filter(Boolean))
    );
    this.load(initialAdminKey.trim());
  }

  private load(initialAdminKey: string): void {
    if (this.persist && existsSync(this.filePath)) {
      try {
        const raw = JSON.parse(readFileSync(this.filePath, 'utf8')) as {
          keys?: Partial<StoredApiKey>[];
        };
        if (Array.isArray(raw.keys)) {
          for (const item of raw.keys) {
            if (!item || typeof item.id !== 'string' || typeof item.key !== 'string') continue;
            this.records.push({
              id: item.id,
              name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : 'API Key',
              key: item.key,
              role:
                item.role === 'admin' || item.role === 'operator' || item.role === 'viewer'
                  ? item.role
                  : 'admin',
              sessions: cleanStringList(item.sessions),
              allowedIps: cleanStringList(item.allowedIps),
              allowedChats: cleanStringList(item.allowedChats),
              expiresAt: typeof item.expiresAt === 'number' && Number.isFinite(item.expiresAt) ? item.expiresAt : null,
              lastUsedAt: typeof item.lastUsedAt === 'number' && Number.isFinite(item.lastUsedAt) ? item.lastUsedAt : null,
              createdAt: typeof item.createdAt === 'number' && Number.isFinite(item.createdAt) ? item.createdAt : Date.now(),
            });
          }
        }
      } catch {
        // Ignore corrupt JSON and re-seed below if needed
      }
    }

    if (this.records.length === 0 && initialAdminKey) {
      this.records.push({
        id: 'default-admin',
        name: 'Default Admin Key',
        key: initialAdminKey,
        role: 'admin',
        sessions: [],
        allowedIps: [],
        allowedChats: [],
        expiresAt: null,
        lastUsedAt: null,
        createdAt: Date.now(),
      });
      this.save();
    }
  }

  private save(): void {
    if (!this.persist) return;
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, JSON.stringify({ keys: this.records }, null, 2), 'utf8');
  }

  private isRecordActive(rec: StoredApiKey, now = Date.now()): boolean {
    return rec.expiresAt === null || rec.expiresAt > now;
  }

  private toPublicView(rec: StoredApiKey): PublicApiKeyView {
    return {
      id: rec.id,
      name: rec.name,
      maskedKey: maskApiKey(rec.key),
      role: rec.role,
      sessions: [...rec.sessions],
      allowedIps: [...rec.allowedIps],
      allowedChats: [...rec.allowedChats],
      expiresAt: rec.expiresAt,
      active: this.isRecordActive(rec),
      lastUsedAt: rec.lastUsedAt,
      createdAt: rec.createdAt,
    };
  }

  hasAnyConfiguredKeys(): boolean {
    return this.records.length > 0 || this.extraEnvKeys.length > 0;
  }

  ensureInitializedKey(): string {
    if (this.records.length === 0) {
      const created = this.create({ name: 'Default Admin Key', role: 'admin' });
      return created.key;
    }
    return this.getPrimaryAdminKey();
  }

  getPrimaryAdminKey(): string {
    const activeAdmin = this.records.find((r) => r.role === 'admin' && this.isRecordActive(r));
    if (activeAdmin) return activeAdmin.key;
    const anyAdmin = this.records.find((r) => r.role === 'admin');
    if (anyAdmin) return anyAdmin.key;
    return this.records[0]?.key ?? '';
  }

  listPublic(): PublicApiKeyView[] {
    return this.records.map((r) => this.toPublicView(r));
  }

  create(input: ApiKeyMutationInput): { readonly view: PublicApiKeyView; readonly key: string } {
    const name = input.name?.trim();
    if (!name) {
      throw new Error('Nama kunci API wajib diisi.');
    }
    const role = normalizeRole(input.role ?? 'operator');
    const expiresAt =
      input.expiresAt !== undefined && input.expiresAt !== null && Number.isFinite(input.expiresAt)
        ? Math.trunc(input.expiresAt)
        : null;

    const record: StoredApiKey = {
      id: `key_${randomUUID().slice(0, 8)}`,
      name,
      key: generateApiKeyToken(),
      role,
      sessions: cleanStringList(input.sessions),
      allowedIps: cleanStringList(input.allowedIps),
      allowedChats: cleanStringList(input.allowedChats),
      expiresAt,
      lastUsedAt: null,
      createdAt: Date.now(),
    };
    this.records.push(record);
    this.save();
    return { view: this.toPublicView(record), key: record.key };
  }

  update(id: string, input: ApiKeyMutationInput): PublicApiKeyView {
    const rec = this.records.find((r) => r.id === id);
    if (!rec) {
      throw new Error(`Kunci API "${id}" tidak ditemukan.`);
    }

    const nextRole = input.role !== undefined ? normalizeRole(input.role) : rec.role;
    const nextExpires =
      input.expiresAt === undefined
        ? rec.expiresAt
        : input.expiresAt !== null && Number.isFinite(input.expiresAt)
          ? Math.trunc(input.expiresAt)
          : null;

    if (rec.role === 'admin' && nextRole !== 'admin') {
      const otherActiveAdmins = this.records.filter(
        (r) => r.id !== rec.id && r.role === 'admin' && this.isRecordActive(r)
      );
      if (otherActiveAdmins.length === 0) {
        throw new Error('Minimal harus ada 1 kunci Admin yang aktif.');
      }
    }

    if (input.name !== undefined) {
      const trimmed = input.name.trim();
      if (!trimmed) {
        throw new Error('Nama kunci API tidak boleh kosong.');
      }
      rec.name = trimmed;
    }
    rec.role = nextRole;
    if (input.sessions !== undefined) {
      rec.sessions = cleanStringList(input.sessions);
    }
    if (input.allowedIps !== undefined) {
      rec.allowedIps = cleanStringList(input.allowedIps);
    }
    if (input.allowedChats !== undefined) {
      rec.allowedChats = cleanStringList(input.allowedChats);
    }
    rec.expiresAt = nextExpires;

    this.save();
    return this.toPublicView(rec);
  }

  rotate(id: string): { readonly view: PublicApiKeyView; readonly key: string } {
    const rec = this.records.find((r) => r.id === id);
    if (!rec) {
      throw new Error(`Kunci API "${id}" tidak ditemukan.`);
    }
    rec.key = generateApiKeyToken();
    this.save();
    return { view: this.toPublicView(rec), key: rec.key };
  }

  delete(id: string): void {
    const idx = this.records.findIndex((r) => r.id === id);
    if (idx === -1) {
      throw new Error(`Kunci API "${id}" tidak ditemukan.`);
    }
    const target = this.records[idx]!;
    if (target.role === 'admin') {
      const otherActiveAdmins = this.records.filter(
        (r) => r.id !== target.id && r.role === 'admin' && this.isRecordActive(r)
      );
      if (otherActiveAdmins.length === 0 && this.records.length > 0) {
        throw new Error('Minimal harus ada 1 kunci Admin aktif yang tersisa.');
      }
    }
    this.records.splice(idx, 1);
    this.save();
  }

  authenticate(candidateKey: string, remoteAddress = ''): ApiAuthResult {
    if (this.records.length === 0 && this.extraEnvKeys.length === 0) {
      return { ok: false, statusCode: 401, error: 'Unauthorized: API key wajib dikonfigurasi.' };
    }
    if (!candidateKey) {
      return { ok: false, statusCode: 401, error: 'Unauthorized: API key tidak valid atau tidak ada.' };
    }

    const match = this.records.find((rec) => constantTimeEquals(rec.key, candidateKey));
    if (!match) {
      const matchedEnvKey = this.extraEnvKeys.find((envKey) => constantTimeEquals(envKey, candidateKey));
      if (matchedEnvKey) {
        return {
          ok: true,
          record: {
            id: 'env-api-key',
            name: 'PRG_BOT_API_KEY (Env)',
            key: matchedEnvKey,
            role: 'admin',
            sessions: [],
            allowedIps: [],
            allowedChats: [],
            expiresAt: null,
            lastUsedAt: Date.now(),
            createdAt: Date.now(),
          },
        };
      }
      return { ok: false, statusCode: 401, error: 'Unauthorized: API key tidak valid atau tidak ada.' };
    }

    if (!this.isRecordActive(match)) {
      return { ok: false, statusCode: 401, error: 'Kunci API sudah kedaluwarsa.' };
    }

    if (match.allowedIps.length > 0) {
      const ipAllowed = match.allowedIps.some((rule) => ipMatchesRule(remoteAddress, rule));
      if (!ipAllowed) {
        return { ok: false, statusCode: 403, error: 'Forbidden: Alamat IP Anda tidak diizinkan untuk kunci API ini.' };
      }
    }

    const now = Date.now();
    match.lastUsedAt = now;
    if (now - this.lastWriteAt > 5_000) {
      this.lastWriteAt = now;
      this.save();
    }

    return { ok: true, record: match };
  }
}

export function isSessionAllowedByKey(
  record: StoredApiKey | undefined,
  sessionId: string,
  sessionName?: string
): boolean {
  if (!record || record.sessions.length === 0) return true;
  const targets = [sessionId.toLowerCase(), sessionName?.toLowerCase()].filter(Boolean);
  return record.sessions.some((allowed) => targets.includes(allowed.toLowerCase()));
}

export function isChatAllowedByKey(
  record: StoredApiKey | undefined,
  chatTarget: string,
  defaultCountryCode = '62'
): boolean {
  if (!record || record.allowedChats.length === 0) return true;
  const rawLower = chatTarget.trim().toLowerCase();
  let normalizedDigits = '';
  try {
    normalizedDigits = normalizePhoneDigits(chatTarget, defaultCountryCode);
  } catch {
    normalizedDigits = '';
  }

  return record.allowedChats.some((rule) => {
    const r = rule.trim().toLowerCase();
    if (!r) return false;
    if (r === rawLower) return true;
    const ruleBase = r.replace(/@c\.us$|@s\.whatsapp\.net$/, '');
    const targetBase = rawLower.replace(/@c\.us$|@s\.whatsapp\.net$/, '');
    if (ruleBase === targetBase) return true;
    if (normalizedDigits) {
      try {
        return normalizePhoneDigits(rule, defaultCountryCode) === normalizedDigits;
      } catch {
        return false;
      }
    }
    return false;
  });
}
