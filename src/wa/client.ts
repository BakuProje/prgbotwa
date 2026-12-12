import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import QRCode from 'qrcode';
import {
  createNoopLogger,
  createPinoLogger,
  createStore,
  isGroupJid,
  isNewsletterJid,
  isStatusBroadcastJid,
  proto,
  toUserJid,
  WaClient,
  type Logger,
  type Proto,
  type WaIncomingMessageEvent,
  type WaMessagePublishResult,
  type WaReceiptStatus,
  type WaSendMessageOptions,
  type WaStore,
} from 'zapo-js';
import { createSqliteStore } from '@zapo-js/store-sqlite';
import type { AppConfig } from '../config';
import { formatJidDisplay, normalizePhoneDigits, normalizePhoneToJid } from './jid';
import {
  decodeStoredMessageBytes,
  decodeStoredMessageCard,
  describeProtoMessage,
  isProtocolOnlyMessage,
  isProtocolOnlyMessageBytes,
  type StoredMessageCard,
} from './message-preview';
import {
  ActivationStore,
  buildActivationAeroUrlMessage,
  buildActivationQuickReplyMessage,
  buildActivationTemplateUrlMessage,
  buildActivationTextMessage,
  buildOtpAeroStyleMessage,
  buildOtpInteractiveMessage,
  buildOtpTextFallback,
  buildOtpViewOnceV2Message,
  buildProgressAeroUrlMessage,
  buildProgressTemplateUrlMessage,
  buildProgressTextFallback,
  generateActivationToken,
  generateOtpCode,
  OtpStore,
  resolveActivationTargetUrl,
  resolveOtpAutoFillUrl,
  resolvePublicPrgSpinUrl,
  type ActivationVerifyResult,
  type OtpVerifyResult,
  type VerificationSendMode,
} from './otp';
import { formatPairingCodeDisplay, validateCustomPairingCode } from './pairing';
import { PersistentDedupeStore } from './progress-store';
import { isWabaConfigured, sendWabaTemplateMessage } from './waba';

export type BotConnectionState = 'starting' | 'connecting' | 'qr' | 'pairing_code' | 'open' | 'close' | 'stopped';
export type ChatListFilter = 'all' | 'unread' | 'direct' | 'group';
export type ChatScope = 'chats' | 'channels';

export interface ChatProfileInfo {
  readonly jid: string;
  readonly name: string;
  readonly number: string;
  readonly isGroup: boolean;
  readonly isChannel: boolean;
  readonly avatarUrl: string | null;
  readonly about: string | null;
  readonly memberCount: number | null;
}

export interface PairingStartupChoice {
  readonly mode: 'qr' | 'pairing';
  readonly phone?: string;
  readonly customCode?: string;
}

export interface ChatThreadSummary {
  readonly jid: string;
  readonly name: string;
  readonly number: string;
  readonly isGroup: boolean;
  readonly isChannel: boolean;
  readonly avatarUrl: string | null;
  readonly unreadCount: number;
  readonly archived: boolean;
  readonly pinned: boolean;
  readonly lastMessageText: string;
  readonly lastMessageFromMe: boolean;
  readonly lastMessageAt: number | null;
}

export interface ChatMessageItem {
  readonly id: string;
  readonly threadJid: string;
  readonly senderJid: string | null;
  readonly senderDisplay: string;
  readonly fromMe: boolean;
  readonly text: string;
  readonly card?: StoredMessageCard | null;
  readonly timestampMs: number | null;
}

export interface ChatUpdateEvent {
  readonly sessionId: string;
  readonly threadJid: string;
  readonly kind: 'message' | 'outgoing' | 'receipt';
}

export interface OtpAttemptDiagnostic {
  readonly mode: OtpDeliveryMode;
  readonly messageId: string;
  readonly ackError: number | null;
  readonly errorMessage?: string;
  readonly ackAttrs?: Readonly<Record<string, string>>;
  readonly receiptStatus: WaReceiptStatus | null;
}

export interface LastOtpDiagnostics {
  readonly at: number;
  readonly to: string;
  readonly deliveryMode: OtpDeliveryMode;
  readonly delivered: boolean;
  readonly attempts: readonly OtpAttemptDiagnostic[];
}

export interface BotStatusSnapshot {
  readonly botName: string;
  readonly sessionId: string;
  readonly sessionName: string;
  readonly status: BotConnectionState;
  readonly connected: boolean;
  readonly registered: boolean;
  readonly meJid: string | null;
  readonly meNumber: string | null;
  readonly meDisplayName: string | null;
  readonly meAvatarUrl?: string | null;
  readonly qrString: string | null;
  readonly qrDataUrl: string | null;
  readonly qrUpdatedAt: number | null;
  readonly pairingCode: string | null;
  readonly defaultCustomPairingCode: string;
  readonly lastError: string | null;
  readonly lastDisconnectReason: string | null;
  readonly lastDisconnectAt: number | null;
  readonly disconnectCount: number;
  readonly connectedAt: number | null;
  readonly lastActiveAt: number;
  readonly createdAt: number;
  readonly uptimeSec: number;
  readonly chatCount: number;
  readonly apiKeyConfigured: boolean;
  readonly lastOtpDiagnostics?: LastOtpDiagnostics | null;
}

export interface SendOtpInput {
  readonly to: string;
  readonly code?: string;
  readonly header?: string;
  readonly body?: string;
  readonly footer?: string;
  readonly buttonText?: string;
  readonly rewardText?: string;
  readonly ttlMinutes?: number;
  readonly quote?: WaIncomingMessageEvent;
  readonly mode?: VerificationSendMode;
  readonly activationUrl?: string;
  readonly verifyUrl?: string;
  readonly urlButtonText?: string;
  readonly token?: string;
  readonly origin?: string;
  readonly allowLinkFallback?: boolean;
}

export type OtpDeliveryMode =
  | 'waba_cloud_api'
  | 'baileys7_cta_copy_direct'
  | 'baileys7_cta_copy_view_once'
  | 'baileys7_cta_copy_bot'
  | 'aero_copy'
  | 'aero_combo'
  | 'aero_copy_bot'
  | 'aero_url'
  | 'aero_url_wire'
  | 'template_activation_url'
  | 'quick_reply_activation'
  | 'interactive_bot'
  | 'buttons_native_flow'
  | 'template_copy_url'
  | 'interactive_view_once_v2_bot'
  | 'interactive_view_once_bot'
  | 'interactive_view_once'
  | 'activation_link'
  | 'text_fallback';

export interface SendProgressInput {
  readonly to: string;
  readonly memberName?: string;
  readonly hours?: number;
  readonly rewardText?: string;
  readonly targetUrl?: string;
  readonly header?: string;
  readonly body?: string;
  readonly footer?: string;
  readonly buttonText?: string;
  readonly allowLinkFallback?: boolean;
  readonly dedupeKey?: string;
}

export interface SendProgressResult {
  readonly to: string;
  readonly hours: number;
  readonly targetUrl: string;
  readonly messageId: string;
  readonly publish: WaMessagePublishResult;
  readonly delivered: boolean;
  readonly deliveryMode: OtpDeliveryMode;
  readonly receiptStatus: WaReceiptStatus | null;
  readonly attempts?: readonly OtpAttemptDiagnostic[];
  readonly skipped?: boolean;
  readonly skippedDuplicate?: boolean;
  readonly reason?: string;
}

export interface SendOtpResult {
  readonly to: string;
  readonly code: string;
  readonly mode?: VerificationSendMode;
  readonly token?: string;
  readonly activationUrl?: string;
  readonly messageId: string;
  readonly publish: WaMessagePublishResult;
  readonly delivered?: boolean;
  readonly deliveryMode?: OtpDeliveryMode;
  readonly receiptStatus?: WaReceiptStatus | null;
  readonly attempts?: readonly OtpAttemptDiagnostic[];
}

export type IncomingMessageHandler = (
  event: WaIncomingMessageEvent,
  bot: PrgWaBot
) => Promise<void> | void;

export interface PrgWaBotOptions {
  readonly sessionId?: string;
  readonly sessionName?: string;
  readonly createdAtMs?: number;
  readonly lastActiveAtMs?: number;
  readonly store?: WaStore;
  readonly logger?: Logger;
  readonly ownsStore?: boolean;
  readonly dedupeStore?: PersistentDedupeStore;
}

export class PrgWaBot {
  readonly config: AppConfig;
  readonly sessionId: string;
  readonly sessionName: string;
  readonly createdAtMs: number;
  readonly otpStore: OtpStore;
  readonly activationStore: ActivationStore;

  private logger?: Logger;
  private store?: WaStore;
  private readonly ownsStore: boolean;
  private client?: WaClient;
  private messageHandler?: IncomingMessageHandler;

  private status: BotConnectionState = 'stopped';
  private qrString: string | null = null;
  private qrDataUrl: string | null = null;
  private qrUpdatedAt: number | null = null;
  private pairingCode: string | null = null;
  private lastError: string | null = null;
  private lastDisconnectReason: string | null = null;
  private lastDisconnectAt: number | null = null;
  private disconnectCount = 0;
  private connectedAt: number | null = null;
  private lastActiveAtMs: number;
  private readonly startedAt = Date.now();
  private cachedChatCount = 0;
  private readonly avatarCache = new Map<string, { url: string | null; expiresAt: number }>();
  private readonly deliveryReceipts = new Map<string, WaReceiptStatus>();
  private readonly deliveryWaiters = new Map<string, (status: WaReceiptStatus) => void>();
  private readonly chatUpdateListeners = new Set<(event: ChatUpdateEvent) => void>();
  private lastOtpDiagnostics: LastOtpDiagnostics | null = null;
  private readonly progressDedupe: PersistentDedupeStore;
  private readonly inFlightDedupeKeys = new Set<string>();
  private readonly pendingWireOverrides = new Map<string, { readonly nativeFlowName: string; readonly stripViewOnceMeta: boolean }>();

  private stoppedManually = false;
  private shuttingDown = false;
  private reconnectAttempts = 0;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private initialPairingCodeRequested = false;
  private pairingCodeRequestInFlight: Promise<string> | null = null;
  private activePairingChoice: PairingStartupChoice = { mode: 'qr' };

  constructor(config: AppConfig, options: PrgWaBotOptions = {}) {
    this.config = config;
    this.sessionId = options.sessionId ?? config.sessionId;
    this.sessionName = options.sessionName ?? this.sessionId;
    this.createdAtMs = options.createdAtMs ?? Date.now();
    this.lastActiveAtMs = options.lastActiveAtMs ?? this.createdAtMs;
    this.store = options.store;
    this.logger = options.logger;
    this.ownsStore = options.ownsStore ?? !options.store;
    this.otpStore = new OtpStore(5);
    this.activationStore = new ActivationStore();
    this.progressDedupe = options.dedupeStore ?? new PersistentDedupeStore(config.dbPath, this.ownsStore);
  }

  onIncomingMessage(handler: IncomingMessageHandler): void {
    this.messageHandler = handler;
  }

  onChatUpdate(listener: (event: ChatUpdateEvent) => void): () => void {
    this.chatUpdateListeners.add(listener);
    return () => {
      this.chatUpdateListeners.delete(listener);
    };
  }

  private emitChatUpdate(threadJid: string, kind: ChatUpdateEvent['kind']): void {
    const evt: ChatUpdateEvent = {
      sessionId: this.sessionId,
      threadJid,
      kind,
    };
    for (const listener of this.chatUpdateListeners) {
      try {
        listener(evt);
      } catch {
        // ignore listener error
      }
    }
  }

  async initStorage(): Promise<{ hasExistingSession: boolean }> {
    if (!this.logger) {
      this.logger =
        this.config.logLevel === 'silent'
          ? createNoopLogger('error')
          : await createPinoLogger({
              level: this.config.logLevel,
              pretty: true,
            });
    }

    if (!this.store) {
      mkdirSync(dirname(this.config.dbPath), { recursive: true });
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
    }

    const session = this.store.session(this.sessionId);
    const [creds, threads] = await Promise.all([
      session.auth.load(),
      session.threads.list(200),
    ]);
    this.cachedChatCount = threads.filter((t) => !isStatusBroadcastJid(t.jid)).length;

    return {
      hasExistingSession: Boolean(creds?.meJid),
    };
  }

  async start(pairingChoice?: PairingStartupChoice): Promise<void> {
    await this.initStorage();
    this.stoppedManually = false;

    if (pairingChoice) {
      this.activePairingChoice = pairingChoice;
    } else if (this.config.pairingMode === 'pairing' && this.config.pairingPhone) {
      this.activePairingChoice = {
        mode: 'pairing',
        phone: this.config.pairingPhone,
        customCode: this.config.pairingCode,
      };
    } else {
      this.activePairingChoice = { mode: 'qr' };
    }

    this.createAndWireClient();
    void this.connectLoop();
  }

  async stop(): Promise<void> {
    this.stoppedManually = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.qrString = null;
    this.qrDataUrl = null;
    this.pairingCode = null;
    this.connectedAt = null;
    this.status = 'stopped';
    try {
      await this.client?.disconnect();
    } catch {
      // ignore disconnect errors
    }
  }

  async clearStoredData(): Promise<void> {
    if (!this.store) return;
    const session = this.store.session(this.sessionId);
    const clearCalls: Array<Promise<unknown>> = [
      session.auth.clear(),
      session.signal.clear(),
      session.preKey.clear(),
      session.session.clear(),
      session.identity.clear(),
      session.senderKey.clear(),
      session.appState.clear(),
      session.messages.clear(),
      session.threads.clear(),
      session.contacts.clear(),
      session.privacyToken.clear(),
    ];
    await Promise.allSettled(clearCalls);
    await session.destroy();
  }

  private createAndWireClient(): void {
    if (!this.store || !this.logger) {
      throw new Error('Storage belum diinisialisasi.');
    }

    this.client = new WaClient(
      {
        store: this.store,
        sessionId: this.sessionId,
        deviceOsDisplayName: `${this.config.botName} (${this.sessionName})`,
        connectTimeoutMs: 20_000,
        nodeQueryTimeoutMs: 30_000,
        recoverFromClientTooOld: true,
        markOnlineOnConnect: true,
        history: {
          enabled: true,
          requireFullSync: false,
        },
      },
      this.logger
    );

    this.installInteractiveWirePatch();

    this.client.on('auth_qr', async ({ qr }) => {
      if (this.stoppedManually) return;
      if (this.activePairingChoice.mode === 'pairing' && this.activePairingChoice.phone) {
        if (!this.initialPairingCodeRequested && !this.pairingCodeRequestInFlight) {
          this.initialPairingCodeRequested = true;
          try {
            await this.requestPairingCodeInternal(
              this.activePairingChoice.phone,
              this.activePairingChoice.customCode
            );
          } catch (err) {
            this.lastError = err instanceof Error ? err.message : String(err);
            this.logger?.error('Gagal meminta pairing code', { message: this.lastError });
          }
        }
        return;
      }
      this.status = 'qr';
      this.qrString = qr;
      this.qrUpdatedAt = Date.now();
      this.pairingCode = null;
      this.lastError = null;
      try {
        this.qrDataUrl = await QRCode.toDataURL(qr, {
          margin: 2,
          width: 320,
          color: {
            dark: '#000000',
            light: '#FFFFFF',
          },
        });
      } catch (err) {
        this.logger?.warn('Gagal membuat gambar QR', {
          message: err instanceof Error ? err.message : String(err),
        });
      }
    });

    this.client.on('auth_pairing_required', async ({ forceManual }) => {
      if (this.stoppedManually) return;
      const targetPhone =
        this.activePairingChoice.mode === 'pairing'
          ? this.activePairingChoice.phone
          : this.config.pairingPhone || undefined;

      if (targetPhone && (!this.initialPairingCodeRequested || forceManual) && !this.pairingCodeRequestInFlight) {
        this.initialPairingCodeRequested = true;
        const chosenCustomCode =
          this.activePairingChoice.mode === 'pairing'
            ? this.activePairingChoice.customCode
            : this.config.pairingCode;
        try {
          await this.requestPairingCodeInternal(targetPhone, chosenCustomCode);
        } catch (err) {
          this.lastError = err instanceof Error ? err.message : String(err);
          this.logger?.error('Gagal meminta pairing code', {
            message: this.lastError,
          });
        }
      }
    });

    this.client.on('auth_pairing_code', ({ code }) => {
      if (this.stoppedManually) return;
      this.status = 'pairing_code';
      this.pairingCode = formatPairingCodeDisplay(code);
      this.qrString = null;
      this.qrDataUrl = null;
    });

    this.client.on('auth_paired', ({ credentials }) => {
      this.qrString = null;
      this.qrDataUrl = null;
      this.pairingCode = null;
      this.lastError = null;
      this.lastActiveAtMs = Date.now();
      this.logger?.info(`${this.config.botName} [${this.sessionName}] berhasil terhubung`, {
        meJid: credentials.meJid,
        meDisplayName: credentials.meDisplayName,
      });
    });

    this.client.on('connection', ({ status, reason, isLogout }) => {
      if (status === 'open') {
        this.status = 'open';
        this.qrString = null;
        this.qrDataUrl = null;
        this.pairingCode = null;
        this.lastError = null;
        this.connectedAt = Date.now();
        this.lastActiveAtMs = Date.now();
        this.reconnectAttempts = 0;
        const me = this.client?.getCredentials()?.meJid;
        if (me) void this.getAvatarUrl(toUserJid(me));
        return;
      }

      if (status === 'close') {
        this.connectedAt = null;
        if (this.stoppedManually || this.shuttingDown) {
          this.status = 'stopped';
          return;
        }
        this.status = 'close';
        this.disconnectCount += 1;
        this.lastDisconnectAt = Date.now();
        this.lastDisconnectReason = reason ? String(reason) : 'Koneksi terputus';
        this.lastError = `Terputus: ${this.lastDisconnectReason}`;

        if (isLogout) {
          this.logger?.warn(`${this.config.botName} [${this.sessionName}] logout dari perangkat utama.`);
          this.initialPairingCodeRequested = false;
          if (!this.shuttingDown && !this.stoppedManually) {
            this.createAndWireClient();
            this.scheduleReconnect(1500);
          }
          return;
        }
        if (!this.shuttingDown && !this.stoppedManually) {
          const delayMs = Math.min(30_000, 1500 * 2 ** Math.min(this.reconnectAttempts, 4));
          this.reconnectAttempts += 1;
          this.scheduleReconnect(delayMs);
        }
      }
    });

    this.client.on('history_sync_chunk', () => {
      void this.refreshChatCount().then(() => {
        this.emitChatUpdate('*', 'message');
      });
    });

    this.client.on('receipt', (event) => {
      if (event.fromSelfDevice) return;
      if (event.status !== 'delivered' && event.status !== 'read' && event.status !== 'played') {
        return;
      }
      for (const id of event.messageIds) {
        this.recordDeliveryReceipt(id, event.status);
      }
      if (event.chatJid) {
        this.emitChatUpdate(event.chatJid, 'receipt');
      }
    });

    this.client.on('message', async (event) => {
      this.lastActiveAtMs = Date.now();
      await this.recordIncomingThread(event);
      if (event.key.remoteJid && !isProtocolOnlyMessage(event.message)) {
        this.emitChatUpdate(event.key.remoteJid, 'message');
        if (!event.key.fromMe) {
          await this.handleActivationButtonClick(event);
        }
      }
      if (!this.messageHandler) return;
      try {
        await this.messageHandler(event, this);
      } catch (err) {
        this.logger?.error('Error saat memproses pesan masuk', {
          message: err instanceof Error ? err.message : String(err),
        });
      }
    });
  }

  private async refreshChatCount(): Promise<void> {
    if (!this.store) return;
    try {
      const threads = await this.store.session(this.sessionId).threads.list(5000);
      this.cachedChatCount = threads.filter((t) => !isStatusBroadcastJid(t.jid)).length;
    } catch {
      // ignore transient store read error
    }
  }

  private async recordIncomingThread(event: WaIncomingMessageEvent): Promise<void> {
    const remoteJid = event.key.remoteJid;
    if (!this.store || !remoteJid || isStatusBroadcastJid(remoteJid)) return;
    if (isProtocolOnlyMessage(event.message)) return;

    try {
      const session = this.store.session(this.sessionId);
      const isGroup = isGroupJid(remoteJid);
      const existing = await session.threads.getByJid(remoteJid);
      const unreadCount = event.key.fromMe
        ? (existing?.unreadCount ?? 0)
        : (existing?.unreadCount ?? 0) + 1;

      await session.threads.upsert({
        jid: remoteJid,
        name: !isGroup && !event.key.fromMe ? (event.pushName ?? existing?.name) : existing?.name,
        unreadCount,
      });
      await this.refreshChatCount();
    } catch {
      // ignore thread tracking error
    }
  }

  private async recordOutgoingMailbox(
    toJid: string,
    messageId: string,
    protoMsg: Proto.IMessage
  ): Promise<void> {
    if (!this.store || isStatusBroadcastJid(toJid)) return;
    try {
      const session = this.store.session(this.sessionId);
      const creds = this.client?.getCredentials();
      const nowMs = Date.now();
      const messageBytes = proto.Message.encode(protoMsg).finish();

      await Promise.all([
        session.threads.upsert({
          jid: toJid,
          unreadCount: 0,
        }),
        session.messages.upsert({
          id: messageId,
          threadJid: toJid,
          senderJid: creds?.meJid,
          fromMe: true,
          timestampMs: nowMs,
          messageBytes,
        }),
      ]);
      this.lastActiveAtMs = nowMs;
      await this.refreshChatCount();
      this.emitChatUpdate(toJid, 'outgoing');
    } catch {
      // ignore outgoing mailbox persistence error
    }
  }

  private scheduleReconnect(delayMs: number): void {
    if (this.reconnectTimer || this.shuttingDown || this.stoppedManually) return;
    this.logger?.info(`Menjadwalkan koneksi ulang dalam ${Math.round(delayMs / 1000)} dtk...`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connectLoop();
    }, delayMs);
  }

  private async connectLoop(): Promise<void> {
    if (this.shuttingDown || this.stoppedManually || !this.client) return;
    try {
      this.status = 'connecting';
      await this.client.connect();
    } catch (err) {
      if (this.stoppedManually) return;
      const msg = err instanceof Error ? err.message : String(err);
      this.lastError = msg;
      this.status = 'close';
      this.logger?.error('Koneksi WhatsApp gagal', { message: msg });
      if (!this.shuttingDown && !this.stoppedManually) {
        const delayMs = Math.min(30_000, 2000 * 2 ** Math.min(this.reconnectAttempts, 4));
        this.reconnectAttempts += 1;
        this.scheduleReconnect(delayMs);
      }
    }
  }

  async reconnectNow(): Promise<void> {
    if (this.shuttingDown) return;
    this.stoppedManually = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.reconnectAttempts = 0;
    if (!this.client) {
      await this.start();
      return;
    }
    if (this.client.getState().connected) {
      return;
    }
    void this.connectLoop();
  }

  ensureConnected(): WaClient {
    if (!this.client) {
      throw new Error(`${this.config.botName} (${this.sessionName}) belum dijalankan.`);
    }
    const state = this.client.getState();
    if (!state.connected) {
      throw new Error(`${this.config.botName} (${this.sessionName}) belum terhubung ke WhatsApp (status: ${this.status}).`);
    }
    if (!state.registered) {
      throw new Error(`${this.config.botName} (${this.sessionName}) belum ditautkan ke WhatsApp. Silakan scan QR atau masukkan Pairing Code terlebih dahulu.`);
    }
    return this.client;
  }

  async startQrSession(phoneInput?: string): Promise<{ readonly phone: string | null; readonly qrDataUrl: string | null }> {
    const state = this.client?.getState();
    if (state?.connected && state?.registered) {
      throw new Error('Sesi WhatsApp sudah tertaut.');
    }

    const digits = phoneInput?.trim()
      ? normalizePhoneDigits(phoneInput, this.config.defaultCountryCode)
      : null;

    this.stoppedManually = false;
    this.activePairingChoice = { mode: 'qr', phone: digits ?? undefined };
    this.pairingCode = null;
    this.initialPairingCodeRequested = false;

    if (!this.qrDataUrl || !this.client) {
      try {
        await this.client?.disconnect();
      } catch {
        // ignore disconnect errors when restarting QR flow
      }
      await this.initStorage();
      this.createAndWireClient();
      void this.connectLoop();
    } else {
      this.status = 'qr';
    }

    return {
      phone: digits,
      qrDataUrl: this.qrDataUrl,
    };
  }

  private async waitForPairingTransportReady(timeoutMs = 15_000): Promise<void> {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      if (this.stoppedManually || this.shuttingDown) {
        throw new Error('Koneksi dihentikan sebelum pairing code siap.');
      }
      const state = this.client?.getState();
      if (state?.registered) {
        throw new Error('Sesi WhatsApp sudah tertaut.');
      }
      if (this.pairingCode) {
        return;
      }
      if (state?.connected && (state.hasQr || this.client?.getCredentials() !== null)) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error(this.lastError || 'Timeout menunggu koneksi ke server WhatsApp siap untuk pairing code.');
  }

  private async requestPairingCodeInternal(digits: string, resolvedCustomCode?: string): Promise<string> {
    if (!this.client) {
      throw new Error('Client WhatsApp belum diinisialisasi.');
    }
    if (this.pairingCodeRequestInFlight) {
      return this.pairingCodeRequestInFlight;
    }
    const promise = (async () => {
      const code = await this.client!.auth.requestPairingCode(digits, true, resolvedCustomCode);
      const formatted = formatPairingCodeDisplay(code);
      this.pairingCode = formatted;
      this.qrString = null;
      this.qrDataUrl = null;
      this.lastError = null;
      this.status = 'pairing_code';
      return formatted;
    })();
    this.pairingCodeRequestInFlight = promise;
    try {
      return await promise;
    } finally {
      this.pairingCodeRequestInFlight = null;
    }
  }

  async requestPairingCode(phoneInput: string, customCode?: string): Promise<string> {
    const digits = normalizePhoneDigits(phoneInput, this.config.defaultCountryCode);

    let resolvedCustomCode: string | undefined;
    const trimmedCustom = customCode?.trim();
    if (trimmedCustom && trimmedCustom.toLowerCase() !== 'auto') {
      const validation = validateCustomPairingCode(trimmedCustom);
      if (!validation.valid || !validation.normalized) {
        throw new Error(validation.error ?? 'Custom pairing code tidak valid.');
      }
      resolvedCustomCode = validation.normalized;
    }

    const state = this.client?.getState();
    if (state?.connected && state?.registered) {
      throw new Error('Sesi WhatsApp sudah tertaut.');
    }

    this.stoppedManually = false;
    this.lastError = null;
    this.pairingCode = null;
    this.initialPairingCodeRequested = false;
    this.activePairingChoice = { mode: 'pairing', phone: digits, customCode: resolvedCustomCode };

    if (!this.client) {
      await this.initStorage();
      this.createAndWireClient();
      void this.connectLoop();
    } else if (!state?.connected) {
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      void this.connectLoop();
    }

    await this.waitForPairingTransportReady(15_000);
    if (this.pairingCode) {
      return this.pairingCode;
    }
    this.initialPairingCodeRequested = true;
    return this.requestPairingCodeInternal(digits, resolvedCustomCode);
  }

  async sendText(to: string, text: string, options?: WaSendMessageOptions): Promise<WaMessagePublishResult> {
    const client = this.ensureConnected();
    const jid = normalizePhoneToJid(to, this.config.defaultCountryCode);
    const publish = await client.message.send(jid, text, options);
    await this.recordOutgoingMailbox(jid, publish.id, { conversation: text });
    return publish;
  }

  private installInteractiveWirePatch(): void {
    const rawClient = this.client as unknown as {
      deps?: {
        messageClient?: {
          publishNode?: (node: { tag: string; attrs: Record<string, string>; content?: unknown }, opts?: unknown) => Promise<WaMessagePublishResult>;
        };
      };
    };
    const msgClient = rawClient?.deps?.messageClient;
    if (!msgClient || typeof msgClient.publishNode !== 'function') {
      return;
    }
    const origPublish = msgClient.publishNode.bind(msgClient);
    msgClient.publishNode = async (node, opts) => {
      const override = node?.attrs?.id ? this.pendingWireOverrides.get(node.attrs.id) : undefined;
      if (!override || !Array.isArray(node.content)) {
        return origPublish(node, opts);
      }
      const nextContent: unknown[] = [];
      for (const child of node.content as Array<{ tag?: string; attrs?: Record<string, string>; content?: unknown }>) {
        if (override.stripViewOnceMeta && child?.tag === 'meta' && child.attrs?.view_once === 'true') {
          continue;
        }
        if (child?.tag === 'biz' && Array.isArray(child.content)) {
          const rewrittenBizContent = (child.content as Array<{ tag?: string; attrs?: Record<string, string>; content?: unknown }>).map((bChild) => {
            if (bChild?.tag === 'interactive' && Array.isArray(bChild.content)) {
              return {
                ...bChild,
                content: (bChild.content as Array<{ tag?: string; attrs?: Record<string, string>; content?: unknown }>).map((nfChild) =>
                  nfChild?.tag === 'native_flow'
                    ? { ...nfChild, attrs: { name: override.nativeFlowName } }
                    : nfChild
                ),
              };
            }
            return bChild;
          });
          nextContent.push({ ...child, content: rewrittenBizContent });
          continue;
        }
        nextContent.push(child);
      }
      return origPublish({ ...node, content: nextContent }, opts);
    };
  }

  private recordDeliveryReceipt(messageId: string, status: WaReceiptStatus): void {
    this.deliveryReceipts.set(messageId, status);
    if (this.deliveryReceipts.size > 300) {
      const oldestKey = this.deliveryReceipts.keys().next().value;
      if (oldestKey) this.deliveryReceipts.delete(oldestKey);
    }
    const waiter = this.deliveryWaiters.get(messageId);
    if (waiter) {
      this.deliveryWaiters.delete(messageId);
      waiter(status);
    }
  }

  private waitForDeliveryReceipt(messageId: string, timeoutMs: number): Promise<WaReceiptStatus | null> {
    const existing = this.deliveryReceipts.get(messageId);
    if (existing) {
      return Promise.resolve(existing);
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.deliveryWaiters.delete(messageId);
        resolve(null);
      }, timeoutMs);
      this.deliveryWaiters.set(messageId, (status) => {
        clearTimeout(timer);
        resolve(status);
      });
    });
  }

  private async handleActivationButtonClick(event: WaIncomingMessageEvent): Promise<void> {
    const msg = event.message;
    const senderJid = event.key.remoteJid;
    if (!msg || !senderJid) return;
    let actionId =
      msg.buttonsResponseMessage?.selectedButtonId ??
      msg.templateButtonReplyMessage?.selectedId ??
      '';
    const nfParams = msg.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson;
    if (!actionId && nfParams) {
      try {
        const parsed = JSON.parse(nfParams) as Record<string, unknown>;
        if (typeof parsed.id === 'string') actionId = parsed.id;
      } catch {
        // ignore invalid json
      }
    }
    if (!actionId.startsWith('activate:')) return;
    const token = actionId.slice('activate:'.length).trim();
    if (!token) return;
    const verified = this.activationStore.verify(token);
    const replyText = verified.valid
      ? 'Akun PRG SPIN Anda berhasil diaktivasi.'
      : 'Token aktivasi tidak valid atau sudah kadaluarsa.';
    try {
      await this.sendText(senderJid, replyText, { quote: event });
    } catch {
      // ignore reply error
    }
  }

  private async tryInteractiveAttempts(
    client: WaClient,
    jid: string,
    attempts: ReadonlyArray<{
      readonly mode: Exclude<OtpDeliveryMode, 'text_fallback' | 'activation_link'>;
      readonly payload: Proto.IMessage;
      readonly useBotNode: boolean;
      readonly wireOverride?: { readonly nativeFlowName: string; readonly stripViewOnceMeta: boolean };
    }>,
    options?: { readonly quote?: WaIncomingMessageEvent; readonly stopOnAckAccepted?: boolean }
  ): Promise<{
    readonly deliveredAttempt: {
      readonly mode: Exclude<OtpDeliveryMode, 'text_fallback' | 'activation_link'>;
      readonly publish: WaMessagePublishResult;
      readonly payload: Proto.IMessage;
      readonly receiptStatus: WaReceiptStatus | null;
    } | null;
    readonly lastPublish: WaMessagePublishResult | null;
    readonly diagnostics: OtpAttemptDiagnostic[];
  }> {
    const diagnostics: OtpAttemptDiagnostic[] = [];
    let lastPublish: WaMessagePublishResult | null = null;
    const quote = options?.quote;

    for (const attempt of attempts) {
      const stanzaId = attempt.wireOverride
        ? `3EB0${randomBytes(9).toString('hex').toUpperCase()}`
        : undefined;
      if (stanzaId && attempt.wireOverride) {
        this.pendingWireOverrides.set(stanzaId, attempt.wireOverride);
      }

      const sendOptions: WaSendMessageOptions | undefined =
        quote || attempt.useBotNode || stanzaId
          ? {
              ...(quote ? { quote } : {}),
              ...(stanzaId ? { id: stanzaId } : {}),
              ...(attempt.useBotNode ? { customNodes: [{ tag: 'bot', attrs: { biz_bot: '1' } }] } : {}),
            }
          : undefined;

      let publish: WaMessagePublishResult;
      try {
        publish = await client.message.send(jid, attempt.payload, sendOptions);
        lastPublish = publish;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const errMatch = msg.match(/error=(\d+)/);
        diagnostics.push({
          mode: attempt.mode,
          messageId: stanzaId ?? 'nack',
          ackError: errMatch ? Number(errMatch[1]) : null,
          errorMessage: msg,
          receiptStatus: null,
        });
        continue;
      } finally {
        if (stanzaId) {
          this.pendingWireOverrides.delete(stanzaId);
        }
      }

      const ackError = typeof publish.ack?.error === 'number' && publish.ack.error !== 0 ? publish.ack.error : null;
      const ackAttrs = publish.ackNode?.attrs ? { ...publish.ackNode.attrs } : undefined;
      if (ackError !== null) {
        diagnostics.push({
          mode: attempt.mode,
          messageId: publish.id,
          ackError,
          ackAttrs,
          receiptStatus: null,
        });
        continue;
      }

      const receiptStatus = await this.waitForDeliveryReceipt(publish.id, 2600);
      diagnostics.push({
        mode: attempt.mode,
        messageId: publish.id,
        ackError: null,
        ackAttrs,
        receiptStatus,
      });

      if (receiptStatus || options?.stopOnAckAccepted) {
        await this.recordOutgoingMailbox(jid, publish.id, attempt.payload);
        return {
          deliveredAttempt: {
            mode: attempt.mode,
            publish,
            payload: attempt.payload,
            receiptStatus,
          },
          lastPublish,
          diagnostics,
        };
      }
    }

    return { deliveredAttempt: null, lastPublish, diagnostics };
  }

  async sendOtp(input: SendOtpInput): Promise<SendOtpResult> {
    const jid = normalizePhoneToJid(input.to, this.config.defaultCountryCode);
    const code = input.code?.trim() || generateOtpCode(this.config.otpLength);
    const phoneDisplay = formatJidDisplay(jid);
    const ttlMinutes = input.ttlMinutes ?? this.config.otpTtlMinutes;
    const otpOpts = {
      code,
      botName: this.config.botName,
      header: input.header,
      body: input.body,
      footer: input.footer,
      buttonText: input.buttonText,
      rewardText: input.rewardText,
      verifyUrl: input.verifyUrl,
      urlButtonText: input.urlButtonText,
      ttlMinutes,
    };

    if (isWabaConfigured(this.config.waba) && !isGroupJid(jid)) {
      const mode = input.mode ?? 'otp';
      const token = mode === 'activation' ? (input.token?.trim() || generateActivationToken()) : undefined;
      let finalUrl: string | undefined;
      if (mode === 'activation' && token) {
        const resolved = resolveActivationTargetUrl(
          input.activationUrl,
          token,
          code,
          phoneDisplay,
          this.config.appUrl || this.config.defaultPrgSpinUrl || 'https://prgspin.web.id'
        );
        finalUrl = resolved.finalUrl;
        this.activationStore.set({
          token,
          jid,
          phone: phoneDisplay,
          code,
          redirectUrl: resolved.redirectBase,
          ttlMs: ttlMinutes * 60_000,
        });
      } else {
        finalUrl = resolveOtpAutoFillUrl(input.verifyUrl, code, phoneDisplay) ?? undefined;
      }

      const urlSuffix = mode === 'activation' ? token : code;
      const wabaRes = await sendWabaTemplateMessage(this.config.waba, {
        toDigits: phoneDisplay,
        mode,
        code,
        token,
        urlSuffix,
      });
      this.lastOtpDiagnostics = {
        at: Date.now(),
        to: jid,
        deliveryMode: 'waba_cloud_api',
        delivered: true,
        attempts: [
          {
            mode: 'waba_cloud_api',
            messageId: wabaRes.messageId,
            ackError: null,
            receiptStatus: 'delivered',
          },
        ],
      };
      return {
        to: jid,
        code,
        mode,
        token,
        activationUrl: finalUrl,
        messageId: wabaRes.messageId,
        publish: { id: wabaRes.messageId } as WaMessagePublishResult,
        delivered: true,
        deliveryMode: 'waba_cloud_api',
        receiptStatus: 'delivered',
      };
    }

    const client = this.ensureConnected();

    if (input.mode === 'activation') {
      const token = input.token?.trim() || generateActivationToken();
      const { finalUrl, redirectBase } = resolveActivationTargetUrl(
        input.activationUrl,
        token,
        code,
        phoneDisplay,
        this.config.appUrl || this.config.defaultPrgSpinUrl || 'https://prgspin.web.id'
      );
      this.activationStore.set({
        token,
        jid,
        phone: phoneDisplay,
        code,
        redirectUrl: redirectBase,
        ttlMs: ttlMinutes * 60_000,
      });

      const activationOpts = {
        ...otpOpts,
        mode: 'activation' as const,
        token,
        activationUrl: finalUrl,
      };
      const activationAttempts = [
        { mode: 'aero_url' as const, payload: buildActivationAeroUrlMessage(activationOpts), useBotNode: false },
        {
          mode: 'aero_url_wire' as const,
          payload: buildActivationAeroUrlMessage(activationOpts),
          useBotNode: false,
          wireOverride: { nativeFlowName: 'cta_url', stripViewOnceMeta: true },
        },
        {
          mode: 'template_activation_url' as const,
          payload: buildActivationTemplateUrlMessage(activationOpts),
          useBotNode: false,
        },
        {
          mode: 'quick_reply_activation' as const,
          payload: buildActivationQuickReplyMessage(activationOpts),
          useBotNode: false,
          wireOverride: { nativeFlowName: 'quick_reply', stripViewOnceMeta: true },
        },
      ];

      if (isGroupJid(jid)) {
        const publish = await client.message.send(
          jid,
          activationAttempts[0].payload,
          input.quote ? { quote: input.quote } : undefined
        );
        await this.recordOutgoingMailbox(jid, publish.id, activationAttempts[0].payload);
        return {
          to: jid,
          code,
          mode: 'activation',
          token,
          activationUrl: finalUrl,
          messageId: publish.id,
          publish,
          delivered: true,
          deliveryMode: 'aero_url',
          receiptStatus: null,
        };
      }

      const { deliveredAttempt, lastPublish, diagnostics } = await this.tryInteractiveAttempts(
        client,
        jid,
        activationAttempts,
        { quote: input.quote, stopOnAckAccepted: true }
      );

      if (deliveredAttempt) {
        this.lastOtpDiagnostics = {
          at: Date.now(),
          to: jid,
          deliveryMode: deliveredAttempt.mode,
          delivered: true,
          attempts: diagnostics,
        };
        return {
          to: jid,
          code,
          mode: 'activation',
          token,
          activationUrl: finalUrl,
          messageId: deliveredAttempt.publish.id,
          publish: deliveredAttempt.publish,
          delivered: true,
          deliveryMode: deliveredAttempt.mode,
          receiptStatus: deliveredAttempt.receiptStatus,
          attempts: diagnostics,
        };
      }

      if (input.allowLinkFallback === true) {
        const activationText = buildActivationTextMessage(activationOpts);
        const publish = await client.message.send(
          jid,
          activationText,
          input.quote ? { quote: input.quote } : undefined
        );
        const receiptStatus = await this.waitForDeliveryReceipt(publish.id, 2500);
        await this.recordOutgoingMailbox(jid, publish.id, { conversation: activationText });
        diagnostics.push({
          mode: 'activation_link',
          messageId: publish.id,
          ackError: typeof publish.ack?.error === 'number' && publish.ack.error !== 0 ? publish.ack.error : null,
          ackAttrs: publish.ackNode?.attrs ? { ...publish.ackNode.attrs } : undefined,
          receiptStatus,
        });
        this.lastOtpDiagnostics = {
          at: Date.now(),
          to: jid,
          deliveryMode: 'activation_link',
          delivered: Boolean(receiptStatus),
          attempts: diagnostics,
        };
        return {
          to: jid,
          code,
          mode: 'activation',
          token,
          activationUrl: finalUrl,
          messageId: publish.id,
          publish,
          delivered: Boolean(receiptStatus),
          deliveryMode: 'activation_link',
          receiptStatus,
          attempts: diagnostics,
        };
      }

      const lastDiag = diagnostics[diagnostics.length - 1];
      this.lastOtpDiagnostics = {
        at: Date.now(),
        to: jid,
        deliveryMode: lastDiag?.mode ?? 'aero_url',
        delivered: false,
        attempts: diagnostics,
      };
      return {
        to: jid,
        code,
        mode: 'activation',
        token,
        activationUrl: finalUrl,
        messageId: lastDiag?.messageId ?? 'blocked',
        publish: lastPublish ?? ({ id: lastDiag?.messageId ?? 'blocked' } as WaMessagePublishResult),
        delivered: false,
        deliveryMode: lastDiag?.mode ?? 'aero_url',
        receiptStatus: null,
        attempts: diagnostics,
      };
    }

    const otpAttempts = [
      {
        mode: 'aero_copy' as const,
        payload: buildOtpAeroStyleMessage(otpOpts),
        useBotNode: false,
        wireOverride: { nativeFlowName: 'cta_copy', stripViewOnceMeta: true },
      },
      {
        mode: 'interactive_view_once_v2_bot' as const,
        payload: buildOtpViewOnceV2Message(otpOpts),
        useBotNode: true,
      },
      {
        mode: 'baileys7_cta_copy_direct' as const,
        payload: buildOtpInteractiveMessage(otpOpts),
        useBotNode: false,
      },
    ];

    if (isGroupJid(jid)) {
      const publish = await client.message.send(
        jid,
        otpAttempts[0].payload,
        input.quote ? { quote: input.quote } : undefined
      );
      await this.recordOutgoingMailbox(jid, publish.id, otpAttempts[0].payload);
      return {
        to: jid,
        code,
        mode: 'otp',
        messageId: publish.id,
        publish,
        delivered: true,
        deliveryMode: 'aero_copy',
        receiptStatus: null,
      };
    }

    const { deliveredAttempt, diagnostics } = await this.tryInteractiveAttempts(
      client,
      jid,
      otpAttempts,
      { quote: input.quote, stopOnAckAccepted: true }
    );

    if (deliveredAttempt) {
      this.lastOtpDiagnostics = {
        at: Date.now(),
        to: jid,
        deliveryMode: deliveredAttempt.mode,
        delivered: true,
        attempts: diagnostics,
      };
      return {
        to: jid,
        code,
        mode: 'otp',
        messageId: deliveredAttempt.publish.id,
        publish: deliveredAttempt.publish,
        delivered: true,
        deliveryMode: deliveredAttempt.mode,
        receiptStatus: deliveredAttempt.receiptStatus,
        attempts: diagnostics,
      };
    }

    const fallbackText = buildOtpTextFallback(otpOpts);
    const fallbackPublish = await client.message.send(
      jid,
      fallbackText,
      input.quote ? { quote: input.quote } : undefined
    );
    const fallbackReceipt = await this.waitForDeliveryReceipt(fallbackPublish.id, 2500);
    diagnostics.push({
      mode: 'text_fallback',
      messageId: fallbackPublish.id,
      ackError: typeof fallbackPublish.ack?.error === 'number' && fallbackPublish.ack.error !== 0 ? fallbackPublish.ack.error : null,
      ackAttrs: fallbackPublish.ackNode?.attrs ? { ...fallbackPublish.ackNode.attrs } : undefined,
      receiptStatus: fallbackReceipt,
    });
    this.lastOtpDiagnostics = {
      at: Date.now(),
      to: jid,
      deliveryMode: 'text_fallback',
      delivered: Boolean(fallbackReceipt),
      attempts: diagnostics,
    };
    await this.recordOutgoingMailbox(jid, fallbackPublish.id, { conversation: fallbackText });

    return {
      to: jid,
      code,
      mode: 'otp',
      messageId: fallbackPublish.id,
      publish: fallbackPublish,
      delivered: Boolean(fallbackReceipt),
      deliveryMode: 'text_fallback',
      receiptStatus: fallbackReceipt,
      attempts: diagnostics,
    };
  }

  async sendProgressNotification(input: SendProgressInput): Promise<SendProgressResult> {
    const jid = normalizePhoneToJid(input.to, this.config.defaultCountryCode);
    const rawHours =
      typeof input.hours === 'number' && Number.isFinite(input.hours) && input.hours > 0
        ? input.hours
        : 10;
    const hours = Math.min(10, Math.round(rawHours * 10) / 10);
    const targetUrl = resolvePublicPrgSpinUrl(
      input.targetUrl,
      this.config.publicPrgSpinUrl || this.config.appUrl || 'https://prgspin.web.id'
    );

    const dedupe = input.dedupeKey?.trim();
    const scopedDedupe = dedupe
      ? `${this.sessionId}:${dedupe}`
      : `${this.sessionId}:auto_progress:${jid}:${hours}`;
    const hasExplicitDedupe = Boolean(dedupe);
    if (
      (hasExplicitDedupe && this.progressDedupe.has(scopedDedupe)) ||
      this.inFlightDedupeKeys.has(scopedDedupe)
    ) {
      return {
        to: jid,
        hours,
        targetUrl,
        messageId: 'duplicate_skipped',
        publish: { id: 'duplicate_skipped' } as WaMessagePublishResult,
        delivered: true,
        deliveryMode: 'aero_url',
        receiptStatus: 'delivered',
        skipped: true,
        skippedDuplicate: true,
        reason: 'duplicate_dedupe_key',
      };
    }

    this.inFlightDedupeKeys.add(scopedDedupe);

    try {
      const client = this.ensureConnected();
      const progressOpts = {
        botName: this.config.botName,
        header: input.header,
        body: input.body,
        footer: input.footer,
        buttonText: input.buttonText,
        memberName: input.memberName,
        hours,
        rewardText: input.rewardText,
        targetUrl,
      };

      const progressAttempts = [
        { mode: 'aero_url' as const, payload: buildProgressAeroUrlMessage(progressOpts), useBotNode: false },
        {
          mode: 'aero_url_wire' as const,
          payload: buildProgressAeroUrlMessage(progressOpts),
          useBotNode: false,
          wireOverride: { nativeFlowName: 'cta_url', stripViewOnceMeta: true },
        },
        {
          mode: 'template_activation_url' as const,
          payload: buildProgressTemplateUrlMessage(progressOpts),
          useBotNode: false,
        },
      ];

      if (isGroupJid(jid)) {
        const publish = await client.message.send(jid, progressAttempts[0].payload);
        const groupAckError =
          typeof publish.ack?.error === 'number' && publish.ack.error !== 0 ? publish.ack.error : null;
        await this.recordOutgoingMailbox(jid, publish.id, progressAttempts[0].payload);
        if (groupAckError === null && hasExplicitDedupe) {
          this.progressDedupe.markSent(scopedDedupe);
        }
        return {
          to: jid,
          hours,
          targetUrl,
          messageId: publish.id,
          publish,
          delivered: groupAckError === null,
          deliveryMode: 'aero_url',
          receiptStatus: null,
        };
      }

      const { deliveredAttempt, lastPublish, diagnostics } = await this.tryInteractiveAttempts(
        client,
        jid,
        progressAttempts,
        { stopOnAckAccepted: true }
      );
      if (deliveredAttempt) {
        if (hasExplicitDedupe) this.progressDedupe.markSent(scopedDedupe);
        this.lastOtpDiagnostics = {
          at: Date.now(),
          to: jid,
          deliveryMode: deliveredAttempt.mode,
          delivered: true,
          attempts: diagnostics,
        };
        return {
          to: jid,
          hours,
          targetUrl,
          messageId: deliveredAttempt.publish.id,
          publish: deliveredAttempt.publish,
          delivered: true,
          deliveryMode: deliveredAttempt.mode,
          receiptStatus: deliveredAttempt.receiptStatus,
          attempts: diagnostics,
        };
      }

      if (input.allowLinkFallback !== false) {
        const fallbackText = buildProgressTextFallback(progressOpts);
        const fallbackPublish = await client.message.send(jid, fallbackText);
        const fallbackReceipt = await this.waitForDeliveryReceipt(fallbackPublish.id, 2600);
        const fallbackAckError =
          typeof fallbackPublish.ack?.error === 'number' && fallbackPublish.ack.error !== 0
            ? fallbackPublish.ack.error
            : null;
        await this.recordOutgoingMailbox(jid, fallbackPublish.id, { conversation: fallbackText });
        diagnostics.push({
          mode: 'text_fallback',
          messageId: fallbackPublish.id,
          ackError: fallbackAckError,
          ackAttrs: fallbackPublish.ackNode?.attrs ? { ...fallbackPublish.ackNode.attrs } : undefined,
          receiptStatus: fallbackReceipt,
        });
        if (fallbackAckError === null && hasExplicitDedupe) {
          this.progressDedupe.markSent(scopedDedupe);
        }
        this.lastOtpDiagnostics = {
          at: Date.now(),
          to: jid,
          deliveryMode: 'text_fallback',
          delivered: fallbackAckError === null && Boolean(fallbackReceipt),
          attempts: diagnostics,
        };
        if (fallbackAckError !== null) {
          throw new Error(`WhatsApp belum terhubung atau menolak pengiriman pesan (ack error=${fallbackAckError}).`);
        }
        return {
          to: jid,
          hours,
          targetUrl,
          messageId: fallbackPublish.id,
          publish: fallbackPublish,
          delivered: Boolean(fallbackReceipt),
          deliveryMode: 'text_fallback',
          receiptStatus: fallbackReceipt,
          attempts: diagnostics,
        };
      }

      const lastDiag = diagnostics[diagnostics.length - 1];
      this.lastOtpDiagnostics = {
        at: Date.now(),
        to: jid,
        deliveryMode: lastDiag?.mode ?? 'aero_url',
        delivered: false,
        attempts: diagnostics,
      };
      return {
        to: jid,
        hours,
        targetUrl,
        messageId: lastDiag?.messageId ?? 'blocked',
        publish: lastPublish ?? ({ id: lastDiag?.messageId ?? 'blocked' } as WaMessagePublishResult),
        delivered: false,
        deliveryMode: lastDiag?.mode ?? 'aero_url',
        receiptStatus: null,
        attempts: diagnostics,
      };
    } finally {
      this.inFlightDedupeKeys.delete(scopedDedupe);
    }
  }

  async requestAndSendOtp(input: Omit<SendOtpInput, 'code'> & { readonly code?: string }): Promise<SendOtpResult & { readonly expiresAt: number }> {
    const result = await this.sendOtp(input);
    const ttlMinutes = input.ttlMinutes ?? this.config.otpTtlMinutes;
    const expiresAt = this.otpStore.set(result.to, result.code, ttlMinutes * 60_000);
    return { ...result, expiresAt };
  }

  verifyOtp(to: string, code: string): OtpVerifyResult {
    const jid = normalizePhoneToJid(to, this.config.defaultCountryCode);
    return this.otpStore.verify(jid, code);
  }

  verifyActivationToken(token: string): ActivationVerifyResult {
    return this.activationStore.verify(token);
  }

  async getAvatarUrl(jid: string): Promise<string | null> {
    const cleanJid = jid.includes(':') ? toUserJid(jid) : jid;
    const cached = this.avatarCache.get(cleanJid);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.url;
    }
    const state = this.client?.getState();
    if (!this.client || !state?.connected || !state?.registered || isNewsletterJid(cleanJid)) {
      return cached?.url ?? null;
    }
    try {
      let pic = await this.client.profile.getProfilePicture(cleanJid, 'preview').catch(() => null);
      if (!pic?.url) {
        pic = await this.client.profile.getProfilePicture(cleanJid, 'image').catch(() => null);
      }
      const creds = this.client.getCredentials();
      const meUser = creds?.meJid ? toUserJid(creds.meJid) : null;
      if (!pic?.url && meUser && cleanJid === meUser && creds?.meLid) {
        const lidUser = toUserJid(creds.meLid);
        pic =
          (await this.client.profile.getProfilePicture(lidUser, 'preview').catch(() => null)) ??
          (await this.client.profile.getProfilePicture(lidUser, 'image').catch(() => null));
      }
      const url = pic?.url ?? null;
      this.avatarCache.set(cleanJid, {
        url,
        expiresAt: Date.now() + (url ? 10 * 60_000 : 45_000),
      });
      return url;
    } catch {
      this.avatarCache.set(cleanJid, { url: null, expiresAt: Date.now() + 30_000 });
      return null;
    }
  }

  async getBatchAvatars(jids: readonly string[]): Promise<Record<string, string | null>> {
    const unique = Array.from(new Set(jids)).slice(0, 20);
    const out: Record<string, string | null> = {};
    await Promise.all(
      unique.map(async (jid) => {
        out[jid] = await this.getAvatarUrl(jid);
      })
    );
    return out;
  }

  async getChatProfile(threadJid: string): Promise<ChatProfileInfo> {
    const jid = normalizePhoneToJid(threadJid, this.config.defaultCountryCode);
    const session = this.store?.session(this.sessionId);
    const [thread, contact] = session
      ? await Promise.all([session.threads.getByJid(jid), session.contacts.getByJid(jid)])
      : [null, null];

    const isGroup = isGroupJid(jid);
    const isChannel = isNewsletterJid(jid);
    const number = contact?.phoneNumber ? formatJidDisplay(contact.phoneNumber) : formatJidDisplay(jid);
    let name = thread?.name?.trim() || contact?.displayName?.trim() || contact?.pushName?.trim() || number;
    let about: string | null = null;
    let memberCount: number | null = null;

    const state = this.client?.getState();
    const isReady = Boolean(this.client && state?.connected && state?.registered);

    const avatarUrl = await this.getAvatarUrl(jid);

    if (isReady && this.client) {
      if (isGroup) {
        try {
          const meta = await this.client.group.queryGroupMetadata(jid);
          if (meta?.subject) name = meta.subject;
          about = meta?.desc ?? null;
          memberCount = meta?.participants?.length ?? null;
        } catch {
          // ignore group metadata error
        }
      } else if (!isChannel) {
        try {
          const st = await this.client.profile.getStatus(jid);
          about = st?.status ?? null;
        } catch {
          // ignore privacy-restricted status error
        }
      }
    }

    return {
      jid,
      name,
      number,
      isGroup,
      isChannel,
      avatarUrl,
      about,
      memberCount,
    };
  }

  async listChats(
    limit = 60,
    search?: string,
    filter: ChatListFilter = 'all',
    scope: ChatScope = 'chats'
  ): Promise<ChatThreadSummary[]> {
    if (!this.store) return [];
    const session = this.store.session(this.sessionId);
    const rawThreads = await session.threads.list(5000);
    const visibleThreads = rawThreads.filter((t) => {
      if (isStatusBroadcastJid(t.jid)) return false;
      const isChan = isNewsletterJid(t.jid);
      return scope === 'channels' ? isChan : !isChan;
    });

    if (scope === 'chats') {
      this.cachedChatCount = visibleThreads.length;
    }

    const enrichedRaw = await Promise.all(
      visibleThreads.map(async (thread): Promise<ChatThreadSummary | null> => {
        const [contact, latestMessages] = await Promise.all([
          session.contacts.getByJid(thread.jid),
          session.messages.listByThread(thread.jid, 10),
        ]);

        const latest = latestMessages.find((m) => !isProtocolOnlyMessageBytes(m.messageBytes));
        if (latestMessages.length > 0 && !latest) {
          return null;
        }
        const number = contact?.phoneNumber
          ? formatJidDisplay(contact.phoneNumber)
          : formatJidDisplay(thread.jid);

        const displayName =
          thread.name?.trim() ||
          contact?.displayName?.trim() ||
          contact?.pushName?.trim() ||
          number;

        const cachedAvatar = this.avatarCache.get(thread.jid);

        return {
          jid: thread.jid,
          name: displayName,
          number,
          isGroup: isGroupJid(thread.jid),
          isChannel: isNewsletterJid(thread.jid),
          avatarUrl: cachedAvatar && Date.now() < cachedAvatar.expiresAt ? cachedAvatar.url : null,
          unreadCount: thread.unreadCount ?? 0,
          archived: Boolean(thread.archived),
          pinned: Boolean(thread.pinned && thread.pinned > 0),
          lastMessageText: latest ? decodeStoredMessageBytes(latest.messageBytes) : '',
          lastMessageFromMe: Boolean(latest?.fromMe),
          lastMessageAt: latest?.timestampMs ?? null,
        };
      })
    );

    const mergedByCanonical = new Map<string, ChatThreadSummary>();
    for (const item of enrichedRaw) {
      if (!item) continue;
      const canonicalKey = !item.isGroup && !item.isChannel && /^\d+$/.test(item.number) ? item.number : item.jid;
      const prev = mergedByCanonical.get(canonicalKey);
      if (!prev) {
        mergedByCanonical.set(canonicalKey, item);
        continue;
      }
      const prevTs = prev.lastMessageAt ?? 0;
      const curTs = item.lastMessageAt ?? 0;
      const newer = curTs >= prevTs ? item : prev;
      const older = newer === item ? prev : item;
      const bestName =
        newer.name && newer.name !== newer.number
          ? newer.name
          : older.name && older.name !== older.number
            ? older.name
            : newer.name;
      mergedByCanonical.set(canonicalKey, {
        ...newer,
        name: bestName,
        avatarUrl: newer.avatarUrl ?? older.avatarUrl,
        unreadCount: prev.unreadCount + item.unreadCount,
        pinned: prev.pinned || item.pinned,
      });
    }

    const enriched = Array.from(mergedByCanonical.values());
    if (scope === 'chats') {
      this.cachedChatCount = enriched.length;
    }

    const byFilter = enriched.filter((item) => {
      if (filter === 'unread') return item.unreadCount > 0;
      if (filter === 'direct') return !item.isGroup && !item.isChannel;
      if (filter === 'group') return item.isGroup;
      return true;
    });

    const query = search?.trim().toLowerCase();
    const filtered = query
      ? byFilter.filter(
          (item) =>
            item.name.toLowerCase().includes(query) ||
            item.number.toLowerCase().includes(query) ||
            item.jid.toLowerCase().includes(query) ||
            item.lastMessageText.toLowerCase().includes(query)
        )
      : byFilter;

    filtered.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      const ta = a.lastMessageAt ?? 0;
      const tb = b.lastMessageAt ?? 0;
      if (ta !== tb) return tb - ta;
      return a.name.localeCompare(b.name);
    });

    return filtered.slice(0, Math.max(1, Math.min(200, limit)));
  }

  async getChatMessages(threadJid: string, limit = 50): Promise<ChatMessageItem[]> {
    if (!this.store) return [];
    const jid = normalizePhoneToJid(threadJid, this.config.defaultCountryCode);
    const session = this.store.session(this.sessionId);
    const safeLimit = Math.max(1, Math.min(100, limit));
    const contact = await session.contacts.getByJid(jid);
    const threadJids = Array.from(
      new Set(
        [jid, contact?.lid ?? undefined, contact?.phoneNumber ?? undefined].filter(
          (v): v is string => typeof v === 'string' && v.trim() !== ''
        )
      )
    );
    const allBatches = await Promise.all(
      threadJids.map((tj) => session.messages.listByThread(tj, safeLimit))
    );
    const dedupById = new Map<string, (typeof allBatches)[number][number]>();
    for (const batch of allBatches) {
      for (const rec of batch) {
        if (!dedupById.has(rec.id)) dedupById.set(rec.id, rec);
      }
    }
    const visibleRecords = Array.from(dedupById.values())
      .filter((rec) => !isProtocolOnlyMessageBytes(rec.messageBytes))
      .sort((a, b) => (a.timestampMs ?? 0) - (b.timestampMs ?? 0))
      .slice(-safeLimit);

    const items = await Promise.all(
      visibleRecords.map(async (rec): Promise<ChatMessageItem> => {
        const sender = rec.participantJid ?? rec.senderJid ?? null;
        let senderDisplay = rec.fromMe ? this.config.botName : formatJidDisplay(sender ?? jid);
        if (!rec.fromMe && sender) {
          const senderContact = await session.contacts.getByJid(sender);
          if (senderContact?.displayName || senderContact?.pushName) {
            senderDisplay = senderContact.displayName ?? senderContact.pushName ?? senderDisplay;
          }
        }
        return {
          id: rec.id,
          threadJid: rec.threadJid,
          senderJid: sender,
          senderDisplay,
          fromMe: rec.fromMe,
          text: decodeStoredMessageBytes(rec.messageBytes) || describeProtoMessage(undefined),
          card: decodeStoredMessageCard(rec.messageBytes),
          timestampMs: rec.timestampMs ?? null,
        };
      })
    );

    return items;
  }

  async logout(): Promise<void> {
    const creds = this.client?.getCredentials();
    if (!this.client || !creds?.meJid) {
      throw new Error('Belum ada sesi WhatsApp yang login.');
    }
    await this.client.logout();
  }

  getStatus(): BotStatusSnapshot {
    const state = this.client?.getState() ?? {
      connected: false,
      registered: false,
      hasQr: false,
      hasPairingCode: false,
    };
    const creds = this.client?.getCredentials() ?? null;
    const isReady = state.connected && state.registered && !this.stoppedManually;
    const resolvedStatus: BotConnectionState = this.stoppedManually
      ? 'stopped'
      : isReady
        ? 'open'
        : this.status === 'open'
          ? 'connecting'
          : this.status;

    const meUserJid = creds?.meJid ? toUserJid(creds.meJid) : null;
    const cachedMeAvatar = meUserJid ? this.avatarCache.get(meUserJid) : undefined;
    if (isReady && meUserJid && (!cachedMeAvatar || Date.now() >= cachedMeAvatar.expiresAt)) {
      void this.getAvatarUrl(meUserJid);
    }

    return {
      botName: this.config.botName,
      sessionId: this.sessionId,
      sessionName: this.sessionName,
      status: resolvedStatus,
      connected: isReady,
      registered: state.registered,
      meJid: creds?.meJid ?? null,
      meNumber: creds?.meJid ? formatJidDisplay(creds.meJid) : null,
      meDisplayName: creds?.meDisplayName ?? creds?.pushName ?? null,
      meAvatarUrl: cachedMeAvatar?.url ?? null,
      qrString: this.qrString,
      qrDataUrl: this.qrDataUrl,
      qrUpdatedAt: this.qrUpdatedAt,
      pairingCode: this.pairingCode,
      defaultCustomPairingCode: this.config.pairingCode,
      lastError: this.lastError,
      lastDisconnectReason: this.lastDisconnectReason,
      lastDisconnectAt: this.lastDisconnectAt,
      disconnectCount: this.disconnectCount,
      connectedAt: this.connectedAt,
      lastActiveAt: this.lastActiveAtMs,
      createdAt: this.createdAtMs,
      uptimeSec: Math.floor((Date.now() - this.startedAt) / 1000),
      chatCount: this.cachedChatCount,
      apiKeyConfigured: this.config.apiKey.length > 0,
      lastOtpDiagnostics: this.lastOtpDiagnostics,
    };
  }

  async shutdown(): Promise<void> {
    this.shuttingDown = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    try {
      await this.client?.disconnect();
    } catch {
      // ignore disconnect errors during shutdown
    }
    if (this.ownsStore) {
      try {
        await this.store?.destroy();
      } catch {
        // ignore store errors during shutdown
      }
    }
  }
}
