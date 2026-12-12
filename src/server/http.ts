import { existsSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import {
  ApiKeyStore,
  isChatAllowedByKey,
  isSessionAllowedByKey,
  type ApiKeyRole,
  type StoredApiKey,
} from '../wa/api-keys';
import type { ChatListFilter, ChatScope } from '../wa/client';
import { normalizePhoneToJid } from '../wa/jid';
import { isLocalhostUrl, resolvePublicPrgSpinUrl, type VerificationSendMode } from '../wa/otp';
import type { SessionManager } from '../wa/session-manager';
import { renderDashboardHtml } from './dashboard';
import {
  HTML_CSP_HEADER,
  MAX_JSON_BODY_BYTES,
  RequestSecurityLimiter,
  SECURITY_HEADERS,
  TEXT_FIELD_LIMITS,
  redactSensitiveText,
  resolveCorsHeaders,
  sanitizeBoundedText,
  validateAllowedHttpUrl,
  validateOtpInput,
  validateTokenInput,
} from './security';

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function parseSendMode(raw: unknown, fallback: VerificationSendMode = 'otp'): VerificationSendMode {
  if (typeof raw !== 'string') return fallback;
  const v = raw.trim().toLowerCase();
  if (v === 'activation' || v === 'aktivasi' || v === 'link' || v === 'click') {
    return 'activation';
  }
  if (v === 'otp' || v === 'code') {
    return 'otp';
  }
  return fallback;
}

function resolveRequestOrigin(req: IncomingMessage, fallbackPort: number): string {
  const protoHeader = req.headers['x-forwarded-proto'];
  const proto = typeof protoHeader === 'string' && protoHeader.trim() ? protoHeader.split(',')[0].trim() : 'http';
  const host = req.headers.host?.trim();
  if (host) return `${proto}://${host}`;
  return `http://localhost:${fallbackPort}`;
}

function renderActivationResultHtml(botName: string, valid: boolean, phone?: string, reason?: string): string {
  const title = valid ? 'Akun Berhasil Diverifikasi' : 'Tautan Aktivasi Tidak Valid';
  const badge = valid ? 'VERIFIKASI SUKSES' : 'KEDALUWARSA / TIDAK VALID';
  const desc = valid
    ? `Nomor WhatsApp <strong>${escapeHtml(phone || '-')}</strong> telah terverifikasi secara otomatis.`
    : reason === 'expired'
      ? 'Tautan aktivasi sudah kedaluwarsa (lebih dari 5 menit). Silakan minta tautan baru di halaman PRG SPIN.'
      : 'Tautan aktivasi tidak ditemukan atau sudah pernah dipakai.';
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <link rel="icon" type="image/png" href="/favicon.png" />
  <title>${escapeHtml(title)} • ${escapeHtml(botName)}</title>
  <style>
    body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center; padding:20px; background:#ffffff; color:#111111; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; }
    .card { width:100%; max-width:420px; border:1.5px solid #111111; border-radius:22px; padding:28px 24px; text-align:center; box-shadow:0 18px 46px rgba(0,0,0,0.08); }
    .badge { display:inline-block; padding:5px 12px; border-radius:999px; font-size:0.74rem; font-weight:800; letter-spacing:0.04em; background:${valid ? '#111111' : '#b91c1c'}; color:#ffffff; margin-bottom:14px; }
    h1 { margin:0 0 10px; font-size:1.35rem; font-weight:800; }
    p { margin:0; color:#52525b; font-size:0.94rem; line-height:1.55; }
    .foot { margin-top:20px; padding-top:14px; border-top:1px solid #e4e4e7; font-size:0.78rem; color:#71717a; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${badge}</div>
    <h1>${escapeHtml(title)}</h1>
    <p>${desc}</p>
    <div class="foot">${escapeHtml(botName)} • Verifikasi Otomatis</div>
  </div>
</body>
</html>`;
}

function renderCopyOtpHtml(botName: string, code: string, redirect?: string): string {
  const safeCode = escapeHtml(code);
  const safeBot = escapeHtml(botName);
  const hasCode = Boolean(code);
  const redirectJson = redirect ? JSON.stringify(redirect) : 'null';
  const codeJson = JSON.stringify(code);
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <link rel="icon" type="image/png" href="/favicon.png" />
  <title>Salin Kode OTP • ${safeBot}</title>
  <style>
    body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center; padding:20px; background:#ffffff; color:#111111; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; }
    .card { width:100%; max-width:420px; border:1.5px solid #111111; border-radius:22px; padding:28px 24px; text-align:center; box-shadow:0 18px 46px rgba(0,0,0,0.08); }
    .badge { display:inline-block; padding:5px 12px; border-radius:999px; font-size:0.74rem; font-weight:800; letter-spacing:0.04em; background:#111111; color:#ffffff; margin-bottom:14px; }
    .code { font-size:2rem; font-weight:900; letter-spacing:0.22em; margin:14px 0; padding:12px 16px; border:1.5px dashed #111111; border-radius:14px; background:#fafafa; }
    .btn { width:100%; border:none; border-radius:999px; padding:12px 18px; font-size:0.95rem; font-weight:800; background:#111111; color:#ffffff; cursor:pointer; }
    p { margin:8px 0 0; color:#52525b; font-size:0.9rem; line-height:1.5; }
    .foot { margin-top:18px; padding-top:14px; border-top:1px solid #e4e4e7; font-size:0.78rem; color:#71717a; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${hasCode ? 'KODE OTP SIAP DISALIN' : 'KODE TIDAK DITEMUKAN'}</div>
    <div class="code" id="otpCodeText">${safeCode || '------'}</div>
    <button class="btn" id="copyBtn" onclick="copyOtpNow()">Salin Kode</button>
    <p id="copyNote">${hasCode ? 'Menyalin kode OTP ke clipboard secara otomatis...' : 'Buka tautan dari pesan WhatsApp OTP yang valid.'}</p>
    <div class="foot">${safeBot}</div>
  </div>
  <script>
    const otpVal = ${codeJson};
    const nextUrl = ${redirectJson};
    async function copyOtpNow() {
      if (!otpVal) return;
      try {
        await navigator.clipboard.writeText(otpVal);
        document.getElementById('copyBtn').textContent = 'Kode Tersalin (' + otpVal + ')';
        document.getElementById('copyNote').textContent = 'Silakan kembali ke tab PRG SPIN lalu tekan Tempel.';
      } catch {
        const ta = document.createElement('textarea');
        ta.value = otpVal;
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch {}
        ta.remove();
        document.getElementById('copyBtn').textContent = 'Kode Tersalin (' + otpVal + ')';
      }
      if (nextUrl) {
        setTimeout(() => { window.location.href = nextUrl; }, 350);
      }
    }
    if (otpVal) { copyOtpNow(); }
  </script>
</body>
</html>`;
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  payload: unknown,
  corsHeaders: Record<string, string> = {},
  extraHeaders: Record<string, string> = {}
): void {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    ...SECURITY_HEADERS,
    ...corsHeaders,
    ...extraHeaders,
  });
  res.end(body);
}

function sendHtml(
  res: ServerResponse,
  statusCode: number,
  html: string,
  corsHeaders: Record<string, string> = {}
): void {
  res.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': HTML_CSP_HEADER,
    ...SECURITY_HEADERS,
    ...corsHeaders,
  });
  res.end(html);
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const rawLen = req.headers['content-length'];
  if (typeof rawLen === 'string') {
    const parsedLen = Number.parseInt(rawLen, 10);
    if (Number.isFinite(parsedLen) && parsedLen > MAX_JSON_BODY_BYTES) {
      throw new Error('PayloadTooLarge: Ukuran body request melebihi batas maksimal 64KB.');
    }
  }

  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_JSON_BODY_BYTES) {
      throw new Error('PayloadTooLarge: Ukuran body request melebihi batas maksimal 64KB.');
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    return {};
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Body JSON tidak valid.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Body JSON harus berupa object.');
  }
  return parsed as Record<string, unknown>;
}

function isLoopbackRequest(req: IncomingMessage): boolean {
  if (req.headers['x-forwarded-for']) return false;
  const addr = req.socket.remoteAddress ?? '';
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function extractCandidateApiKey(req: IncomingMessage, url?: URL, allowQueryKey = false): string {
  const headerKey = req.headers['x-api-key'];
  const authHeader = req.headers.authorization;
  if (typeof headerKey === 'string') {
    return headerKey.trim();
  }
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (allowQueryKey && url) {
    const q = url.searchParams.get('api_key') ?? url.searchParams.get('key');
    if (q) return q.trim();
  }
  return '';
}

function assertRole(record: StoredApiKey | undefined, allowed: readonly ApiKeyRole[]): void {
  if (!record) return;
  if (!allowed.includes(record.role)) {
    throw new Error(`Forbidden: Peran "${record.role}" tidak diizinkan untuk aksi ini.`);
  }
}

function resolveAllowedSession(
  manager: SessionManager,
  record: StoredApiKey | undefined,
  requestedSession?: string
): string | undefined {
  if (!record || record.sessions.length === 0) {
    return requestedSession;
  }
  const sessions = manager.listSessions();
  if (requestedSession?.trim()) {
    const reqLower = requestedSession.trim().toLowerCase();
    const match = sessions.find(
      (s) => s.sessionId.toLowerCase() === reqLower || s.sessionName.toLowerCase() === reqLower
    );
    const allowed = match
      ? isSessionAllowedByKey(record, match.sessionId, match.sessionName)
      : isSessionAllowedByKey(record, requestedSession.trim());
    if (!allowed) {
      throw new Error(`Forbidden: Kunci API ini tidak memiliki akses ke sesi "${requestedSession}".`);
    }
    return requestedSession;
  }
  const preferred =
    sessions.find((s) => s.connected && isSessionAllowedByKey(record, s.sessionId, s.sessionName)) ??
    sessions.find((s) => isSessionAllowedByKey(record, s.sessionId, s.sessionName));
  if (!preferred) {
    throw new Error('Forbidden: Tidak ada sesi aktif yang diizinkan untuk kunci API ini.');
  }
  return preferred.sessionId;
}

function assertChatAllowed(
  manager: SessionManager,
  record: StoredApiKey | undefined,
  target: string
): void {
  if (!isChatAllowedByKey(record, target, manager.config.defaultCountryCode)) {
    throw new Error('Forbidden: Kunci API ini dibatasi dan tidak memiliki akses ke obrolan tujuan.');
  }
}

function parseStringArray(val: unknown): string[] | undefined {
  if (val === undefined) return undefined;
  if (Array.isArray(val)) {
    return val.filter((item): item is string => typeof item === 'string').map((s) => s.trim()).filter(Boolean);
  }
  if (typeof val === 'string') {
    return val
      .split(/[\r\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return undefined;
}

function parseExpiresAt(val: unknown): number | null | undefined {
  if (val === undefined) return undefined;
  if (val === null || val === '') return null;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const asNum = Number(trimmed);
    if (Number.isFinite(asNum) && asNum > 0) return asNum;
    const parsedDate = Date.parse(trimmed);
    if (!Number.isNaN(parsedDate)) return parsedDate;
    throw new Error('Format tanggal kedaluwarsa tidak valid.');
  }
  return undefined;
}

function pickString(obj: Record<string, unknown>, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim() !== '') {
      return val.trim();
    }
    if (typeof val === 'number' && Number.isFinite(val)) {
      return String(val);
    }
  }
  return undefined;
}

function pickPositiveNumber(obj: Record<string, unknown>, ...keys: string[]): number | undefined {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      return val;
    }
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = Number(val);
      if (Number.isFinite(parsed) && parsed > 0) {
        return parsed;
      }
    }
  }
  return undefined;
}

function parseChatFilter(raw: string | null): ChatListFilter {
  if (raw === 'unread' || raw === 'direct' || raw === 'group') {
    return raw;
  }
  return 'all';
}

function parseChatScope(raw: string | null): ChatScope {
  return raw === 'channels' ? 'channels' : 'chats';
}

function loadAssetBuffer(fileName: string): Buffer | null {
  const candidates = [
    resolve(process.cwd(), 'assets', fileName),
    resolve(__dirname, '..', '..', 'assets', fileName),
  ];
  for (const path of candidates) {
    if (existsSync(path)) {
      return readFileSync(path);
    }
  }
  return null;
}

export interface HttpServerOptions {
  readonly disableRateLimit?: boolean;
}

export function createBotHttpServer(manager: SessionManager, options: HttpServerOptions = {}): Server {
  const apiKeys =
    manager.apiKeys ??
    new ApiKeyStore(manager.config.dbPath, manager.config.apiKey, false, manager.config.extraApiKeys ?? []);
  const dashboardHtml = renderDashboardHtml(manager.config.botName, apiKeys.hasAnyConfiguredKeys());
  const logoPng = loadAssetBuffer('prg-logo.png');
  const faviconPng = loadAssetBuffer('prg-favicon.png') ?? logoPng;
  const allowedOrigins = manager.config.allowedOrigins ?? [];
  const inFlightDedupeKeys = new Set<string>();
  const secCfg = manager.config.security;
  const limiter = new RequestSecurityLimiter({
    enabled: !options.disableRateLimit,
    ipMaxRequests: secCfg?.ipMaxPerMinute ?? 60,
    phoneCooldownMs: secCfg?.otpCooldownMs ?? 30_000,
    phoneMaxRequests: secCfg?.otpMaxPerPhone ?? 5,
    phoneWindowMs: secCfg?.otpWindowMs ?? 300_000,
  });

  return createServer(async (req, res) => {
    const method = (req.method ?? 'GET').toUpperCase();
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const pathname = url.pathname;
    const clientIp = req.socket.remoteAddress ?? '';
    const cors = resolveCorsHeaders(req.headers.origin, req.headers.host, allowedOrigins);

    if (method === 'OPTIONS') {
      if (!cors.originAllowed) {
        sendJson(res, 403, { ok: false, error: 'Origin tidak diizinkan oleh kebijakan CORS.' }, cors.headers);
        return;
      }
      res.writeHead(204, {
        ...SECURITY_HEADERS,
        ...cors.headers,
      });
      res.end();
      return;
    }

    try {
      if (method === 'GET' && pathname === '/') {
        sendHtml(res, 200, dashboardHtml, cors.headers);
        return;
      }

      if (method === 'GET' && (pathname === '/favicon.png' || pathname === '/favicon.ico')) {
        if (faviconPng) {
          res.writeHead(200, {
            'Content-Type': 'image/png',
            'Cache-Control': 'public, max-age=3600',
            ...SECURITY_HEADERS,
          });
          res.end(faviconPng);
          return;
        }
        res.writeHead(404, SECURITY_HEADERS);
        res.end();
        return;
      }

      if (method === 'GET' && pathname === '/assets/prg-logo.png') {
        if (logoPng) {
          res.writeHead(200, {
            'Content-Type': 'image/png',
            'Cache-Control': 'public, max-age=3600',
            ...SECURITY_HEADERS,
          });
          res.end(logoPng);
          return;
        }
        res.writeHead(404, SECURITY_HEADERS);
        res.end();
        return;
      }

      if (method === 'GET' && pathname === '/activate') {
        const verifyGate = limiter.checkVerifyAllowed(clientIp);
        if (!verifyGate.allowed) {
          sendHtml(
            res,
            429,
            renderActivationResultHtml(manager.config.botName, false, undefined, 'expired'),
            cors.headers
          );
          return;
        }
        const token = url.searchParams.get('token')?.trim() ?? '';
        const sessionParam = url.searchParams.get('session')?.trim() || undefined;
        let validToken = false;
        try {
          validToken = Boolean(validateTokenInput(token));
        } catch {
          validToken = false;
        }
        if (!token || !validToken) {
          limiter.recordVerifyFailure(clientIp);
          sendHtml(
            res,
            400,
            renderActivationResultHtml(manager.config.botName, false, undefined, 'not_found'),
            cors.headers
          );
          return;
        }
        const verified = manager.verifyActivationToken(token, sessionParam);
        if (!verified.valid) {
          limiter.recordVerifyFailure(clientIp);
        } else {
          limiter.clearVerifyFailures(clientIp);
        }
        if (verified.valid && verified.redirectUrl) {
          try {
            const safeBase = validateAllowedHttpUrl(verified.redirectUrl, 'redirectUrl', allowedOrigins);
            if (safeBase) {
              const target = new URL(safeBase);
              target.searchParams.set('verified', '1');
              target.searchParams.set('token', token);
              if (verified.phone) target.searchParams.set('phone', verified.phone);
              res.writeHead(302, { Location: target.toString(), ...SECURITY_HEADERS });
              res.end();
              return;
            }
          } catch {
            // fallback to built-in confirmation page if redirectUrl is not allowed or malformed
          }
        }
        sendHtml(
          res,
          verified.valid ? 200 : 400,
          renderActivationResultHtml(manager.config.botName, verified.valid, verified.phone, verified.reason),
          cors.headers
        );
        return;
      }

      if (method === 'GET' && pathname === '/copy-otp') {
        const codeParam = (url.searchParams.get('code') ?? '').replace(/[^A-Za-z0-9]/g, '').slice(0, 12);
        const redirectParam = url.searchParams.get('redirect')?.trim();
        let safeRedirect: string | undefined;
        try {
          safeRedirect = validateAllowedHttpUrl(redirectParam, 'redirect', allowedOrigins);
        } catch {
          safeRedirect = undefined;
        }
        sendHtml(
          res,
          codeParam ? 200 : 400,
          renderCopyOtpHtml(manager.config.botName, codeParam, safeRedirect),
          cors.headers
        );
        return;
      }

      if (method === 'GET' && (pathname === '/api/status' || pathname === '/health')) {
        const sessionParam = url.searchParams.get('session') ?? undefined;
        sendJson(res, 200, { ok: true, ...manager.getStatusSnapshot(sessionParam) }, cors.headers);
        return;
      }

      // Loopback-only endpoint so local dashboard user can inspect/copy active admin API key
      if (method === 'GET' && pathname === '/api/local-credentials') {
        if (!isLoopbackRequest(req)) {
          sendJson(
            res,
            403,
            {
              ok: false,
              error: 'Endpoint ini hanya dapat diakses dari localhost.',
            },
            cors.headers
          );
          return;
        }
        sendJson(
          res,
          200,
          {
            ok: true,
            apiKey: apiKeys.getPrimaryAdminKey() || manager.config.apiKey,
          },
          cors.headers
        );
        return;
      }

      const isEventsStream = method === 'GET' && pathname === '/api/events';
      const authResult = apiKeys.authenticate(
        extractCandidateApiKey(req, url, isEventsStream),
        clientIp
      );
      if (!authResult.ok) {
        sendJson(res, authResult.statusCode ?? 401, { ok: false, error: authResult.error }, cors.headers);
        return;
      }
      const authKey = authResult.record;

      const ipRate = limiter.checkIp(clientIp);
      if (!ipRate.allowed) {
        sendJson(
          res,
          429,
          { ok: false, error: ipRate.error },
          cors.headers,
          { 'Retry-After': String(ipRate.retryAfterSec) }
        );
        return;
      }

      // Real-time Server-Sent Events stream for Obrolan
      if (isEventsStream) {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          ...SECURITY_HEADERS,
          ...cors.headers,
        });
        res.write('event: connected\ndata: {"ok":true}\n\n');

        const unsubscribe = manager.onChatUpdate?.((evt) => {
          const sess = manager.listSessions().find((s) => s.sessionId === evt.sessionId);
          if (!isSessionAllowedByKey(authKey, evt.sessionId, sess?.sessionName)) return;
          if (
            evt.threadJid !== '*' &&
            !isChatAllowedByKey(authKey, evt.threadJid, manager.config.defaultCountryCode)
          ) {
            return;
          }
          res.write(`event: chat_update\ndata: ${JSON.stringify(evt)}\n\n`);
        });

        const pingTimer = setInterval(() => {
          try {
            res.write(': ping\n\n');
          } catch {
            // ignore broken pipe
          }
        }, 20_000);

        req.on('close', () => {
          clearInterval(pingTimer);
          unsubscribe?.();
        });
        return;
      }

      // API Key Management Endpoints (Admin only)
      if (method === 'GET' && pathname === '/api/keys') {
        assertRole(authKey, ['admin']);
        sendJson(res, 200, { ok: true, keys: apiKeys.listPublic() });
        return;
      }

      if (method === 'POST' && pathname === '/api/keys') {
        assertRole(authKey, ['admin']);
        const body = await readJsonBody(req);
        const created = apiKeys.create({
          name: pickString(body, 'name'),
          role: (pickString(body, 'role') as ApiKeyRole | undefined) ?? 'operator',
          sessions: parseStringArray(body.sessions),
          allowedIps: parseStringArray(body.allowedIps),
          allowedChats: parseStringArray(body.allowedChats),
          expiresAt: parseExpiresAt(body.expiresAt),
        });
        sendJson(res, 200, { ok: true, key: created.view, rawKey: created.key });
        return;
      }

      const keyRotateMatch = pathname.match(/^\/api\/keys\/([^/]+)\/rotate$/);
      if (method === 'POST' && keyRotateMatch) {
        assertRole(authKey, ['admin']);
        const keyId = decodeURIComponent(keyRotateMatch[1] ?? '');
        const rotated = apiKeys.rotate(keyId);
        sendJson(res, 200, { ok: true, key: rotated.view, rawKey: rotated.key });
        return;
      }

      const keyIdMatch = pathname.match(/^\/api\/keys\/([^/]+)$/);
      if ((method === 'PUT' || method === 'PATCH') && keyIdMatch) {
        assertRole(authKey, ['admin']);
        const keyId = decodeURIComponent(keyIdMatch[1] ?? '');
        const body = await readJsonBody(req);
        const updated = apiKeys.update(keyId, {
          name: body.name !== undefined ? pickString(body, 'name') ?? '' : undefined,
          role: body.role !== undefined ? (pickString(body, 'role') as ApiKeyRole) : undefined,
          sessions: parseStringArray(body.sessions),
          allowedIps: parseStringArray(body.allowedIps),
          allowedChats: parseStringArray(body.allowedChats),
          expiresAt: parseExpiresAt(body.expiresAt),
        });
        sendJson(res, 200, { ok: true, key: updated });
        return;
      }

      if (method === 'DELETE' && keyIdMatch) {
        assertRole(authKey, ['admin']);
        const keyId = decodeURIComponent(keyIdMatch[1] ?? '');
        apiKeys.delete(keyId);
        sendJson(res, 200, { ok: true, message: 'Kunci API berhasil dihapus.' });
        return;
      }

      // Session Management Endpoints
      if (method === 'GET' && pathname === '/api/sessions') {
        const visibleSessions = manager
          .listSessions()
          .filter((s) => isSessionAllowedByKey(authKey, s.sessionId, s.sessionName));
        sendJson(res, 200, { ok: true, sessions: visibleSessions });
        return;
      }

      if (method === 'POST' && pathname === '/api/sessions') {
        assertRole(authKey, ['admin']);
        const body = await readJsonBody(req);
        const name = pickString(body, 'name', 'sessionName', 'id');
        if (!name) {
          sendJson(res, 400, { ok: false, error: 'Field "name" (nama sesi) wajib diisi.' });
          return;
        }
        const rawMode = (pickString(body, 'mode', 'method') ?? 'qr').toLowerCase();
        const mode = rawMode === 'pairing' ? 'pairing' : 'qr';
        const session = await manager.createSession({
          name,
          mode,
          phone: pickString(body, 'phone', 'number'),
          customCode: pickString(body, 'customCode', 'custom_code', 'pairingCode') ?? manager.config.pairingCode,
        });
        sendJson(res, 200, { ok: true, session });
        return;
      }

      const sessionActionMatch = pathname.match(/^\/api\/sessions\/([^/]+)\/(start|stop|logout|delete|qr|pairing-code)$/);
      if (method === 'POST' && sessionActionMatch) {
        const sessionId = decodeURIComponent(sessionActionMatch[1] ?? '');
        const action = sessionActionMatch[2];
        if (action === 'logout' || action === 'delete') {
          assertRole(authKey, ['admin']);
        } else {
          assertRole(authKey, ['admin', 'operator']);
        }
        resolveAllowedSession(manager, authKey, sessionId);
        if (action === 'start') {
          const session = await manager.startSession(sessionId);
          sendJson(res, 200, { ok: true, session });
          return;
        }
        if (action === 'stop') {
          const session = await manager.stopSession(sessionId);
          sendJson(res, 200, { ok: true, session });
          return;
        }
        if (action === 'logout') {
          await manager.logoutSession(sessionId);
          sendJson(res, 200, { ok: true, message: 'Tautan sesi berhasil diputuskan.' });
          return;
        }
        if (action === 'delete') {
          await manager.deleteSession(sessionId);
          sendJson(res, 200, { ok: true, message: 'Sesi berhasil dihapus.' });
          return;
        }
        if (action === 'qr') {
          const body = await readJsonBody(req);
          const result = await manager.startQrForSession(sessionId, pickString(body, 'phone', 'number'));
          sendJson(res, 200, { ok: true, ...result });
          return;
        }
        if (action === 'pairing-code') {
          const body = await readJsonBody(req);
          const phone = pickString(body, 'phone', 'number', 'to');
          if (!phone) {
            sendJson(res, 400, { ok: false, error: 'Field "phone" wajib diisi.' });
            return;
          }
          const customCode = pickString(body, 'customCode', 'custom_code', 'pairingCode') ?? manager.config.pairingCode;
          const result = await manager.requestPairingCode(phone, customCode, sessionId);
          sendJson(res, 200, { ok: true, ...result });
          return;
        }
      }

      const sessionDeleteMatch = pathname.match(/^\/api\/sessions\/([^/]+)$/);
      if (method === 'DELETE' && sessionDeleteMatch) {
        assertRole(authKey, ['admin']);
        const sessionId = decodeURIComponent(sessionDeleteMatch[1] ?? '');
        resolveAllowedSession(manager, authKey, sessionId);
        await manager.deleteSession(sessionId);
        sendJson(res, 200, { ok: true, message: 'Sesi berhasil dihapus.' });
        return;
      }

      // Chat / Obrolan Endpoints
      if (method === 'GET' && pathname === '/api/chats') {
        const sessionParam = resolveAllowedSession(manager, authKey, url.searchParams.get('session') ?? undefined);
        const limitParam = Number.parseInt(url.searchParams.get('limit') ?? '80', 10);
        const limit = Number.isFinite(limitParam) && limitParam > 0 ? limitParam : 80;
        const search = url.searchParams.get('q') ?? undefined;
        const filter = parseChatFilter(url.searchParams.get('filter'));
        const scope = parseChatScope(url.searchParams.get('scope'));
        const result = await manager.listChats(sessionParam, limit, search, filter, scope);
        const visibleChats = result.chats.filter(
          (c) =>
            isChatAllowedByKey(authKey, c.jid, manager.config.defaultCountryCode) ||
            isChatAllowedByKey(authKey, c.number, manager.config.defaultCountryCode)
        );
        sendJson(res, 200, { ok: true, sessionId: result.sessionId, total: visibleChats.length, chats: visibleChats });
        return;
      }

      if (method === 'POST' && pathname === '/api/avatars') {
        const body = await readJsonBody(req);
        const sessionId = resolveAllowedSession(manager, authKey, pickString(body, 'session', 'sessionId'));
        const rawJids = Array.isArray(body.jids)
          ? body.jids.filter((item): item is string => typeof item === 'string' && item.trim() !== '')
          : [];
        const avatars = await manager.getBatchAvatars(rawJids, sessionId);
        sendJson(res, 200, { ok: true, avatars });
        return;
      }

      const chatProfileMatch = pathname.match(/^\/api\/chats\/([^/]+)\/profile$/);
      if (method === 'GET' && chatProfileMatch) {
        const sessionParam = resolveAllowedSession(manager, authKey, url.searchParams.get('session') ?? undefined);
        const targetJid = decodeURIComponent(chatProfileMatch[1] ?? '');
        assertChatAllowed(manager, authKey, targetJid);
        const profile = await manager.getChatProfile(targetJid, sessionParam);
        sendJson(res, 200, { ok: true, profile });
        return;
      }

      const chatMsgMatch = pathname.match(/^\/api\/chats\/([^/]+)\/messages$/);
      if (method === 'GET' && chatMsgMatch) {
        const sessionParam = resolveAllowedSession(manager, authKey, url.searchParams.get('session') ?? undefined);
        const targetJid = decodeURIComponent(chatMsgMatch[1] ?? '');
        assertChatAllowed(manager, authKey, targetJid);
        const limitParam = Number.parseInt(url.searchParams.get('limit') ?? '50', 10);
        const limit = Number.isFinite(limitParam) && limitParam > 0 ? limitParam : 50;
        const messages = await manager.getChatMessages(targetJid, sessionParam, limit);
        sendJson(res, 200, { ok: true, jid: targetJid, messages });
        return;
      }

      if (method === 'POST' && pathname === '/api/reconnect') {
        assertRole(authKey, ['admin', 'operator']);
        const body = await readJsonBody(req);
        const sessionId = resolveAllowedSession(manager, authKey, pickString(body, 'session', 'sessionId'));
        const target = manager.getSession(sessionId);
        await target.reconnectNow();
        sendJson(res, 200, { ok: true, message: 'Mencoba menghubungkan ulang...' });
        return;
      }

      if (method === 'POST' && pathname === '/api/start-qr') {
        assertRole(authKey, ['admin', 'operator']);
        const body = await readJsonBody(req);
        const phone = pickString(body, 'phone', 'number', 'to');
        const requestedSession = pickString(body, 'session', 'sessionId');
        const sessionId = requestedSession ? resolveAllowedSession(manager, authKey, requestedSession) : undefined;
        if (sessionId) {
          const result = await manager.startQrForSession(sessionId, phone);
          sendJson(res, 200, { ok: true, ...result });
          return;
        }
        const sessions = manager.listSessions();
        if (sessions.length === 0) {
          const created = await manager.createSession({
            name: pickString(body, 'name') ?? 'prgbot',
            mode: 'qr',
            phone,
          });
          sendJson(res, 200, { ok: true, sessionId: created.sessionId, phone: phone ?? null, qrDataUrl: created.qrDataUrl });
          return;
        }
        const result = await manager.getSession().startQrSession(phone);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (method === 'POST' && pathname === '/api/pairing-code') {
        assertRole(authKey, ['admin', 'operator']);
        const body = await readJsonBody(req);
        const phone = pickString(body, 'phone', 'number', 'to');
        if (!phone) {
          sendJson(res, 400, { ok: false, error: 'Field "phone" wajib diisi.' });
          return;
        }
        const sessionId = resolveAllowedSession(manager, authKey, pickString(body, 'session', 'sessionId'));
        const customCode = pickString(body, 'customCode', 'custom_code', 'pairingCode') ?? manager.config.pairingCode;
        const result = await manager.requestPairingCode(phone, customCode, sessionId);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (
        method === 'POST' &&
        (pathname === '/api/send-progress' || pathname === '/api/notify-progress')
      ) {
        assertRole(authKey, ['admin', 'operator']);
        const body = await readJsonBody(req);
        const to = pickString(body, 'phone', 'to', 'number', 'target');
        if (!to) {
          sendJson(res, 400, { ok: false, error: 'Field "phone" atau "to" wajib diisi.' }, cors.headers);
          return;
        }
        const normalizedJid = normalizePhoneToJid(to, manager.config.defaultCountryCode);
        assertChatAllowed(manager, authKey, to);
        const sessionId = resolveAllowedSession(manager, authKey, pickString(body, 'session', 'sessionId'));
        const rawTargetUrl = pickString(body, 'targetUrl', 'websiteUrl', 'url', 'redirectUrl');
        const publicBaseUrl = resolvePublicPrgSpinUrl(
          undefined,
          manager.config.publicPrgSpinUrl || manager.config.appUrl || 'https://prgspin.web.id'
        );
        const targetUrl =
          !rawTargetUrl || isLocalhostUrl(rawTargetUrl)
            ? publicBaseUrl
            : validateAllowedHttpUrl(rawTargetUrl, 'targetUrl', allowedOrigins)!;
        const dedupeKey = sanitizeBoundedText(
          pickString(body, 'dedupeKey', 'milestoneKey', 'idempotencyKey'),
          'dedupeKey',
          TEXT_FIELD_LIMITS.dedupeKey
        );
        const rawHours = pickPositiveNumber(body, 'hours', 'progressHours', 'targetHours', 'jam') ?? 10;
        const cycleHours = Math.min(10, Math.round(rawHours * 10) / 10);
        const inFlightScopeKey = dedupeKey ? `${sessionId ?? 'default'}:${dedupeKey}` : '';
        if (inFlightScopeKey && inFlightDedupeKeys.has(inFlightScopeKey)) {
          sendJson(
            res,
            200,
            {
              ok: true,
              skipped: true,
              skippedDuplicate: true,
              reason: 'duplicate_dedupe_key',
              botName: manager.config.botName,
              mode: 'progress',
              to: normalizedJid,
              hours: cycleHours,
              targetUrl,
            },
            cors.headers
          );
          return;
        }
        if (inFlightScopeKey) {
          inFlightDedupeKeys.add(inFlightScopeKey);
        }
        try {
          const result = await manager.sendProgressNotification(
            {
              to: normalizedJid,
              memberName: sanitizeBoundedText(pickString(body, 'memberName', 'name', 'username', 'nama'), 'memberName', TEXT_FIELD_LIMITS.memberName),
              hours: cycleHours,
              rewardText: sanitizeBoundedText(pickString(body, 'rewardText', 'reward', 'bonus'), 'rewardText', TEXT_FIELD_LIMITS.rewardText),
              targetUrl,
              header: sanitizeBoundedText(pickString(body, 'header', 'title'), 'header', TEXT_FIELD_LIMITS.header),
              body: sanitizeBoundedText(pickString(body, 'body', 'message', 'text'), 'body', TEXT_FIELD_LIMITS.body),
              footer: sanitizeBoundedText(pickString(body, 'footer'), 'footer', TEXT_FIELD_LIMITS.footer),
              buttonText: sanitizeBoundedText(pickString(body, 'buttonText', 'button_text', 'urlButtonText', 'label'), 'buttonText', TEXT_FIELD_LIMITS.buttonText),
              allowLinkFallback: body.allowLinkFallback !== false,
              dedupeKey,
            },
            sessionId
          );
          if (result.skipped || result.skippedDuplicate) {
            sendJson(
              res,
              200,
              {
                ok: true,
                skipped: true,
                skippedDuplicate: true,
                reason: result.reason ?? 'duplicate_dedupe_key',
                botName: manager.config.botName,
                mode: 'progress',
                to: result.to,
                hours: result.hours,
                targetUrl: result.targetUrl,
                messageId: result.messageId,
                delivered: result.delivered,
              },
              cors.headers
            );
            return;
          }
          sendJson(
            res,
            200,
            {
              ok: true,
              skipped: false,
              botName: manager.config.botName,
              mode: 'progress',
              to: result.to,
              hours: result.hours,
              targetUrl: result.targetUrl,
              messageId: result.messageId,
              delivered: result.delivered,
              deliveryMode: result.deliveryMode,
              receiptStatus: result.receiptStatus,
              attempts: result.attempts ?? [],
              skippedDuplicate: false,
            },
            cors.headers
          );
          return;
        } finally {
          if (inFlightScopeKey) {
            inFlightDedupeKeys.delete(inFlightScopeKey);
          }
        }
      }

      if (method === 'POST' && (pathname === '/api/send-otp' || pathname === '/api/send-activation')) {
        assertRole(authKey, ['admin', 'operator']);
        const body = await readJsonBody(req);
        const to = pickString(body, 'phone', 'to', 'number', 'target');
        if (!to) {
          sendJson(res, 400, { ok: false, error: 'Field "phone" atau "to" wajib diisi.' }, cors.headers);
          return;
        }
        const normalizedJid = normalizePhoneToJid(to, manager.config.defaultCountryCode);
        assertChatAllowed(manager, authKey, to);
        const sessionId = resolveAllowedSession(manager, authKey, pickString(body, 'session', 'sessionId'));
        const mode = parseSendMode(
          pickString(body, 'mode', 'type', 'verificationMode'),
          pathname === '/api/send-activation' ? 'activation' : 'otp'
        );
        const defaultAppUrl = resolvePublicPrgSpinUrl(
          undefined,
          manager.config.publicPrgSpinUrl || manager.config.appUrl || 'https://prgspin.web.id'
        );
        const rawActivationUrl = pickString(body, 'activationUrl', 'verifyUrl', 'redirectUrl', 'url');
        const resolvedActivationUrl =
          mode === 'activation' && (!rawActivationUrl || isLocalhostUrl(rawActivationUrl))
            ? undefined
            : validateAllowedHttpUrl(rawActivationUrl, 'activationUrl', allowedOrigins);
        const rawVerifyUrl = pickString(body, 'verifyUrl', 'url', 'redirectUrl');
        const resolvedVerifyUrl =
          mode === 'activation' && (!rawVerifyUrl || isLocalhostUrl(rawVerifyUrl))
            ? undefined
            : validateAllowedHttpUrl(rawVerifyUrl, 'verifyUrl', allowedOrigins);
        const validatedInput = {
          to: normalizedJid,
          code: validateOtpInput(pickString(body, 'code', 'otp')),
          header: sanitizeBoundedText(pickString(body, 'header', 'title'), 'header', TEXT_FIELD_LIMITS.header),
          body: sanitizeBoundedText(pickString(body, 'body', 'message', 'text'), 'body', TEXT_FIELD_LIMITS.body),
          footer: sanitizeBoundedText(pickString(body, 'footer'), 'footer', TEXT_FIELD_LIMITS.footer),
          buttonText: sanitizeBoundedText(pickString(body, 'buttonText', 'button_text', 'label'), 'buttonText', TEXT_FIELD_LIMITS.buttonText),
          rewardText: sanitizeBoundedText(pickString(body, 'rewardText', 'rewardName', 'reward', 'prize', 'hadiah'), 'rewardText', TEXT_FIELD_LIMITS.rewardText),
          ttlMinutes: pickPositiveNumber(body, 'ttlMinutes', 'ttl_minutes', 'expiresInMinutes'),
          mode,
          activationUrl: resolvedActivationUrl,
          verifyUrl: resolvedVerifyUrl,
          urlButtonText: sanitizeBoundedText(pickString(body, 'urlButtonText', 'url_button_text'), 'urlButtonText', TEXT_FIELD_LIMITS.urlButtonText),
          token: validateTokenInput(pickString(body, 'token')),
          origin: defaultAppUrl,
          allowLinkFallback: body.allowLinkFallback === true,
        };
        const phoneRate = limiter.checkPhoneSend(normalizedJid);
        if (!phoneRate.allowed) {
          sendJson(
            res,
            429,
            { ok: false, error: phoneRate.error },
            cors.headers,
            { 'Retry-After': String(phoneRate.retryAfterSec) }
          );
          return;
        }
        const result = await manager.sendOtp(validatedInput, sessionId);

        sendJson(
          res,
          200,
          {
            ok: true,
            botName: manager.config.botName,
            mode: result.mode ?? mode,
            to: result.to,
            code: result.code,
            token: result.token ?? null,
            activationUrl: result.activationUrl ?? null,
            messageId: result.messageId,
            delivered: result.delivered ?? true,
            deliveryMode: result.deliveryMode ?? 'interactive_view_once_bot',
            receiptStatus: result.receiptStatus ?? null,
            attempts: result.attempts ?? [],
          },
          cors.headers
        );
        return;
      }

      if (method === 'POST' && pathname === '/api/otp/request') {
        assertRole(authKey, ['admin', 'operator']);
        const body = await readJsonBody(req);
        const to = pickString(body, 'phone', 'to', 'number');
        if (!to) {
          sendJson(res, 400, { ok: false, error: 'Field "phone" atau "to" wajib diisi.' }, cors.headers);
          return;
        }
        const normalizedJid = normalizePhoneToJid(to, manager.config.defaultCountryCode);
        assertChatAllowed(manager, authKey, to);
        const sessionId = resolveAllowedSession(manager, authKey, pickString(body, 'session', 'sessionId'));
        const mode = parseSendMode(pickString(body, 'mode', 'type', 'verificationMode'), 'otp');
        const defaultAppUrl = resolvePublicPrgSpinUrl(
          undefined,
          manager.config.publicPrgSpinUrl || manager.config.appUrl || 'https://prgspin.web.id'
        );
        const rawActivationUrl = pickString(body, 'activationUrl', 'verifyUrl', 'redirectUrl', 'url');
        const resolvedActivationUrl =
          mode === 'activation' && (!rawActivationUrl || isLocalhostUrl(rawActivationUrl))
            ? undefined
            : validateAllowedHttpUrl(rawActivationUrl, 'activationUrl', allowedOrigins);
        const rawVerifyUrl = pickString(body, 'verifyUrl', 'url', 'redirectUrl');
        const resolvedVerifyUrl =
          mode === 'activation' && (!rawVerifyUrl || isLocalhostUrl(rawVerifyUrl))
            ? undefined
            : validateAllowedHttpUrl(rawVerifyUrl, 'verifyUrl', allowedOrigins);
        const validatedOtpReq = {
          to: normalizedJid,
          header: sanitizeBoundedText(pickString(body, 'header', 'title'), 'header', TEXT_FIELD_LIMITS.header),
          body: sanitizeBoundedText(pickString(body, 'body', 'message', 'text'), 'body', TEXT_FIELD_LIMITS.body),
          footer: sanitizeBoundedText(pickString(body, 'footer'), 'footer', TEXT_FIELD_LIMITS.footer),
          buttonText: sanitizeBoundedText(pickString(body, 'buttonText', 'button_text', 'label'), 'buttonText', TEXT_FIELD_LIMITS.buttonText),
          rewardText: sanitizeBoundedText(pickString(body, 'rewardText', 'rewardName', 'reward', 'prize', 'hadiah'), 'rewardText', TEXT_FIELD_LIMITS.rewardText),
          ttlMinutes: pickPositiveNumber(body, 'ttlMinutes', 'ttl_minutes', 'expiresInMinutes'),
          mode,
          activationUrl: resolvedActivationUrl,
          verifyUrl: resolvedVerifyUrl,
          urlButtonText: sanitizeBoundedText(pickString(body, 'urlButtonText', 'url_button_text'), 'urlButtonText', TEXT_FIELD_LIMITS.urlButtonText),
          token: validateTokenInput(pickString(body, 'token')),
          origin: defaultAppUrl,
          allowLinkFallback: body.allowLinkFallback === true,
        };
        const phoneRate = limiter.checkPhoneSend(normalizedJid);
        if (!phoneRate.allowed) {
          sendJson(
            res,
            429,
            { ok: false, error: phoneRate.error },
            cors.headers,
            { 'Retry-After': String(phoneRate.retryAfterSec) }
          );
          return;
        }
        const result = await manager.requestAndSendOtp(validatedOtpReq, sessionId);

        sendJson(
          res,
          200,
          {
            ok: true,
            botName: manager.config.botName,
            mode: result.mode ?? mode,
            to: result.to,
            token: result.token ?? null,
            activationUrl: result.activationUrl ?? null,
            messageId: result.messageId,
            expiresAt: result.expiresAt,
            delivered: result.delivered ?? true,
            deliveryMode: result.deliveryMode ?? 'interactive_view_once_bot',
            receiptStatus: result.receiptStatus ?? null,
            attempts: result.attempts ?? [],
          },
          cors.headers
        );
        return;
      }

      if ((method === 'GET' || method === 'POST') && pathname === '/api/activation/verify') {
        assertRole(authKey, ['admin', 'operator']);
        const verifyGate = limiter.checkVerifyAllowed(clientIp);
        if (!verifyGate.allowed) {
          sendJson(
            res,
            429,
            { ok: false, error: verifyGate.error },
            cors.headers,
            { 'Retry-After': String(verifyGate.retryAfterSec) }
          );
          return;
        }
        const body = method === 'POST' ? await readJsonBody(req) : {};
        const rawToken = url.searchParams.get('token')?.trim() || pickString(body, 'token') || '';
        const sessionId = url.searchParams.get('session')?.trim() || pickString(body, 'session', 'sessionId');
        if (!rawToken) {
          sendJson(res, 400, { ok: false, error: 'Field "token" wajib diisi.' }, cors.headers);
          return;
        }
        const token = validateTokenInput(rawToken)!;
        const verification = manager.verifyActivationToken(token, sessionId);
        if (!verification.valid) {
          limiter.recordVerifyFailure(clientIp);
        } else {
          limiter.clearVerifyFailures(clientIp);
        }
        sendJson(
          res,
          verification.valid ? 200 : 400,
          {
            ok: verification.valid,
            ...verification,
          },
          cors.headers
        );
        return;
      }

      if (method === 'POST' && pathname === '/api/otp/verify') {
        assertRole(authKey, ['admin', 'operator']);
        const verifyGate = limiter.checkVerifyAllowed(clientIp);
        if (!verifyGate.allowed) {
          sendJson(
            res,
            429,
            { ok: false, error: verifyGate.error },
            cors.headers,
            { 'Retry-After': String(verifyGate.retryAfterSec) }
          );
          return;
        }
        const body = await readJsonBody(req);
        const to = pickString(body, 'phone', 'to', 'number');
        const rawCode = pickString(body, 'code', 'otp');
        if (!to || !rawCode) {
          sendJson(res, 400, { ok: false, error: 'Field "phone" dan "code" wajib diisi.' }, cors.headers);
          return;
        }
        const normalizedJid = normalizePhoneToJid(to, manager.config.defaultCountryCode);
        const code = validateOtpInput(rawCode)!;
        assertChatAllowed(manager, authKey, to);
        const sessionId = resolveAllowedSession(manager, authKey, pickString(body, 'session', 'sessionId'));
        const verification = manager.verifyOtp(normalizedJid, code, sessionId);
        if (!verification.valid) {
          limiter.recordVerifyFailure(clientIp);
        } else {
          limiter.clearVerifyFailures(clientIp);
        }
        sendJson(
          res,
          verification.valid ? 200 : 400,
          {
            ok: verification.valid,
            ...verification,
          },
          cors.headers
        );
        return;
      }

      // Supports both standard `/api/send-text` and OpenWA-style `/api/sendText`
      if (method === 'POST' && (pathname === '/api/send-text' || pathname === '/api/sendText')) {
        assertRole(authKey, ['admin', 'operator']);
        const body = await readJsonBody(req);
        const args =
          body.args && typeof body.args === 'object' && !Array.isArray(body.args)
            ? (body.args as Record<string, unknown>)
            : body;

        const requestedSession = pickString(body, 'session', 'sessionId') ?? pickString(args, 'session', 'sessionId');
        const to = pickString(args, 'to', 'phone', 'number', 'chatId');
        const rawText = pickString(args, 'content', 'text', 'message');
        const rawOtp = pickString(args, 'otp', 'code') ?? pickString(body, 'otp', 'code');

        if (!to) {
          sendJson(res, 400, { ok: false, error: 'Field "to" / "phone" wajib diisi.' }, cors.headers);
          return;
        }
        const normalizedJid = normalizePhoneToJid(to, manager.config.defaultCountryCode);
        assertChatAllowed(manager, authKey, to);
        const sessionId = resolveAllowedSession(manager, authKey, requestedSession);

        if (rawOtp) {
          const otp = validateOtpInput(rawOtp)!;
          const sendOtpPayload = {
            to: normalizedJid,
            code: otp,
            body: sanitizeBoundedText(rawText, 'body', TEXT_FIELD_LIMITS.body),
            header: sanitizeBoundedText(pickString(args, 'header', 'title') ?? pickString(body, 'header', 'title'), 'header', TEXT_FIELD_LIMITS.header),
            footer: sanitizeBoundedText(pickString(args, 'footer') ?? pickString(body, 'footer'), 'footer', TEXT_FIELD_LIMITS.footer),
            buttonText: sanitizeBoundedText(pickString(args, 'buttonText', 'button_text') ?? pickString(body, 'buttonText', 'button_text'), 'buttonText', TEXT_FIELD_LIMITS.buttonText),
          };
          const phoneRate = limiter.checkPhoneSend(normalizedJid);
          if (!phoneRate.allowed) {
            sendJson(
              res,
              429,
              { ok: false, error: phoneRate.error },
              cors.headers,
              { 'Retry-After': String(phoneRate.retryAfterSec) }
            );
            return;
          }
          const result = await manager.sendOtp(sendOtpPayload, sessionId);
          sendJson(
            res,
            200,
            {
              ok: true,
              success: true,
              to: result.to,
              code: result.code,
              messageId: result.messageId,
              delivered: result.delivered ?? true,
              deliveryMode: result.deliveryMode ?? 'interactive_view_once_bot',
              receiptStatus: result.receiptStatus ?? null,
              attempts: result.attempts ?? [],
            },
            cors.headers
          );
          return;
        }

        const text = sanitizeBoundedText(rawText, 'text', TEXT_FIELD_LIMITS.body);
        if (!text) {
          sendJson(res, 400, { ok: false, error: 'Field "text" / "content" wajib diisi.' }, cors.headers);
          return;
        }

        const publish = await manager.sendText(normalizedJid, text, sessionId);
        sendJson(
          res,
          200,
          {
            ok: true,
            success: true,
            to: normalizedJid,
            messageId: publish.id,
          },
          cors.headers
        );
        return;
      }

      if (method === 'POST' && pathname === '/api/logout') {
        assertRole(authKey, ['admin']);
        const body = await readJsonBody(req);
        const sessionId = resolveAllowedSession(manager, authKey, pickString(body, 'session', 'sessionId'));
        await manager.getSession(sessionId).logout();
        sendJson(res, 200, { ok: true, message: 'Sesi WhatsApp berhasil logout.' });
        return;
      }

      sendJson(res, 404, { ok: false, error: 'Endpoint tidak ditemukan.' }, cors.headers);
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : String(err);
      const safeMessage = redactSensitiveText(rawMessage);
      const statusCode =
        rawMessage.startsWith('PayloadTooLarge:') ? 413 :
        rawMessage.startsWith('Forbidden:') ? 403 :
        rawMessage.includes('tidak ditemukan') ? 404 :
        rawMessage.includes('belum dijalankan') ||
        rawMessage.includes('belum terhubung') ||
        rawMessage.includes('belum ditautkan') ||
        rawMessage.includes('Belum ada sesi') ? 503 :
        rawMessage.includes('tidak valid') ||
        rawMessage.includes('wajib') ||
        rawMessage.includes('JSON') ||
        rawMessage.includes('kosong') ||
        rawMessage.includes('Minimal harus') ||
        rawMessage.includes('Peran harus') ||
        rawMessage.includes('melebihi batas') ||
        rawMessage.includes('terlalu panjang') ||
        rawMessage.includes('protokol') ||
        rawMessage.includes('allowlist') ||
        rawMessage.includes('kredensial') ||
        rawMessage.includes('tidak didukung') ||
        rawMessage.includes('harus tepat') ||
        rawMessage.includes('harus berupa') ? 400 : 500;
      const clientError =
        statusCode === 500
          ? 'Terjadi kesalahan internal pada server.'
          : safeMessage.replace(/^(PayloadTooLarge|Forbidden):\s*/i, '');
      sendJson(res, statusCode, { ok: false, error: clientError }, cors.headers);
    }
  });
}

export async function startHttpServer(manager: SessionManager): Promise<Server> {
  const server = createBotHttpServer(manager);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(manager.config.port, manager.config.host, () => {
      server.off('error', reject);
      resolve();
    });
  });
  return server;
}
