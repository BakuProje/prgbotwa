/**
 * WhatsApp pairing code alphabet (Crockford Base32 without 0, I, O, U).
 */
export const WHATSAPP_PAIRING_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTVWXYZ';
export const DEFAULT_CUSTOM_PAIRING_CODE = 'PRGB8TWA';

export interface PairingCodeValidationResult {
  readonly valid: boolean;
  readonly normalized?: string;
  readonly error?: string;
}

/**
 * Validates and normalizes an 8-character custom WhatsApp pairing code.
 * WhatsApp rejects `0`, `I`, `O`, and `U` in pairing codes.
 */
export function validateCustomPairingCode(raw: string): PairingCodeValidationResult {
  const normalized = raw.replace(/[-\s]/g, '').toUpperCase();
  if (!normalized) {
    return { valid: false, error: 'Kode pairing tidak boleh kosong.' };
  }
  if (normalized.length !== 8) {
    return {
      valid: false,
      error: `Kode pairing harus tepat 8 karakter (saat ini ${normalized.length} karakter).`,
    };
  }
  for (const ch of normalized) {
    if (!WHATSAPP_PAIRING_ALPHABET.includes(ch)) {
      return {
        valid: false,
        error: `Karakter "${ch}" tidak didukung WhatsApp untuk pairing code (huruf I, O, U dan angka 0 dilarang). Karakter yang diizinkan: ${WHATSAPP_PAIRING_ALPHABET}. Contoh valid: ${DEFAULT_CUSTOM_PAIRING_CODE}.`,
      };
    }
  }
  return { valid: true, normalized };
}

/**
 * Formats an 8-character pairing code as `XXXX-XXXX` for display.
 */
export function formatPairingCodeDisplay(code: string): string {
  const clean = code.replace(/[-\s]/g, '').toUpperCase();
  if (clean.length === 8) {
    return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  }
  return clean;
}
