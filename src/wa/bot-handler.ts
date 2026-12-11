import { isStatusBroadcastJid, unwrapMessage, type Proto, type WaIncomingMessageEvent } from 'zapo-js';
import type { PrgWaBot } from './client';
import { generateOtpCode } from './otp';

/**
 * Extracts plain text from an incoming WhatsApp message (including wrapped messages).
 */
export function extractIncomingMessageText(message: Proto.IMessage | undefined): string {
  if (!message) return '';
  const inner = unwrapMessage(message);
  return (
    inner.conversation ??
    inner.extendedTextMessage?.text ??
    inner.imageMessage?.caption ??
    inner.videoMessage?.caption ??
    inner.documentMessage?.caption ??
    ''
  ).trim();
}

function formatUptime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return `${hrs}j ${mins}m ${secs}d`;
}

export async function handleBotMessage(event: WaIncomingMessageEvent, bot: PrgWaBot): Promise<void> {
  const remoteJid = event.key.remoteJid;
  if (!remoteJid || event.key.fromMe || isStatusBroadcastJid(remoteJid)) {
    return;
  }

  const text = extractIncomingMessageText(event.message);
  if (!text) return;

  const lower = text.toLowerCase();
  const [rawCommand, ...args] = text.split(/\s+/);
  const command = (rawCommand ?? '').toLowerCase();

  if (command === '!ping' || command === '.ping') {
    await bot.sendText(remoteJid, `Pong! *${bot.config.botName}* aktif dan siap mengirim OTP.`, {
      quote: event,
    });
    return;
  }

  if (command === '!menu' || command === '.menu' || command === '!help' || command === '.help') {
    const menuText = [
      `*${bot.config.botName}* — Layanan OTP WhatsApp`,
      ``,
      `Perintah yang tersedia:`,
      `• *!otp* — Kirim contoh kode OTP acak dengan tombol *Salin Kode OTP*`,
      `• *!otp <kode>* — Kirim kode OTP tertentu dengan tombol salin (contoh: \`!otp 482910\`)`,
      `• *!ping* — Cek status bot`,
      `• *!info* — Informasi sesi & uptime bot`,
    ].join('\n');
    await bot.sendText(remoteJid, menuText, { quote: event });
    return;
  }

  if (command === '!info' || command === '.info') {
    const status = bot.getStatus();
    const infoText = [
      `*${bot.config.botName}*`,
      `• Nomor Bot: ${status.meNumber ?? '-'}`,
      `• Status: ${status.connected ? 'Terhubung' : status.status}`,
      `• Uptime: ${formatUptime(status.uptimeSec)}`,
    ].join('\n');
    await bot.sendText(remoteJid, infoText, { quote: event });
    return;
  }

  if (command === '!otp' || command === '.otp' || lower === 'test otp') {
    const customCode = lower === 'test otp' ? '' : (args[0] ?? '').trim();
    const code = customCode || generateOtpCode(bot.config.otpLength);
    await bot.sendOtp({
      to: remoteJid,
      code,
      quote: event,
    });
  }
}
