import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { proto } from 'zapo-js';
import { config } from '../src/config';
import { createBotHttpServer } from '../src/server/http';
import { PersistentDedupeStore } from '../src/wa/progress-store';
import type { SendOtpInput, SendOtpResult, SendProgressInput, SendProgressResult } from '../src/wa/client';
import { formatJidDisplay, normalizePhoneDigits, normalizePhoneToJid } from '../src/wa/jid';
import {
  decodeStoredMessageBytes,
  decodeStoredMessageCard,
  describeProtoMessage,
  isProtocolOnlyMessage,
  isProtocolOnlyMessageBytes,
} from '../src/wa/message-preview';
import {
  ActivationStore,
  buildActivationAeroUrlMessage,
  buildActivationQuickReplyMessage,
  buildActivationTemplateUrlMessage,
  buildActivationTextMessage,
  buildOtpAeroStyleMessage,
  buildOtpAeroUrlMessage,
  buildOtpButtonsMessage,
  buildOtpComboAeroMessage,
  buildOtpInteractiveMessage,
  buildOtpTemplateMessage,
  buildOtpTemplateUrlMessage,
  buildOtpTextFallback,
  buildOtpViewOnceMessage,
  buildOtpViewOnceV2Message,
  buildProgressAeroUrlMessage,
  buildProgressTemplateUrlMessage,
  buildProgressTextFallback,
  generateActivationToken,
  generateOtpCode,
  OtpStore,
  resolveActivationTargetUrl,
  resolveOtpAutoFillUrl,
  toAeroNativeButton,
} from '../src/wa/otp';
import { DEFAULT_CUSTOM_PAIRING_CODE, formatPairingCodeDisplay, validateCustomPairingCode } from '../src/wa/pairing';
import type { CreateSessionInput, SessionManager } from '../src/wa/session-manager';
import { buildWabaTemplatePayload, isWabaConfigured } from '../src/wa/waba';

test('normalizePhoneToJid formats Indonesian numbers and OpenWA JIDs', () => {
  assert.equal(normalizePhoneToJid('081234567890'), '6281234567890@s.whatsapp.net');
  assert.equal(normalizePhoneToJid('+62 812-3456-7890'), '6281234567890@s.whatsapp.net');
  assert.equal(normalizePhoneToJid('6281234567890@c.us'), '6281234567890@s.whatsapp.net');
  assert.equal(normalizePhoneToJid('120363012345678901@g.us'), '120363012345678901@g.us');
  assert.equal(normalizePhoneDigits('081234567890'), '6281234567890');
  assert.equal(formatJidDisplay('6281234567890:12@s.whatsapp.net'), '6281234567890');
  assert.throws(() => normalizePhoneToJid(''), /kosong/);
  assert.throws(() => normalizePhoneToJid('123'), /tidak valid/);
});

test('buildOtpInteractiveMessage creates cta_copy nativeFlowMessage with PRG ADMIN SPIN and SALIN KODE', () => {
  const code = '593849';
  const msg = buildOtpInteractiveMessage({
    code,
    botName: 'PRG BOT',
  });

  const interactive = msg.interactiveMessage;
  assert.ok(interactive, 'interactiveMessage must exist');
  assert.equal(interactive.header?.title, 'PRG ADMIN SPIN');
  assert.ok(interactive.body?.text?.includes('*Kode Verifikasi Pendaftaran*'));
  assert.ok(interactive.body?.text?.includes(code));
  assert.ok(interactive.body?.text?.includes('kode ini berlaku selama *5 menit*'));
  assert.ok(interactive.body?.text?.includes('Tekan tombol *Salin Kode OTP* di bawah'));
  assert.equal(interactive.nativeFlowMessage?.buttons?.length, 1);

  const btn = interactive.nativeFlowMessage?.buttons?.[0];
  assert.equal(btn?.name, 'cta_copy');
  const params = JSON.parse(btn?.buttonParamsJson ?? '{}') as Record<string, unknown>;
  assert.equal(params.display_text, 'SALIN KODE');
  assert.equal(params.copy_code, code);

  const viewOnce = buildOtpViewOnceMessage({ code, botName: 'PRG BOT' });
  const wrappedInner = viewOnce.viewOnceMessage?.message;
  assert.ok(wrappedInner?.interactiveMessage);
  const viewOnceBytes = proto.Message.encode(viewOnce).finish();
  assert.ok(decodeStoredMessageBytes(viewOnceBytes).includes(code));
  const card = decodeStoredMessageCard(viewOnceBytes);
  assert.equal(card?.header, 'PRG ADMIN SPIN');
  assert.equal(card?.buttonText, 'SALIN KODE');
  assert.equal(card?.copyCode, code);

  const buttonsMsg = buildOtpButtonsMessage({ code, botName: 'PRG BOT', buttonText: 'Salin Kode OTP' });
  const buttonsCard = decodeStoredMessageCard(proto.Message.encode(buttonsMsg).finish());
  assert.equal(buttonsCard?.header, 'PRG ADMIN SPIN');
  assert.equal(buttonsCard?.buttonText, 'SALIN KODE');
  assert.equal(buttonsCard?.copyCode, code);

  const tplMsg = buildOtpTemplateMessage({ code, botName: 'PRG BOT', buttonText: 'Salin' });
  const tplCard = decodeStoredMessageCard(proto.Message.encode(tplMsg).finish());
  assert.equal(tplCard?.header, 'PRG ADMIN SPIN');
  assert.equal(tplCard?.buttonText, 'SALIN KODE');
  assert.equal(tplCard?.copyCode, code);

  const v2Msg = buildOtpViewOnceV2Message({ code, botName: 'PRG BOT' });
  const v2Card = decodeStoredMessageCard(proto.Message.encode(v2Msg).finish());
  assert.equal(v2Card?.header, 'PRG ADMIN SPIN');
  assert.equal(v2Card?.buttonText, 'SALIN KODE');

  const fallbackWithOldFooter = buildOtpTextFallback({
    code,
    botName: 'PRG BOT',
    footer: 'PRG BOT • Jangan bagikan kode ini',
  });
  assert.ok(!fallbackWithOldFooter.includes('Jangan bagikan kode ini'));
  assert.ok(fallbackWithOldFooter.endsWith('_PRG BOT_'));
  assert.equal(v2Card?.copyCode, code);

  const aeroMsg = buildOtpAeroStyleMessage({ code, botName: 'PRG BOT' });
  const aeroCard = decodeStoredMessageCard(proto.Message.encode(aeroMsg).finish());
  assert.ok(aeroCard?.body.includes('*PRG ADMIN SPIN*'));
  assert.equal(aeroCard?.buttonText, 'SALIN KODE');
  assert.equal(aeroCard?.copyCode, code);

  const fallbackText = buildOtpTextFallback({ code, botName: 'PRG BOT' });
  assert.ok(fallbackText.includes('*PRG ADMIN SPIN*'));
  assert.ok(fallbackText.includes(code));
  assert.ok(!fallbackText.includes('Tekan tombol *Salin Kode OTP*'));

  const encoded = proto.Message.encode(msg).finish();
  const decoded = proto.Message.decode(encoded);
  assert.equal(decoded.interactiveMessage?.nativeFlowMessage?.buttons?.[0]?.name, 'cta_copy');
  assert.ok(decodeStoredMessageBytes(encoded).includes(code));
  assert.equal(describeProtoMessage({ conversation: 'Halo' }), 'Halo');
  assert.equal(isProtocolOnlyMessage(msg), false);

  const sysMsg: proto.IMessage = {
    protocolMessage: { type: proto.Message.ProtocolMessage.Type.INITIAL_SECURITY_NOTIFICATION_SETTING_SYNC },
  };
  const sysBytes = proto.Message.encode(sysMsg).finish();
  assert.equal(isProtocolOnlyMessage(sysMsg), true);
  assert.equal(isProtocolOnlyMessageBytes(sysBytes), true);
  assert.equal(
    isProtocolOnlyMessage({
      protocolMessage: { editedMessage: { conversation: 'diedit' } },
    }),
    false
  );
});

test('generateOtpCode produces requested digit length and OtpStore verifies/expires', () => {
  const otp = generateOtpCode(6);
  assert.match(otp, /^\d{6}$/);

  const store = new OtpStore(2);
  store.set('62812@s.whatsapp.net', '991122', 60_000);

  const bad = store.verify('62812@s.whatsapp.net', '000000');
  assert.equal(bad.valid, false);
  assert.equal(bad.reason, 'mismatch');
  assert.equal(bad.remainingAttempts, 1);

  const ok = store.verify('62812@s.whatsapp.net', '991122');
  assert.equal(ok.valid, true);
  assert.equal(ok.reason, 'ok');

  const reused = store.verify('62812@s.whatsapp.net', '991122');
  assert.equal(reused.valid, false);
  assert.equal(reused.reason, 'not_found');

  const actToken = generateActivationToken();
  assert.equal(actToken.length, 40);
  const resolved = resolveActivationTargetUrl('https://prgspin.test/verify?token={token}', actToken, '123456', '62812');
  assert.equal(resolved.finalUrl, `https://prgspin.test/verify?token=${actToken}`);
  const actMsg = buildActivationTextMessage({
    code: '123456',
    token: actToken,
    activationUrl: resolved.finalUrl,
  });
  assert.ok(actMsg.includes(resolved.finalUrl));
  assert.ok(actMsg.includes('*PRG ADMIN SPIN*'));

  const urlBtnMsg = buildActivationAeroUrlMessage({
    code: '123456',
    token: actToken,
    activationUrl: resolved.finalUrl,
  });
  const urlInner = urlBtnMsg.viewOnceMessage?.message?.interactiveMessage;
  assert.equal(urlInner?.nativeFlowMessage?.buttons?.[0]?.name, 'cta_url');
  assert.ok(!urlInner?.body?.text?.includes('https://'), 'Activation button message body must not embed raw URL');
  const urlCard = decodeStoredMessageCard(proto.Message.encode(urlBtnMsg).finish());
  assert.equal(urlCard?.buttonText, 'AKTIVASI AKUN');
  assert.equal(urlCard?.buttonUrl, resolved.finalUrl);

  const qrBtnMsg = buildActivationQuickReplyMessage({
    code: '123456',
    token: actToken,
    activationUrl: resolved.finalUrl,
  });
  assert.equal(
    qrBtnMsg.viewOnceMessage?.message?.interactiveMessage?.nativeFlowMessage?.buttons?.[0]?.name,
    'quick_reply'
  );

  const tplBtnMsg = buildActivationTemplateUrlMessage({
    code: '123456',
    token: actToken,
    activationUrl: resolved.finalUrl,
  });
  assert.equal(
    tplBtnMsg.templateMessage?.hydratedFourRowTemplate?.hydratedButtons?.[0]?.urlButton?.url,
    resolved.finalUrl
  );
  assert.equal(toAeroNativeButton({ type: 'reply', text: 'Klik', id: 'act1' }).name, 'quick_reply');

  const autoUrl = resolveOtpAutoFillUrl('https://prgspin.test/verifikasi', '593849', '62812');
  assert.equal(autoUrl, 'https://prgspin.test/verifikasi?code=593849&phone=62812');
  const comboMsg = buildOtpComboAeroMessage({
    code: '593849',
    verifyUrl: 'https://prgspin.test/verifikasi?code={code}',
    urlButtonText: 'BUKA PRG SPIN',
  });
  const comboBtns = comboMsg.viewOnceMessage?.message?.interactiveMessage?.nativeFlowMessage?.buttons ?? [];
  assert.equal(comboBtns.length, 2);
  assert.equal(comboBtns[0]?.name, 'cta_url');
  assert.equal(comboBtns[1]?.name, 'cta_copy');

  assert.equal(isWabaConfigured(config.waba), false);
  const wabaPayload = buildWabaTemplatePayload(
    {
      phoneNumberId: '12345',
      accessToken: 'tok',
      apiVersion: 'v21.0',
      otpTemplateName: 'prg_otp_button',
      activationTemplateName: 'prg_activation_button',
      templateLang: 'id',
    },
    { toDigits: '6281234567890', mode: 'otp', code: '593849', urlSuffix: '593849' }
  );
  assert.equal(wabaPayload.type, 'template');

  const otpUrlMsg = buildOtpAeroUrlMessage({
    code: '593849',
    verifyUrl: 'http://localhost:3002/verifikasi?code={code}',
  });
  const otpUrlBtn = otpUrlMsg.viewOnceMessage?.message?.interactiveMessage?.nativeFlowMessage?.buttons?.[0];
  assert.equal(otpUrlBtn?.name, 'cta_url');
  const otpUrlParams = JSON.parse(otpUrlBtn?.buttonParamsJson ?? '{}') as Record<string, unknown>;
  assert.equal(otpUrlParams.display_text, 'Salin Kode');
  assert.equal(otpUrlParams.url, 'http://localhost:3002/verifikasi?code=593849');

  const otpTplUrl = buildOtpTemplateUrlMessage({
    code: '593849',
    verifyUrl: 'http://localhost:3002/verifikasi?code={code}',
  });
  assert.equal(
    otpTplUrl.templateMessage?.hydratedFourRowTemplate?.hydratedButtons?.[0]?.urlButton?.displayText,
    'Salin Kode'
  );

  const progMsg = buildProgressAeroUrlMessage({
    memberName: 'Faiz',
    hours: 20,
    targetUrl: 'http://localhost:3002',
  });
  const progBtn = progMsg.viewOnceMessage?.message?.interactiveMessage?.nativeFlowMessage?.buttons?.[0];
  assert.equal(progBtn?.name, 'cta_url');
  const progParams = JSON.parse(progBtn?.buttonParamsJson ?? '{}') as Record<string, unknown>;
  assert.equal(progParams.display_text, 'Buka PRG SPIN');
  assert.equal(progParams.url, 'https://prgspin.web.id');
  const progTpl = buildProgressTemplateUrlMessage({ hours: 30, targetUrl: '{APP_URL}/klaim' });
  assert.equal(
    progTpl.templateMessage?.hydratedFourRowTemplate?.hydratedButtons?.[0]?.urlButton?.displayText,
    'Buka PRG SPIN'
  );
  assert.equal(
    progTpl.templateMessage?.hydratedFourRowTemplate?.hydratedButtons?.[0]?.urlButton?.url,
    'https://prgspin.web.id'
  );
  const progFallback = buildProgressTextFallback({ memberName: 'Faiz', hours: 20, targetUrl: 'http://localhost:3002' });
  assert.ok(progFallback.includes('Progres 10 Jam'));
  assert.ok(progFallback.includes('mencapai *10 jam*'));
  assert.ok(!progFallback.includes('20 jam'));
  assert.ok(progFallback.includes('https://prgspin.web.id'));
  assert.ok(progFallback.endsWith('_PRG BOT_'));

  const actStore = new ActivationStore();
  actStore.set({
    token: actToken,
    jid: '62812@s.whatsapp.net',
    phone: '62812',
    code: '123456',
    redirectUrl: 'https://prgspin.test/verify',
    ttlMs: 60_000,
  });
  const okAct = actStore.verify(actToken);
  assert.equal(okAct.valid, true);
  assert.equal(okAct.phone, '62812');
  assert.equal(actStore.verify(actToken).valid, false);
});

test('HTTP server serves OpenWA-style sessions, chat filters, send-otp, and sendText', async () => {
  const sentOtps: SendOtpInput[] = [];
  const sentTexts: Array<{ to: string; text: string }> = [];
  const createdSessions: CreateSessionInput[] = [];
  let deletedId = '';

  const baseSnapshot = {
    botName: 'PRG BOT',
    sessionId: 'prgbot',
    sessionName: 'prgbot',
    status: 'open' as const,
    connected: true,
    registered: true,
    meJid: '628111111111@s.whatsapp.net',
    meNumber: '628111111111',
    meDisplayName: 'PRG BOT',
    qrString: null,
    qrDataUrl: null,
    qrUpdatedAt: null,
    pairingCode: null,
    defaultCustomPairingCode: DEFAULT_CUSTOM_PAIRING_CODE,
    lastError: null,
    lastDisconnectReason: null,
    lastDisconnectAt: null,
    disconnectCount: 0,
    connectedAt: Date.now(),
    lastActiveAt: Date.now(),
    createdAt: Date.now(),
    uptimeSec: 12,
    chatCount: 1,
    apiKeyConfigured: true,
  };

  const activationTokens = new ActivationStore();
  const fakeManager = {
    config: { ...config, apiKey: 'secret-key' },
    listSessions: () => [baseSnapshot],
    getStatusSnapshot: () => ({
      ...baseSnapshot,
      sessions: [baseSnapshot],
    }),
    createSession: async (input: CreateSessionInput) => {
      createdSessions.push(input);
      return {
        ...baseSnapshot,
        sessionId: input.name.toLowerCase(),
        sessionName: input.name,
        status: 'qr' as const,
        connected: false,
        registered: false,
        qrDataUrl: 'data:image/png;base64,FAKEQR',
      };
    },
    startSession: async () => baseSnapshot,
    stopSession: async () => ({ ...baseSnapshot, status: 'stopped' as const, connected: false }),
    deleteSession: async (id: string) => {
      deletedId = id;
    },
    listChats: async (_session?: string, _limit?: number, _q?: string, filter = 'all', scope = 'chats') => ({
      sessionId: 'prgbot',
      chats:
        scope === 'channels' || filter === 'group'
          ? []
          : [
              {
                jid: '628123456789@s.whatsapp.net',
                name: 'Budi',
                number: '628123456789',
                isGroup: false,
                isChannel: false,
                avatarUrl: null,
                unreadCount: 1,
                archived: false,
                pinned: false,
                lastMessageText: 'Halo min',
                lastMessageFromMe: false,
                lastMessageAt: 1700000000000,
              },
            ],
    }),
    getChatProfile: async (jid: string) => ({
      jid,
      name: 'Budi',
      number: '628123456789',
      isGroup: false,
      isChannel: false,
      avatarUrl: 'https://example.com/pic.jpg',
      about: 'Busy',
      memberCount: null,
    }),
    getBatchAvatars: async (jids: readonly string[]) =>
      Object.fromEntries(jids.map((j) => [j, 'https://example.com/pic.jpg'])),
    getChatMessages: async (jid: string) => [
      {
        id: 'MSG-1',
        threadJid: jid,
        senderJid: jid,
        senderDisplay: 'Budi',
        fromMe: false,
        text: 'Halo min',
        timestampMs: 1700000000000,
      },
    ],
    getSession: () => ({
      reconnectNow: async () => {},
      startQrSession: async (phone?: string) => ({
        phone: phone ? normalizePhoneDigits(phone) : null,
        qrDataUrl: 'data:image/png;base64,FAKEQR',
      }),
    }),
    sendOtp: async (input: SendOtpInput): Promise<SendOtpResult> => {
      sentOtps.push(input);
      if (input.mode === 'activation') {
        const token = input.token ?? 'act-token-test';
        const resolved = resolveActivationTargetUrl(input.activationUrl, token, input.code ?? '123456', '628123456789');
        activationTokens.set({
          token,
          jid: normalizePhoneToJid(input.to),
          phone: '628123456789',
          code: input.code ?? '123456',
          redirectUrl: resolved.redirectBase,
          ttlMs: 60_000,
        });
        return {
          to: normalizePhoneToJid(input.to),
          code: input.code ?? '123456',
          mode: 'activation',
          token,
          activationUrl: resolved.finalUrl,
          messageId: 'MSG-ACT-1',
          deliveryMode: 'activation_link',
          receiptStatus: 'delivered',
          publish: {} as SendOtpResult['publish'],
        };
      }
      return {
        to: normalizePhoneToJid(input.to),
        code: input.code ?? '123456',
        messageId: 'MSG-OTP-1',
        publish: {} as SendOtpResult['publish'],
      };
    },
    verifyActivationToken: (token: string) => activationTokens.verify(token),
    sendProgressNotification: async (input: SendProgressInput): Promise<SendProgressResult> => ({
      to: normalizePhoneToJid(input.to),
      hours: input.hours ?? 10,
      targetUrl: input.targetUrl ?? 'http://localhost:3002',
      messageId: 'MSG-PROG-1',
      publish: {} as SendProgressResult['publish'],
      delivered: true,
      deliveryMode: 'aero_url',
      receiptStatus: 'delivered',
    }),
    sendText: async (to: string, text: string) => {
      sentTexts.push({ to, text });
      return { id: 'MSG-TXT-1' } as SendOtpResult['publish'];
    },
  } as unknown as SessionManager;

  const server = createBotHttpServer(fakeManager, { disableRateLimit: true });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const dashRes = await fetch(`${baseUrl}/`);
    assert.equal(dashRes.status, 200);
    const dashHtml = await dashRes.text();
    assert.ok(dashHtml.includes('PRG BOT'));
    assert.ok(!dashHtml.includes('<header class="topbar">'));
    assert.ok(dashHtml.includes('obrolan-shell'));
    assert.ok(dashHtml.includes('wa-session-head'));
    assert.ok(dashHtml.includes('renderDefaultAvatarSvg'));
    assert.ok(dashHtml.includes('formatWaTextHtml'));
    assert.ok(dashHtml.includes('bubble-card-btn'));
    assert.ok(dashHtml.includes('connectRealtimeEvents'));
    assert.ok(dashHtml.includes('max-height: 100vh'));
    assert.ok(dashHtml.includes('left-sidebar'));
    assert.ok(dashHtml.includes('/assets/prg-logo.png'));
    assert.ok(dashHtml.includes('/favicon.png'));
    assert.ok(!dashHtml.includes('bottom-dock'));
    assert.ok(dashHtml.includes('<span>Dashboard</span>'));
    assert.ok(dashHtml.includes('scrollbar-width: none'));
    assert.ok(dashHtml.includes('session-card'));
    assert.ok(dashHtml.includes('sc-dark'));
    assert.ok(dashHtml.includes('>Buat Kunci API<'));
    assert.ok(!dashHtml.includes('+ Buat Kunci API'));
    assert.ok(dashHtml.includes('Referensi Peran'));
    assert.ok(dashHtml.includes('apiKeyModal'));
    assert.ok(dashHtml.includes('>Sesi Baru<'));
    assert.ok(!dashHtml.includes('+ Sesi Baru'));
    assert.ok(dashHtml.includes('pairingModal'));
    assert.ok(!dashHtml.includes('class="modal-badge"'));
    assert.ok(!dashHtml.includes('m15 18-6-6 6-6'));
    assert.ok(dashHtml.includes('padding: 12px 20px 14px;'));
    assert.ok(dashHtml.includes('profileModal'));
    assert.ok(dashHtml.includes('Belum dibaca'));
    assert.ok(dashHtml.includes('PRG ADMIN SPIN'));
    assert.ok(dashHtml.includes('SALIN KODE'));
    assert.ok(dashHtml.includes('confirmModal'));
    assert.ok(dashHtml.includes('msgTypeActivationBtn'));
    assert.ok(dashHtml.includes('msgTypeProgressBtn'));
    assert.ok(!dashHtml.includes('otpVerifyUrlInput'));
    assert.ok(dashHtml.includes('activationUrlInput'));
    assert.ok(dashHtml.includes('tabProgress'));
    assert.ok(dashHtml.includes('tabPrompt'));
    const scriptMatch = dashHtml.match(/<script>([\s\S]*)<\/script>/);
    assert.ok(scriptMatch && scriptMatch[1], 'Dashboard inline script must exist');
    new Function(scriptMatch[1]);

    const localCredsRes = await fetch(`${baseUrl}/api/local-credentials`);
    assert.equal(localCredsRes.status, 200);
    const localCreds = (await localCredsRes.json()) as Record<string, unknown>;
    assert.equal(localCreds.apiKey, 'secret-key');

    const logoRes = await fetch(`${baseUrl}/assets/prg-logo.png`);
    assert.equal(logoRes.status, 200);
    assert.equal(logoRes.headers.get('content-type'), 'image/png');
    const favRes = await fetch(`${baseUrl}/favicon.png`);
    assert.equal(favRes.status, 200);
    assert.equal(favRes.headers.get('content-type'), 'image/png');

    const unauthRes = await fetch(`${baseUrl}/api/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '08123456789', code: '554433' }),
    });
    assert.equal(unauthRes.status, 401);

    // Create named session
    const createSesRes = await fetch(`${baseUrl}/api/sessions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': 'secret-key',
      },
      body: JSON.stringify({ name: 'spinhadiah', mode: 'qr', phone: '08123456789' }),
    });
    assert.equal(createSesRes.status, 200);
    assert.equal(createdSessions.length, 1);
    assert.equal(createdSessions[0]?.name, 'spinhadiah');

    // Delete session
    const delSesRes = await fetch(`${baseUrl}/api/sessions/spinhadiah/delete`, {
      method: 'POST',
      headers: { 'x-api-key': 'secret-key' },
    });
    assert.equal(delSesRes.status, 200);
    assert.equal(deletedId, 'spinhadiah');

    const chatsRes = await fetch(`${baseUrl}/api/chats?filter=direct`, {
      headers: { 'x-api-key': 'secret-key' },
    });
    assert.equal(chatsRes.status, 200);
    const chatsJson = (await chatsRes.json()) as { ok: boolean; chats: Array<{ jid: string }> };
    assert.equal(chatsJson.ok, true);
    assert.equal(chatsJson.chats.length, 1);

    const groupChatsRes = await fetch(`${baseUrl}/api/chats?filter=group`, {
      headers: { 'x-api-key': 'secret-key' },
    });
    assert.equal(groupChatsRes.status, 200);
    const groupChatsJson = (await groupChatsRes.json()) as { chats: unknown[] };
    assert.equal(groupChatsJson.chats.length, 0);

    const msgsRes = await fetch(
      `${baseUrl}/api/chats/${encodeURIComponent('628123456789@s.whatsapp.net')}/messages`,
      { headers: { 'x-api-key': 'secret-key' } }
    );
    assert.equal(msgsRes.status, 200);
    const msgsJson = (await msgsRes.json()) as { ok: boolean; messages: Array<{ text: string }> };
    assert.equal(msgsJson.ok, true);
    assert.equal(msgsJson.messages[0]?.text, 'Halo min');

    const profileRes = await fetch(
      `${baseUrl}/api/chats/${encodeURIComponent('628123456789@s.whatsapp.net')}/profile`,
      { headers: { 'x-api-key': 'secret-key' } }
    );
    assert.equal(profileRes.status, 200);
    const profileJson = (await profileRes.json()) as { ok: boolean; profile: { name: string; about: string } };
    assert.equal(profileJson.ok, true);
    assert.equal(profileJson.profile.name, 'Budi');
    assert.equal(profileJson.profile.about, 'Busy');

    const avatarsRes = await fetch(`${baseUrl}/api/avatars`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': 'secret-key',
      },
      body: JSON.stringify({ jids: ['628123456789@s.whatsapp.net'] }),
    });
    assert.equal(avatarsRes.status, 200);
    const avatarsJson = (await avatarsRes.json()) as { ok: boolean; avatars: Record<string, string> };
    assert.equal(avatarsJson.ok, true);
    assert.equal(avatarsJson.avatars['628123456789@s.whatsapp.net'], 'https://example.com/pic.jpg');

    const otpRes = await fetch(`${baseUrl}/api/send-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': 'secret-key',
      },
      body: JSON.stringify({ phone: '08123456789', code: '554433' }),
    });
    assert.equal(otpRes.status, 200);
    const otpJson = (await otpRes.json()) as Record<string, unknown>;
    assert.equal(otpJson.ok, true);
    assert.equal(otpJson.code, '554433');
    assert.equal(otpJson.to, '628123456789@s.whatsapp.net');
    assert.equal(sentOtps.length, 1);

    const textOtpRes = await fetch(`${baseUrl}/api/send-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': 'secret-key',
      },
      body: JSON.stringify({ phone: '08123456789', code: '998877', mode: 'text' }),
    });
    assert.equal(textOtpRes.status, 200);
    const textOtpJson = (await textOtpRes.json()) as Record<string, unknown>;
    assert.equal(textOtpJson.mode, 'text');
    assert.equal(textOtpJson.deliveryMode, 'text');
    assert.equal(sentOtps[sentOtps.length - 1]?.mode, 'text');

    const openWaRes = await fetch(`${baseUrl}/api/sendText`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': 'secret-key',
      },
      body: JSON.stringify({
        args: { to: '628123456789@c.us', content: 'Kode OTP Anda 778899', otp: '778899' },
      }),
    });
    assert.equal(openWaRes.status, 200);
    assert.equal(sentOtps.length, 3);
    assert.equal(sentOtps[2]?.code, '778899');
    assert.equal(sentTexts.length, 0);

    // One-click activation link + verify endpoint + public /activate page
    const actSendRes = await fetch(`${baseUrl}/api/send-activation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': 'secret-key',
      },
      body: JSON.stringify({ phone: '08123456789' }),
    });
    assert.equal(actSendRes.status, 200);
    const actSendJson = (await actSendRes.json()) as {
      ok: boolean;
      mode: string;
      token: string;
      activationUrl: string;
      deliveryMode: string;
    };
    assert.equal(actSendJson.ok, true);
    assert.equal(actSendJson.mode, 'activation');
    assert.equal(actSendJson.deliveryMode, 'activation_link');
    assert.ok(actSendJson.activationUrl.includes(actSendJson.token));

    const actPublicRes = await fetch(`${baseUrl}/activate?token=${encodeURIComponent(actSendJson.token)}`);
    assert.equal(actPublicRes.status, 200);
    const actPublicHtml = await actPublicRes.text();
    assert.ok(actPublicHtml.includes('Akun Berhasil Diverifikasi'));

    // Reusing the same token must fail
    const actVerifyAgain = await fetch(`${baseUrl}/api/activation/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': 'secret-key' },
      body: JSON.stringify({ token: actSendJson.token }),
    });
    assert.equal(actVerifyAgain.status, 400);

    // API Key Management (list, create, edit, rotate, role checks, delete)
    const keysListRes = await fetch(`${baseUrl}/api/keys`, {
      headers: { 'x-api-key': 'secret-key' },
    });
    assert.equal(keysListRes.status, 200);
    const keysListJson = (await keysListRes.json()) as { keys: Array<{ id: string; role: string }> };
    assert.equal(keysListJson.keys.length, 1);
    assert.equal(keysListJson.keys[0]?.role, 'admin');

    const createViewerRes = await fetch(`${baseUrl}/api/keys`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': 'secret-key' },
      body: JSON.stringify({
        name: 'Viewer Key',
        role: 'viewer',
        sessions: ['prgbot'],
        allowedIps: ['127.0.0.1'],
        allowedChats: ['628123456789'],
      }),
    });
    assert.equal(createViewerRes.status, 200);
    const createdViewer = (await createViewerRes.json()) as {
      key: { id: string; role: string; sessions: string[] };
      rawKey: string;
    };
    assert.equal(createdViewer.key.role, 'viewer');
    assert.ok(createdViewer.rawKey.startsWith('prg_k1_'));

    // Viewer can read chats but cannot send OTP
    const viewerChatsRes = await fetch(`${baseUrl}/api/chats`, {
      headers: { 'x-api-key': createdViewer.rawKey },
    });
    assert.equal(viewerChatsRes.status, 200);
    const viewerSendRes = await fetch(`${baseUrl}/api/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': createdViewer.rawKey },
      body: JSON.stringify({ phone: '08123456789', code: '112233' }),
    });
    assert.equal(viewerSendRes.status, 403);

    // Edit Viewer -> Operator and rotate key token
    const editRes = await fetch(`${baseUrl}/api/keys/${createdViewer.key.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-api-key': 'secret-key' },
      body: JSON.stringify({ name: 'Op Key', role: 'operator' }),
    });
    assert.equal(editRes.status, 200);
    const editedJson = (await editRes.json()) as { key: { name: string; role: string } };
    assert.equal(editedJson.key.name, 'Op Key');
    assert.equal(editedJson.key.role, 'operator');

    const rotateRes = await fetch(`${baseUrl}/api/keys/${createdViewer.key.id}/rotate`, {
      method: 'POST',
      headers: { 'x-api-key': 'secret-key' },
    });
    assert.equal(rotateRes.status, 200);
    const rotatedJson = (await rotateRes.json()) as { rawKey: string };
    assert.notEqual(rotatedJson.rawKey, createdViewer.rawKey);

    // Old token invalidated, new operator token can send OTP to allowed chat
    const oldTokenRes = await fetch(`${baseUrl}/api/chats`, {
      headers: { 'x-api-key': createdViewer.rawKey },
    });
    assert.equal(oldTokenRes.status, 401);

    const opSendRes = await fetch(`${baseUrl}/api/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': rotatedJson.rawKey },
      body: JSON.stringify({ phone: '08123456789', code: '334455' }),
    });
    assert.equal(opSendRes.status, 200);

    // Operator cannot access /api/keys or restricted chat
    const opForbiddenChat = await fetch(`${baseUrl}/api/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': rotatedJson.rawKey },
      body: JSON.stringify({ phone: '08999999999', code: '334455' }),
    });
    assert.equal(opForbiddenChat.status, 403);

    const delKeyRes = await fetch(`${baseUrl}/api/keys/${createdViewer.key.id}`, {
      method: 'DELETE',
      headers: { 'x-api-key': 'secret-key' },
    });
    assert.equal(delKeyRes.status, 200);

    // Cannot delete the sole remaining active admin key
    const delLastAdminRes = await fetch(`${baseUrl}/api/keys/default-admin`, {
      method: 'DELETE',
      headers: { 'x-api-key': 'secret-key' },
    });
    assert.equal(delLastAdminRes.status, 400);

    const copyOtpRes = await fetch(`${baseUrl}/copy-otp?code=593849`);
    assert.equal(copyOtpRes.status, 200);
    const copyOtpHtml = await copyOtpRes.text();
    assert.ok(copyOtpHtml.includes('593849'));
    assert.ok(copyOtpHtml.includes('Salin Kode'));

    const progressRes = await fetch(`${baseUrl}/api/send-progress`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': 'secret-key' },
      body: JSON.stringify({
        phone: '08123456789',
        memberName: 'Faiz',
        hours: 10,
        targetUrl: 'http://localhost:3002',
      }),
    });
    assert.equal(progressRes.status, 200);
    const progressJson = (await progressRes.json()) as {
      ok: boolean;
      mode: string;
      hours: number;
      targetUrl: string;
      delivered: boolean;
    };
    assert.equal(progressJson.ok, true);
    assert.equal(progressJson.mode, 'progress');
    assert.equal(progressJson.hours, 10);
    assert.equal(progressJson.targetUrl, 'https://prgspin.web.id');
    assert.equal(progressJson.delivered, true);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('validateCustomPairingCode enforces WhatsApp Crockford alphabet and formats XXXX-XXXX', () => {
  const valid = validateCustomPairingCode(DEFAULT_CUSTOM_PAIRING_CODE);
  assert.equal(valid.valid, true);
  assert.equal(valid.normalized, 'PRGB8TWA');
  assert.equal(formatPairingCodeDisplay('PRGB8TWA'), 'PRGB-8TWA');

  const withO = validateCustomPairingCode('PRGBOTWA');
  assert.equal(withO.valid, false);
  assert.match(withO.error ?? '', /"O"/);

  const wrongLen = validateCustomPairingCode('PRG123');
  assert.equal(wrongLen.valid, false);
  assert.match(wrongLen.error ?? '', /8 karakter/);
});

test('security hardening: auth, rate limiting, validation, URL allowlist, CORS, headers, persistent dedupe', async () => {
  const { ApiKeyStore } = await import('../src/wa/api-keys');
  const tempDir = mkdtempSync(join(tmpdir(), 'prg-sec-test-'));
  const testDbPath = join(tempDir, 'prg.sqlite');

  try {
    const dedupeA = new PersistentDedupeStore(testDbPath, true);
    assert.equal(dedupeA.has('prg-bot:user1_10h'), false);
    dedupeA.markSent('prg-bot:user1_10h');
    const dedupeB = new PersistentDedupeStore(testDbPath, true);
    assert.equal(dedupeB.has('prg-bot:user1_10h'), true);

    const apiKeys = new ApiKeyStore(testDbPath, 'sec-admin-key-123456', false);
    const activationTokens = new ActivationStore();
    const fakeManager = {
      config: {
        ...config,
        dbPath: testDbPath,
        allowedOrigins: ['http://localhost:3002', 'http://localhost:3000'],
      },
      apiKeys,
      listSessions: () => [],
      getStatusSnapshot: () => ({
        botName: 'PRG BOT',
        sessionId: 'prg-bot',
        sessionName: 'prgbot',
        status: 'open',
        connected: true,
        registered: true,
        meJid: '6281200000000@s.whatsapp.net',
        meNumber: '6281200000000',
        meDisplayName: 'PRG BOT',
        qrString: null,
        qrDataUrl: null,
        qrUpdatedAt: null,
        pairingCode: null,
        defaultCustomPairingCode: DEFAULT_CUSTOM_PAIRING_CODE,
        lastError: null,
        lastDisconnectReason: null,
        lastDisconnectAt: null,
        disconnectCount: 0,
        connectedAt: 1,
        lastActiveAt: 1,
        createdAt: 1,
        uptimeSec: 1,
        chatCount: 0,
        apiKeyConfigured: true,
        sessions: [],
      }),
      sendOtp: async (input: SendOtpInput): Promise<SendOtpResult> => {
        if (input.header === 'CRASH_TEST') {
          throw new Error('ECONNREFUSED /internal/path secret prg_k1_deadbeef1234');
        }
        return {
          to: input.to,
          code: input.code ?? '123456',
          mode: input.mode ?? 'otp',
          messageId: 'MSG-SEC-1',
          delivered: true,
          deliveryMode: 'text_fallback',
          receiptStatus: 'delivered',
          publish: {} as SendOtpResult['publish'],
        };
      },
      sendProgressNotification: async (input: SendProgressInput): Promise<SendProgressResult> => ({
        to: input.to,
        hours: input.hours ?? 10,
        targetUrl: input.targetUrl ?? 'http://localhost:3002',
        messageId: 'MSG-PROG-SEC',
        delivered: true,
        deliveryMode: 'aero_url',
        receiptStatus: 'delivered',
        publish: {} as SendProgressResult['publish'],
      }),
      verifyActivationToken: (token: string) => activationTokens.verify(token),
      sendText: async () => ({ id: 'MSG-TXT-SEC' }) as SendOtpResult['publish'],
    } as unknown as SessionManager;

    const server = createBotHttpServer(fakeManager);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      // 1. Security headers + strict CORS
      const stRes = await fetch(`${baseUrl}/api/status`);
      assert.equal(stRes.status, 200);
      assert.equal(stRes.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(stRes.headers.get('x-frame-options'), 'DENY');
      assert.notEqual(stRes.headers.get('access-control-allow-origin'), '*');

      const evilCorsRes = await fetch(`${baseUrl}/api/send-otp`, {
        method: 'OPTIONS',
        headers: { Origin: 'https://evil-phishing.test' },
      });
      assert.equal(evilCorsRes.status, 403);

      const goodCorsRes = await fetch(`${baseUrl}/api/send-otp`, {
        method: 'OPTIONS',
        headers: { Origin: 'http://localhost:3002' },
      });
      assert.equal(goodCorsRes.status, 204);
      assert.equal(goodCorsRes.headers.get('access-control-allow-origin'), 'http://localhost:3002');

      // 2. All action endpoints require valid x-api-key
      for (const ep of [
        '/api/send-otp',
        '/api/send-activation',
        '/api/activation/verify',
        '/api/send-progress',
        '/api/sendText',
      ]) {
        const res = await fetch(`${baseUrl}${ep}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-key': 'wrong-key' },
          body: JSON.stringify({ phone: '081234567890', token: 'a'.repeat(32) }),
        });
        assert.equal(res.status, 401, `${ep} must reject invalid key`);
      }

      // 3. Invalid phone & URL allowlist & size validation
      const badPhoneRes = await fetch(`${baseUrl}/api/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': 'sec-admin-key-123456' },
        body: JSON.stringify({ phone: '0812abc', code: '123456' }),
      });
      assert.equal(badPhoneRes.status, 400);

      const badUrlRes = await fetch(`${baseUrl}/api/send-progress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': 'sec-admin-key-123456' },
        body: JSON.stringify({ phone: '081234567890', targetUrl: 'https://evil-phishing.test/steal' }),
      });
      assert.equal(badUrlRes.status, 400);

      const jsUrlRes = await fetch(`${baseUrl}/api/send-activation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': 'sec-admin-key-123456' },
        body: JSON.stringify({ phone: '081234567890', activationUrl: 'javascript:alert(1)' }),
      });
      assert.equal(jsUrlRes.status, 400);

      const bigBodyRes = await fetch(`${baseUrl}/api/sendText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': 'sec-admin-key-123456' },
        body: JSON.stringify({ phone: '081234567890', text: 'x'.repeat(70 * 1024) }),
      });
      assert.equal(bigBodyRes.status, 413);

      // 4. Unexpected 500 errors hide internal traces / keys
      const crashRes = await fetch(`${baseUrl}/api/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': 'sec-admin-key-123456' },
        body: JSON.stringify({ phone: '081234567890', header: 'CRASH_TEST' }),
      });
      assert.equal(crashRes.status, 500);
      const crashJson = (await crashRes.json()) as { error: string };
      assert.equal(crashJson.error, 'Terjadi kesalahan internal pada server.');
      assert.ok(!crashJson.error.includes('prg_k1_'));

    // 5. Rate limit per destination phone (cooldown 30s -> 2nd immediate request hits 429)
      const firstSend = await fetch(`${baseUrl}/api/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': 'sec-admin-key-123456' },
        body: JSON.stringify({ phone: '081299887766', code: '654321' }),
      });
      assert.equal(firstSend.status, 200);

      const secondSend = await fetch(`${baseUrl}/api/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': 'sec-admin-key-123456' },
        body: JSON.stringify({ phone: '081299887766', code: '654321' }),
      });
      assert.equal(secondSend.status, 429);
      assert.ok(secondSend.headers.get('retry-after'));

      // 6. PRG SPIN production sync: localhost/{APP_URL}/empty activationUrl & targetUrl -> https://prgspin.web.id
      const prodActRes = resolveActivationTargetUrl('http://localhost:3002/verifikasi?token={token}', 'tok123456789012', '123456', '62812');
      assert.equal(prodActRes.finalUrl, 'https://prgspin.web.id/verifikasi?token=tok123456789012');
      const prodPlaceholderActRes = resolveActivationTargetUrl('{APP_URL}/verifikasi?token={token}', 'tok123456789012', '123456', '62812');
      assert.equal(prodPlaceholderActRes.finalUrl, 'https://prgspin.web.id/verifikasi?token=tok123456789012');
      const prodEmptyActRes = resolveActivationTargetUrl('', 'tok123456789012', '123456', '62812');
      assert.equal(prodEmptyActRes.finalUrl, 'https://prgspin.web.id/verifikasi?token=tok123456789012');
      const prodProgressMsg = buildProgressTextFallback({ memberName: 'Andi', hours: 30, targetUrl: '{APP_URL}' });
      assert.ok(prodProgressMsg.includes('https://prgspin.web.id'));
      assert.ok(prodProgressMsg.includes('10 jam'));
      assert.ok(!prodProgressMsg.includes('30 jam'));
      assert.ok(prodProgressMsg.includes('1 Tiket Spin Gratis'));

      // PRG_BOT_API_KEY / extraEnvKeys works alongside .auth/api-keys.json
      const envKeyStore = new ApiKeyStore(testDbPath, 'file-admin-key', false, ['prg-bot-env-key-999']);
      assert.equal(envKeyStore.authenticate('file-admin-key').ok, true);
      assert.equal(envKeyStore.authenticate('prg-bot-env-key-999').ok, true);
      assert.equal(envKeyStore.authenticate('invalid-env-key').ok, false);

      // 7. PRGBilling OTP klaim hadiah format + 503 when WA disconnected on /api/send-progress
      const billingOtpMsg = buildOtpInteractiveMessage({
        code: '411077',
        header: 'PRG BILLING • KLAIM HADIAH',
        buttonText: 'Salin Kode OTP',
        rewardText: 'FREE 30 MENIT PS 3',
        ttlMinutes: 5,
      });
      assert.equal(billingOtpMsg.interactiveMessage?.header?.title, 'PRG BILLING');
      assert.equal(
        billingOtpMsg.interactiveMessage?.body?.text,
        'Kode OTP untuk klaim hadiah *FREE 30 MENIT PS 3* Anda:\n*411077*\nSebutkan kode ini ke kasir *PRG BILLING*.'
      );
      assert.equal(billingOtpMsg.interactiveMessage?.nativeFlowMessage?.buttons?.[0]?.name, 'cta_copy');
      const billingFallbackText = buildOtpTextFallback({
        code: '411077',
        header: 'PRG BILLING • KLAIM HADIAH',
        rewardText: 'FREE 30 MENIT PS 3',
      });
      assert.equal(
        billingFallbackText,
        '*PRG BILLING*\n\nKode OTP untuk klaim hadiah *FREE 30 MENIT PS 3* Anda:\n*411077*\nSebutkan kode ini ke kasir *PRG BILLING*.\n\n_PRG BOT_'
      );

      const progFailDedupe = new PersistentDedupeStore(testDbPath, true);
      const disconnectedFakeManager = {
        ...fakeManager,
        sendOtp: async () => {
          throw new Error('PRG BOT (prg-bot) belum terhubung ke WhatsApp (status: close).');
        },
        sendProgressNotification: async () => {
          throw new Error('PRG BOT (prg-bot) belum terhubung ke WhatsApp (status: close).');
        },
      } as unknown as SessionManager;
      const disconnectedServer = createBotHttpServer(disconnectedFakeManager);
      await new Promise<void>((resolve) => disconnectedServer.listen(0, '127.0.0.1', resolve));
      const discAddr = disconnectedServer.address();
      assert.ok(discAddr && typeof discAddr === 'object');
      try {
        const discRes = await fetch(`http://127.0.0.1:${discAddr.port}/api/send-progress`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-key': 'sec-admin-key-123456' },
          body: JSON.stringify({
            phone: '081234567890',
            hours: 10,
            memberName: 'kuzuroken',
            rewardText: '+1 Tiket Spin Gratis',
            buttonText: 'BUKA PRG SPIN',
            dedupeKey: 'progress-10h-kuzuroken',
          }),
        });
        assert.equal(discRes.status, 503);
        assert.equal(progFailDedupe.has('prg-bot:progress-10h-kuzuroken'), false);

        const discOtpRes = await fetch(`http://127.0.0.1:${discAddr.port}/api/send-otp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-key': 'sec-admin-key-123456' },
          body: JSON.stringify({ phone: '081234567890', code: '654321', mode: 'text' }),
        });
        assert.equal(discOtpRes.status, 503);
      } finally {
        await new Promise<void>((resolve) => disconnectedServer.close(() => resolve()));
      }

      // Dedupe milestone keys for 10h and 20h do not collide
      progFailDedupe.markSent('prg-bot:progress-10h-kuzuroken');
      assert.equal(progFailDedupe.has('prg-bot:progress-10h-kuzuroken'), true);
      assert.equal(progFailDedupe.has('prg-bot:progress-20h-kuzuroken'), false);

      // 8. In-flight dedupe lock rejects concurrent duplicate POST /api/send-progress synchronously
      let slowSendCalls = 0;
      let releaseSlowSend!: () => void;
      const slowGate = new Promise<void>((resolve) => {
        releaseSlowSend = resolve;
      });
      const concurrentManager = {
        ...fakeManager,
        sendProgressNotification: async (input: SendProgressInput): Promise<SendProgressResult> => {
          slowSendCalls += 1;
          await slowGate;
          return {
            to: input.to,
            hours: input.hours ?? 10,
            targetUrl: input.targetUrl ?? 'https://prgspin.web.id',
            messageId: 'MSG-CONCURRENT-1',
            delivered: true,
            deliveryMode: 'aero_url',
            receiptStatus: 'delivered',
            publish: {} as SendProgressResult['publish'],
          };
        },
      } as unknown as SessionManager;
      const concurrentServer = createBotHttpServer(concurrentManager);
      await new Promise<void>((resolve) => concurrentServer.listen(0, '127.0.0.1', resolve));
      const concAddr = concurrentServer.address();
      assert.ok(concAddr && typeof concAddr === 'object');
      try {
        const concUrl = `http://127.0.0.1:${concAddr.port}/api/send-progress`;
        const reqBody = JSON.stringify({
          phone: '081234567890',
          hours: 20,
          memberName: 'kuzuroken',
          targetUrl: '{APP_URL}',
          dedupeKey: 'progress-20h-kuzuroken',
        });
        const firstPromise = fetch(concUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-key': 'sec-admin-key-123456' },
          body: reqBody,
        });
        await new Promise((r) => setTimeout(r, 40));
        const secondRes = await fetch(concUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-key': 'sec-admin-key-123456' },
          body: reqBody,
        });
        assert.equal(secondRes.status, 200);
        const secondJson = (await secondRes.json()) as {
          ok: boolean;
          skipped?: boolean;
          reason?: string;
          hours: number;
          targetUrl: string;
        };
        assert.equal(secondJson.ok, true);
        assert.equal(secondJson.skipped, true);
        assert.equal(secondJson.reason, 'duplicate_dedupe_key');
        assert.equal(secondJson.hours, 10);
        assert.equal(secondJson.targetUrl, 'https://prgspin.web.id');

        releaseSlowSend();
        const firstRes = await firstPromise;
        assert.equal(firstRes.status, 200);
        assert.equal(slowSendCalls, 1);

        // 9. PrgWaBot.sendOtp sends fast plain WhatsApp text (deliveryMode: 'text') without aero_copy / viewOnce retries
        const { PrgWaBot } = await import('../src/wa/client');
        const botInstance = new PrgWaBot(fakeManager.config, { ownsStore: false });
        const sentRawPayloads: Array<{ to: string; payload: unknown }> = [];
        (botInstance as unknown as Record<string, unknown>).client = {
          getState: () => ({ connected: true, registered: true, hasQr: false }),
          getCredentials: () => ({ meJid: '6281200000000@s.whatsapp.net' }),
          message: {
            send: async (to: string, payload: unknown) => {
              sentRawPayloads.push({ to, payload });
              setTimeout(() => {
                (botInstance as unknown as { deliveryWaiters: Map<string, (s: string) => void> })
                  .deliveryWaiters.get('MSG-FAST-TEXT')?.('delivered');
              }, 20);
              return { id: 'MSG-FAST-TEXT', ack: { error: 0 } };
            },
          },
        };
        const t0 = Date.now();
        const fastRes = await botInstance.sendOtp({
          to: '081234567890',
          code: '654321',
          mode: 'text',
          ttlMinutes: 5,
        });
        const elapsedMs = Date.now() - t0;
        assert.equal(fastRes.delivered, true);
        assert.equal(fastRes.deliveryMode, 'text');
        assert.equal(fastRes.receiptStatus, 'delivered');
        assert.equal(fastRes.mode, 'text');
        assert.equal(botInstance.verifyOtp('081234567890', '654321').valid, true);
        assert.equal(sentRawPayloads.length, 1);
        assert.equal(typeof sentRawPayloads[0]?.payload, 'string');
        assert.ok(String(sentRawPayloads[0]?.payload).includes('*654321*'));
        assert.ok(elapsedMs < 1500, `Expected fast OTP send <1500ms, got ${elapsedMs}ms`);
      } finally {
        await new Promise<void>((resolve) => concurrentServer.close(() => resolve()));
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});
