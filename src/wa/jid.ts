import { normalizeRecipientJid } from 'zapo-js';

/**
 * Normalizes a user-supplied phone number or WhatsApp JID into a valid JID
 * accepted by zapo-js.
 *
 * - Converts OpenWA `@c.us` suffix to `@s.whatsapp.net`
 * - Preserves `@s.whatsapp.net`, `@lid`, and `@g.us` JIDs
 * - Converts local phone numbers starting with `0` using `defaultCountryCode` (default `62`)
 */
export function normalizePhoneToJid(input: string, defaultCountryCode = '62'): string {
  const raw = input.trim();
  if (!raw) {
    throw new Error('Nomor tujuan tidak boleh kosong.');
  }

  if (raw.includes('@')) {
    const cleaned = raw.replace(/@c\.us$/i, '@s.whatsapp.net');
    const [userPart, domainPart] = cleaned.split('@');
    if ((domainPart === 's.whatsapp.net' || domainPart === 'lid') && userPart) {
      const baseUser = userPart.split(':')[0] ?? '';
      if (!/^\d{9,15}$/.test(baseUser)) {
        throw new Error('Panjang nomor WhatsApp tidak valid (harus 9-15 digit).');
      }
    }
    return normalizeRecipientJid(cleaned);
  }

  if (!/^[+\d\s().-]+$/.test(raw)) {
    throw new Error('Nomor WhatsApp tujuan tidak valid (hanya boleh berisi angka 08... atau 62...).');
  }

  let digits = raw.replace(/\D/g, '');
  if (!digits) {
    throw new Error('Nomor tujuan tidak valid.');
  }

  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0')) {
    digits = `${defaultCountryCode}${digits.slice(1)}`;
  }

  if (digits.length < 9 || digits.length > 15) {
    throw new Error('Panjang nomor WhatsApp tidak valid (harus 9-15 digit).');
  }

  return normalizeRecipientJid(`${digits}@s.whatsapp.net`);
}

/**
 * Extracts raw digits suitable for WhatsApp pairing code requests (`requestPairingCode`).
 */
export function normalizePhoneDigits(input: string, defaultCountryCode = '62'): string {
  const jid = normalizePhoneToJid(input, defaultCountryCode);
  const userPart = jid.split('@')[0] ?? '';
  return userPart.split(':')[0] ?? userPart;
}

/**
 * Formats a JID into a short human-readable number or label for logs and UI.
 */
export function formatJidDisplay(jid: string | undefined | null): string {
  if (!jid) return '-';
  return jid.replace(/:[0-9]+(?=@)/, '').replace(/@s\.whatsapp\.net$/, '');
}
