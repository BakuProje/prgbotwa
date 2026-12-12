import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createNoopLogger, createPinoLogger, createStore, type Logger, type WaStore } from 'zapo-js';
import { createSqliteStore } from '@zapo-js/store-sqlite';
import type { AppConfig } from '../config';
import { ApiKeyStore } from './api-keys';
import {
  PrgWaBot,
  type BotStatusSnapshot,
  type ChatUpdateEvent,
  type IncomingMessageHandler,
  type PairingStartupChoice,
  type SendOtpInput,
  type SendOtpResult,
  type SendProgressInput,
  type SendProgressResult,
} from './client';
import { normalizePhoneDigits } from './jid';
import type { ChatListFilter, ChatMessageItem, ChatProfileInfo, ChatScope, ChatThreadSummary } from './client';
import type { ActivationVerifyResult, OtpVerifyResult } from './otp';
import { PersistentDedupeStore } from './progress-store';

export interface StoredSessionMeta {
  readonly id: string;
  readonly name: string;
  readonly createdAtMs: number;
  readonly lastActiveAtMs: number;
}

export interface CreateSessionInput {
  readonly name: string;
  readonly mode: 'qr' | 'pairing';
  readonly phone?: string;
  readonly customCode?: string;
}

function toSessionSlug(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'session';
}

export class SessionManager {
  readonly config: AppConfig;
  readonly apiKeys: ApiKeyStore;
  readonly progressDedupe: PersistentDedupeStore;
  private readonly registryPath: string;
  private readonly bots = new Map<string, PrgWaBot>();
  private readonly metas = new Map<string, StoredSessionMeta>();
  private messageHandler?: IncomingMessageHandler;
  private readonly chatUpdateListeners = new Set<(event: ChatUpdateEvent) => void>();
  private logger?: Logger;
  private store?: WaStore;
  private readonly startedAt = Date.now();

  constructor(config: AppConfig) {
    this.config = config;
    this.registryPath = join(dirname(config.dbPath), 'sessions.json');
    this.apiKeys = new ApiKeyStore(config.dbPath, config.apiKey, true, config.extraApiKeys ?? []);
    this.apiKeys.ensureInitializedKey();
    this.progressDedupe = new PersistentDedupeStore(config.dbPath, true);
  }

  onIncomingMessage(handler: IncomingMessageHandler): void {
    this.messageHandler = handler;
    for (const bot of this.bots.values()) {
      bot.onIncomingMessage(handler);
    }
  }

  onChatUpdate(listener: (event: ChatUpdateEvent) => void): () => void {
    this.chatUpdateListeners.add(listener);
    return () => {
      this.chatUpdateListeners.delete(listener);
    };
  }

  async init(): Promise<void> {
    mkdirSync(dirname(this.config.dbPath), { recursive: true });
    this.logger =
      this.config.logLevel === 'silent'
        ? createNoopLogger('error')
        : await createPinoLogger({
            level: this.config.logLevel,
            pretty: true,
          });

    this.store = createStore({
      backends: {
        sqlite: createSqliteStore({
          path: this.config.dbPath,
          driver: 'auto',
        }),
      },
      providers: {
        auth: 'sqlite',
        signal: 'sqlite',
        preKey: 'sqlite',
        session: 'sqlite',
        identity: 'sqlite',
        senderKey: 'sqlite',
        appState: 'sqlite',
        privacyToken: 'sqlite',
        messages: 'sqlite',
        threads: 'sqlite',
        contacts: 'sqlite',
      },
    });

    const loaded = this.loadRegistry();

    // Backward compatibility: if user had an already-paired default session in SQLite before sessions.json existed
    if (loaded.length === 0 && !existsSync(this.registryPath)) {
      const legacyCreds = await this.store.session(this.config.sessionId).auth.load();
      if (legacyCreds?.meJid) {
        const now = Date.now();
        loaded.push({
          id: this.config.sessionId,
          name: 'prgbot',
          createdAtMs: now,
          lastActiveAtMs: now,
        });
      }
    }

    for (const meta of loaded) {
      this.metas.set(meta.id, meta);
      const bot = this.instantiateBot(meta);
      await bot.initStorage();
      await bot.start();
    }
    this.saveRegistry();
  }

  private loadRegistry(): StoredSessionMeta[] {
    if (!existsSync(this.registryPath)) {
      return [];
    }
    try {
      const raw = JSON.parse(readFileSync(this.registryPath, 'utf8')) as {
        sessions?: StoredSessionMeta[];
      };
      return Array.isArray(raw.sessions) ? raw.sessions : [];
    } catch {
      return [];
    }
  }

  private saveRegistry(): void {
    mkdirSync(dirname(this.registryPath), { recursive: true });
    const list = Array.from(this.metas.values());
    writeFileSync(this.registryPath, JSON.stringify({ sessions: list }, null, 2), 'utf8');
  }

  private instantiateBot(meta: StoredSessionMeta): PrgWaBot {
    const bot = new PrgWaBot(this.config, {
      sessionId: meta.id,
      sessionName: meta.name,
      createdAtMs: meta.createdAtMs,
      lastActiveAtMs: meta.lastActiveAtMs,
      store: this.store,
      logger: this.logger,
      ownsStore: false,
      dedupeStore: this.progressDedupe,
    });
    if (this.messageHandler) {
      bot.onIncomingMessage(this.messageHandler);
    }
    bot.onChatUpdate((event) => {
      for (const listener of this.chatUpdateListeners) {
        try {
          listener(event);
        } catch {
          // ignore listener error
        }
      }
    });
    this.bots.set(meta.id, bot);
    return bot;
  }

  private generateUniqueSessionId(name: string): string {
    const base = toSessionSlug(name);
    if (!this.metas.has(base)) {
      return base;
    }
    let counter = 2;
    while (this.metas.has(`${base}-${counter}`)) {
      counter += 1;
    }
    return `${base}-${counter}`;
  }

  listSessions(): BotStatusSnapshot[] {
    return Array.from(this.bots.values()).map((bot) => bot.getStatus());
  }

  getSession(sessionId?: string): PrgWaBot {
    const requested = sessionId?.trim();
    if (requested) {
      const exact = this.bots.get(requested);
      if (exact) return exact;
      for (const bot of this.bots.values()) {
        if (bot.sessionName.toLowerCase() === requested.toLowerCase()) {
          return bot;
        }
      }
      if (requested !== this.config.sessionId) {
        throw new Error(`Sesi "${sessionId}" tidak ditemukan.`);
      }
    }

    for (const bot of this.bots.values()) {
      if (bot.getStatus().connected) {
        return bot;
      }
    }
    const first = this.bots.values().next().value;
    if (!first) {
      throw new Error('Belum ada sesi WhatsApp. Buat sesi baru di dashboard terlebih dahulu.');
    }
    return first;
  }

  async createSession(input: CreateSessionInput): Promise<BotStatusSnapshot> {
    const cleanName = input.name.trim();
    if (!cleanName) {
      throw new Error('Nama sesi wajib diisi.');
    }

    const phoneDigits = input.phone?.trim()
      ? normalizePhoneDigits(input.phone, this.config.defaultCountryCode)
      : undefined;

    if (input.mode === 'pairing' && !phoneDigits) {
      throw new Error('Nomor WhatsApp wajib diisi untuk Pairing Code.');
    }

    const id = this.generateUniqueSessionId(cleanName);
    const now = Date.now();
    const meta: StoredSessionMeta = {
      id,
      name: cleanName,
      createdAtMs: now,
      lastActiveAtMs: now,
    };

    this.metas.set(id, meta);
    this.saveRegistry();

    const bot = this.instantiateBot(meta);
    await bot.initStorage();

    const choice: PairingStartupChoice =
      input.mode === 'pairing'
        ? {
            mode: 'pairing',
            phone: phoneDigits,
            customCode: input.customCode,
          }
        : {
            mode: 'qr',
            phone: phoneDigits,
          };

    await bot.start(choice);
    if (input.mode === 'pairing' && phoneDigits) {
      try {
        await bot.requestPairingCode(phoneDigits, input.customCode);
      } catch (err) {
        await bot.stop().catch(() => {});
        await bot.clearStoredData().catch(() => {});
        this.bots.delete(id);
        this.metas.delete(id);
        this.saveRegistry();
        throw err;
      }
    }
    return bot.getStatus();
  }

  async startSession(sessionId: string): Promise<BotStatusSnapshot> {
    const bot = this.getSession(sessionId);
    await bot.reconnectNow();
    return bot.getStatus();
  }

  async stopSession(sessionId: string): Promise<BotStatusSnapshot> {
    const bot = this.getSession(sessionId);
    await bot.stop();
    return bot.getStatus();
  }

  async logoutSession(sessionId: string): Promise<void> {
    const bot = this.getSession(sessionId);
    await bot.logout();
  }

  async deleteSession(sessionId: string): Promise<void> {
    const bot = this.getSession(sessionId);
    await bot.stop();
    await bot.clearStoredData();
    this.bots.delete(bot.sessionId);
    this.metas.delete(bot.sessionId);
    this.saveRegistry();
  }

  async startQrForSession(sessionId: string, phone?: string) {
    const bot = this.getSession(sessionId);
    return bot.startQrSession(phone);
  }

  async requestPairingCode(phone: string, customCode?: string, sessionId?: string): Promise<{ sessionId: string; code: string }> {
    const bot = this.getSession(sessionId);
    const code = await bot.requestPairingCode(phone, customCode);
    return { sessionId: bot.sessionId, code };
  }

  async sendText(to: string, text: string, sessionId?: string) {
    return this.getSession(sessionId).sendText(to, text);
  }

  async sendOtp(input: SendOtpInput, sessionId?: string): Promise<SendOtpResult> {
    return this.getSession(sessionId).sendOtp(input);
  }

  async sendProgressNotification(
    input: SendProgressInput,
    sessionId?: string
  ): Promise<SendProgressResult> {
    return this.getSession(sessionId).sendProgressNotification(input);
  }

  async requestAndSendOtp(input: Omit<SendOtpInput, 'code'> & { readonly code?: string }, sessionId?: string) {
    return this.getSession(sessionId).requestAndSendOtp(input);
  }

  verifyOtp(to: string, code: string, sessionId?: string): OtpVerifyResult {
    return this.getSession(sessionId).verifyOtp(to, code);
  }

  verifyActivationToken(token: string, sessionId?: string): ActivationVerifyResult {
    if (sessionId) {
      return this.getSession(sessionId).verifyActivationToken(token);
    }
    for (const bot of this.bots.values()) {
      const res = bot.verifyActivationToken(token);
      if (res.valid || res.reason === 'expired') {
        return res;
      }
    }
    return { valid: false, reason: 'not_found' };
  }

  async listChats(
    sessionId?: string,
    limit = 80,
    search?: string,
    filter: ChatListFilter = 'all',
    scope: ChatScope = 'chats'
  ): Promise<{ sessionId: string; chats: ChatThreadSummary[] }> {
    if (this.bots.size === 0) {
      return { sessionId: '', chats: [] };
    }
    const bot = this.getSession(sessionId);
    const chats = await bot.listChats(limit, search, filter, scope);
    return { sessionId: bot.sessionId, chats };
  }

  async getChatMessages(threadJid: string, sessionId?: string, limit = 50): Promise<ChatMessageItem[]> {
    return this.getSession(sessionId).getChatMessages(threadJid, limit);
  }

  async getChatProfile(threadJid: string, sessionId?: string): Promise<ChatProfileInfo> {
    return this.getSession(sessionId).getChatProfile(threadJid);
  }

  async getBatchAvatars(jids: readonly string[], sessionId?: string): Promise<Record<string, string | null>> {
    return this.getSession(sessionId).getBatchAvatars(jids);
  }

  getStatusSnapshot(sessionId?: string): BotStatusSnapshot & { readonly sessions: readonly BotStatusSnapshot[] } {
    const sessions = this.listSessions();
    if (sessions.length === 0) {
      return {
        botName: this.config.botName,
        sessionId: '',
        sessionName: '-',
        status: 'stopped',
        connected: false,
        registered: false,
        meJid: null,
        meNumber: null,
        meDisplayName: null,
        qrString: null,
        qrDataUrl: null,
        qrUpdatedAt: null,
        pairingCode: null,
        defaultCustomPairingCode: this.config.pairingCode,
        lastError: null,
        lastDisconnectReason: null,
        lastDisconnectAt: null,
        disconnectCount: 0,
        connectedAt: null,
        lastActiveAt: this.startedAt,
        createdAt: this.startedAt,
        uptimeSec: Math.floor((Date.now() - this.startedAt) / 1000),
        chatCount: 0,
        apiKeyConfigured: this.config.apiKey.length > 0,
        sessions,
      };
    }

    const active = sessionId
      ? this.getSession(sessionId).getStatus()
      : (sessions.find((s) => s.connected) ?? sessions[0]);

    return {
      ...active,
      sessions,
    };
  }

  async shutdown(): Promise<void> {
    for (const bot of this.bots.values()) {
      await bot.shutdown();
    }
    try {
      await this.store?.destroy();
    } catch {
      // ignore store destroy errors
    }
  }
}
