import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { proto, type Proto } from 'zapo-js';

export type VerificationSendMode = 'otp' | 'activation' | 'text';

export type AeroButtonInput =
  | { readonly type: 'copy'; readonly text: string; readonly code: string }
  | { readonly type: 'url'; readonly text: string; readonly url: string }
  | { readonly type: 'reply'; readonly text: string; readonly id: string }
  | {
      readonly type: 'list';
      readonly text: string;
      readonly sections: ReadonlyArray<{
        readonly title: string;
        readonly rows: ReadonlyArray<{
          readonly header?: string;
          readonly title: string;
          readonly description?: string;
          readonly id: string;
        }>;
      }>;
    };

export interface OtpMessageOptions {
  readonly code: string;
  readonly botName?: string;
  readonly header?: string;
  readonly body?: string;
  readonly footer?: string;
  readonly buttonText?: string;
  readonly rewardText?: string;
  readonly ttlMinutes?: number;
  readonly mode?: VerificationSendMode;
  readonly activationUrl?: string;
  readonly verifyUrl?: string;
  readonly urlButtonText?: string;
  readonly token?: string;
}

/**
 * Generates a cryptographically random URL-safe hex token for one-click activation links.
 */
export function generateActivationToken(): string {
  return randomBytes(20).toString('hex');
}

/**
 * Generates a cryptographically random numeric OTP code of the given length.
 */
export function generateOtpCode(length = 6): string {
  const safeLength = Math.min(12, Math.max(4, Math.trunc(length)));
  let out = '';
  for (let i = 0; i < safeLength; i += 1) {
    out += String(randomInt(0, 10));
  }
  return out;
}

export interface BuiltOtpContent {
  readonly headerTitle: string;
  readonly bodyText: string;
  readonly footerText: string;
  readonly buttonText: string;
  readonly code: string;
}

export function resolveOtpContent(options: OtpMessageOptions): BuiltOtpContent {
  const code = options.code.trim();
  if (!code) {
    throw new Error('Kode OTP tidak boleh kosong.');
  }

  const botName = options.botName?.trim() || 'PRG BOT';
  const ttlMinutes = options.ttlMinutes ?? 5;
  const rawHeader = options.header?.trim();
  const isClaimOrBilling =
    /klaim\s*hadiah|billing/i.test(rawHeader ?? '') || Boolean(options.rewardText?.trim());
  const headerTitle =
    !rawHeader || rawHeader === 'SpinHadiah • Verifikasi OTP'
      ? 'PRG ADMIN SPIN'
      : /^prg\s*billing(\s*[•·|-]\s*klaim\s*hadiah)?$/i.test(rawHeader)
        ? 'PRG BILLING'
        : rawHeader;
  const cleanedFooter = options.footer
    ?.replace(/\s*[•·|-]?\s*Jangan bagikan kode ini\.?/gi, '')
    .trim();
  const footerText = cleanedFooter || botName;
  const rawBtn = options.buttonText?.trim();
  const buttonText =
    !rawBtn || rawBtn === 'Salin Kode OTP' || rawBtn === 'Salin' || rawBtn === 'Salin Kode'
      ? 'SALIN KODE'
      : rawBtn;

  const rewardLabel = options.rewardText?.trim() || 'Free 1 Jam';
  const defaultBody = isClaimOrBilling
    ? [
        `*KLAIM HADIAH*`,
        `Kode OTP untuk klaim hadiah *${rewardLabel}* Anda adalah: *${code}*. Sebutkan kode ini ke kasir PRGBilling.`,
      ].join('\n')
    : [
        `*Kode Verifikasi Pendaftaran*`,
        `Terima kasih telah mendaftar di layanan *PRG SPIN*.`,
        ``,
        `Kode Verifikasi (OTP) Anda:`,
        `*${code}*`,
        ``,
        `Silakan masukkan ${code.length} digit kode di atas pada halaman verifikasi untuk mengaktifkan akun Anda. Demi keamanan, kode ini berlaku selama *${ttlMinutes} menit*. Tekan tombol *Salin Kode OTP* di bawah untuk menyalin kode secara otomatis.`,
      ].join('\n');

  let bodyText: string;
  const customBody = options.body?.trim();
  if (customBody) {
    const interpolated = customBody
      .replaceAll('{code}', code)
      .replaceAll('{reward}', rewardLabel)
      .replaceAll('{hadiah}', rewardLabel);
    bodyText =
      isClaimOrBilling && !/\*?\s*KLAIM\s+HADIAH\s*\*?/i.test(interpolated)
        ? `*KLAIM HADIAH*\n${interpolated}`
        : interpolated;
  } else {
    bodyText = defaultBody;
  }

  return {
    headerTitle,
    bodyText,
    footerText,
    buttonText,
    code,
  };
}

/**
 * Builds a WhatsApp `interactiveMessage` with a native `cta_copy` button so the
 * recipient can copy the OTP code to their clipboard with a single tap.
 */
export function buildOtpInteractiveMessage(options: OtpMessageOptions): Proto.IMessage {
  const { headerTitle, bodyText, footerText, buttonText, code } = resolveOtpContent(options);

  return {
    interactiveMessage: {
      header: {
        title: headerTitle,
        hasMediaAttachment: false,
      },
      body: {
        text: bodyText,
      },
      footer: {
        text: footerText,
      },
      nativeFlowMessage: {
        buttons: [
          {
            name: 'cta_copy',
            buttonParamsJson: JSON.stringify({
              display_text: buttonText,
              copy_code: code,
            }),
          },
        ],
        messageVersion: 1,
      },
    },
  };
}

/**
 * Wraps the `interactiveMessage` inside `viewOnceMessage` for WhatsApp clients
 * that require the view-once container envelope.
 */
export function buildOtpViewOnceMessage(options: OtpMessageOptions): Proto.IMessage {
  const inner = buildOtpInteractiveMessage(options);
  return {
    viewOnceMessage: {
      message: {
        messageContextInfo: {
          deviceListMetadata: {},
          deviceListMetadataVersion: 2,
        },
        ...inner,
      },
    },
  };
}

/**
 * Wraps the `interactiveMessage` inside `viewOnceMessageV2` for newer WhatsApp
 * multi-device clients that expect the v2 view-once envelope.
 */
export function buildOtpViewOnceV2Message(options: OtpMessageOptions): Proto.IMessage {
  const inner = buildOtpInteractiveMessage(options);
  return {
    viewOnceMessageV2: {
      message: {
        messageContextInfo: {
          deviceListMetadata: {},
          deviceListMetadataVersion: 2,
        },
        ...inner,
      },
    },
  };
}

/**
 * Converts a button descriptor into WhatsApp `nativeFlowMessage` button format,
 * matching `Aero-WhatsApp-Bot-V1` (`Lib/style.js`) and `Rubby-MD-main` (`lib/message.js`).
 */
export function toAeroNativeButton(btn: AeroButtonInput): {
  readonly name: string;
  readonly buttonParamsJson: string;
} {
  if (btn.type === 'copy') {
    return {
      name: 'cta_copy',
      buttonParamsJson: JSON.stringify({ display_text: btn.text, copy_code: btn.code }),
    };
  }
  if (btn.type === 'url') {
    return {
      name: 'cta_url',
      buttonParamsJson: JSON.stringify({
        display_text: btn.text,
        url: btn.url,
        merchant_url: btn.url,
      }),
    };
  }
  if (btn.type === 'list') {
    return {
      name: 'single_select',
      buttonParamsJson: JSON.stringify({
        title: btn.text,
        sections: btn.sections.map((s) => ({
          title: s.title,
          rows: s.rows.map((r) => ({
            header: r.header ?? '',
            title: r.title,
            description: r.description ?? '',
            id: r.id,
          })),
        })),
      }),
    };
  }
  return {
    name: 'quick_reply',
    buttonParamsJson: JSON.stringify({ display_text: btn.text, id: btn.id }),
  };
}

/**
 * Builds the shared `viewOnceMessage` + `interactiveMessage` envelope matching
 * `Aero-WhatsApp-Bot-V1` (`Lib/style.js`) and `Rubby-MD-main` (`plugins/stalker/igstalk.js`).
 */
export function buildAeroButtonsEnvelope(params: {
  readonly headerTitle: string;
  readonly bodyText: string;
  readonly footerText: string;
  readonly buttons: readonly AeroButtonInput[];
}): Proto.IMessage {
  return {
    viewOnceMessage: {
      message: {
        messageContextInfo: {
          deviceListMetadata: {},
          deviceListMetadataVersion: 2,
        },
        interactiveMessage: {
          body: {
            text: `*${params.headerTitle}*\n\n${params.bodyText}`,
          },
          footer: {
            text: params.footerText,
          },
          nativeFlowMessage: {
            buttons: params.buttons.map(toAeroNativeButton),
            messageParamsJson: '',
          },
        },
      },
    },
  };
}

/**
 * Resolves a PRG SPIN OTP verification URL with `?code=<otp>` so opening the URL
 * automatically fills and verifies the OTP form.
 */
export function resolveOtpAutoFillUrl(
  baseOrTemplate: string | undefined,
  code: string,
  phone = ''
): string | null {
  const trimmed = baseOrTemplate?.trim();
  if (!trimmed) return null;
  if (trimmed.includes('{code}') || trimmed.includes('{phone}')) {
    return trimmed
      .replaceAll('{code}', encodeURIComponent(code))
      .replaceAll('{phone}', encodeURIComponent(phone));
  }
  try {
    const parsed = new URL(trimmed);
    if (!parsed.searchParams.has('code')) {
      parsed.searchParams.set('code', code);
    }
    if (phone && !parsed.searchParams.has('phone')) {
      parsed.searchParams.set('phone', phone);
    }
    return parsed.toString();
  } catch {
    const sep = trimmed.includes('?') ? '&' : '?';
    return `${trimmed}${sep}code=${encodeURIComponent(code)}`;
  }
}

function resolveOtpUrlButtonData(options: OtpMessageOptions): {
  readonly headerTitle: string;
  readonly bodyText: string;
  readonly footerText: string;
  readonly buttonText: string;
  readonly targetUrl: string;
} {
  const { headerTitle, bodyText, footerText, code } = resolveOtpContent(options);
  const rawBtn = options.urlButtonText?.trim() || options.buttonText?.trim();
  const buttonText =
    !rawBtn || rawBtn === 'Salin Kode OTP' || rawBtn === 'Salin' ? 'Salin Kode' : rawBtn;
  const targetUrl =
    resolveOtpAutoFillUrl(options.verifyUrl, code) ||
    `http://localhost:3000/copy-otp?code=${encodeURIComponent(code)}`;
  const finalBody = options.body?.trim()
    ? bodyText
    : bodyText.replace(
        /Tekan tombol \*Salin Kode(?: OTP)?\* di bawah untuk menyalin kode secara otomatis\.?/i,
        `Tekan tombol *${buttonText}* di bawah untuk menyalin kode secara otomatis & masuk ke halaman verifikasi.`
      );
  return { headerTitle, bodyText: finalBody, footerText, buttonText, targetUrl };
}

/**
 * Builds an Aero/Rubby `cta_url` button OTP message (shows `[↗ Salin Kode]`)
 * that opens the target verification page pre-filled with `?code=<otp>`.
 */
export function buildOtpAeroUrlMessage(options: OtpMessageOptions): Proto.IMessage {
  const { headerTitle, bodyText, footerText, buttonText, targetUrl } =
    resolveOtpUrlButtonData(options);
  return buildAeroButtonsEnvelope({
    headerTitle,
    bodyText,
    footerText,
    buttons: [{ type: 'url', text: buttonText, url: targetUrl }],
  });
}

/**
 * Builds a `templateMessage` (`hydratedFourRowTemplate.urlButton`) OTP message
 * opening the verification page with `?code=<otp>`.
 */
export function buildOtpTemplateUrlMessage(options: OtpMessageOptions): Proto.IMessage {
  const { headerTitle, bodyText, footerText, buttonText, targetUrl } =
    resolveOtpUrlButtonData(options);
  return {
    templateMessage: {
      hydratedFourRowTemplate: {
        hydratedTitleText: headerTitle,
        hydratedContentText: bodyText,
        hydratedFooterText: footerText,
        hydratedButtons: [
          {
            index: 0,
            urlButton: {
              displayText: buttonText,
              url: targetUrl,
            },
          },
        ],
      },
    },
  };
}

/**
 * Builds an Aero-style combo OTP message with both a `cta_copy` button (`SALIN KODE`)
 * and an optional `cta_url` button (`BUKA PRG SPIN`) that opens the verification page
 * pre-filled with `?code=<otp>`.
 */
export function buildOtpComboAeroMessage(options: OtpMessageOptions): Proto.IMessage {
  const { headerTitle, bodyText, footerText, buttonText, code } = resolveOtpContent(options);
  const autoUrl = resolveOtpAutoFillUrl(options.verifyUrl, code);
  const buttons: AeroButtonInput[] = [];
  if (autoUrl) {
    buttons.push({
      type: 'url',
      text: options.urlButtonText?.trim() || 'BUKA PRG SPIN',
      url: autoUrl,
    });
  }
  buttons.push({ type: 'copy', text: buttonText, code });
  return buildAeroButtonsEnvelope({
    headerTitle,
    bodyText,
    footerText,
    buttons,
  });
}

/**
 * Builds the `viewOnceMessage` + `interactiveMessage` `cta_copy` payload matching
 * `Aero-WhatsApp-Bot-V1` (`Lib/style.js`): `body` + `footer` + `nativeFlowMessage`
 * with `messageParamsJson: ''` and `{ display_text, copy_code }` (without `id`).
 */
export function buildOtpAeroStyleMessage(options: OtpMessageOptions): Proto.IMessage {
  const { headerTitle, bodyText, footerText, buttonText, code } = resolveOtpContent(options);
  return buildAeroButtonsEnvelope({
    headerTitle,
    bodyText,
    footerText,
    buttons: [{ type: 'copy', text: buttonText, code }],
  });
}

/**
 * Builds an OTP message using `buttonsMessage` + `NATIVE_FLOW` `cta_copy`.
 */
export function buildOtpButtonsMessage(options: OtpMessageOptions): Proto.IMessage {
  const { code, headerTitle, bodyText, footerText, buttonText } = resolveOtpContent(options);
  return {
    buttonsMessage: {
      headerType: proto.Message.ButtonsMessage.HeaderType.TEXT,
      text: headerTitle,
      contentText: bodyText,
      footerText,
      buttons: [
        {
          buttonId: `otp_copy_${code}`,
          buttonText: { displayText: buttonText },
          type: proto.Message.ButtonsMessage.Button.Type.NATIVE_FLOW,
          nativeFlowInfo: {
            name: 'cta_copy',
            paramsJson: JSON.stringify({
              display_text: buttonText,
              id: `otp_copy_${code}`,
              copy_code: code,
            }),
          },
        },
      ],
    },
  };
}

/**
 * Builds a `templateMessage` (`hydratedFourRowTemplate`) OTP message with WhatsApp's
 * `otp/copy` deep-link button.
 */
export function buildOtpTemplateMessage(options: OtpMessageOptions): Proto.IMessage {
  const { code, headerTitle, bodyText, footerText, buttonText } = resolveOtpContent(options);
  return {
    templateMessage: {
      hydratedFourRowTemplate: {
        hydratedTitleText: headerTitle,
        hydratedContentText: bodyText,
        hydratedFooterText: footerText,
        hydratedButtons: [
          {
            index: 0,
            urlButton: {
              displayText: buttonText,
              url: `https://www.whatsapp.com/otp/copy/${encodeURIComponent(code)}`,
            },
          },
        ],
      },
    },
  };
}

/**
 * Builds a plain-text WhatsApp OTP message used as automatic fallback when
 * interactive `cta_copy` stanzas fail to receive a delivery receipt (`c1`).
 */
export function buildOtpTextFallback(options: OtpMessageOptions): string {
  const { headerTitle, bodyText, footerText } = resolveOtpContent(options);
  const cleanBody = bodyText.replace(
    /\s*Tekan tombol \*Salin Kode(?: OTP)?\* di bawah untuk menyalin kode secara otomatis\.?/gi,
    ' Jangan berikan kode ini kepada siapa pun.'
  );
  return [`*${headerTitle}*`, '', cleanBody, '', `_${footerText}_`].join('\n');
}

/**
 * Returns true if the supplied URL string points to localhost, loopback, or contains `{APP_URL}`.
 */
export function isLocalhostUrl(rawUrl: string | undefined): boolean {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return false;
  if (/(\{|%7B|\$\{)\s*APP_URL\s*(\}|%7D)/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '::1' || host === '[::1]';
  } catch {
    return /\b(localhost|127\.0\.0\.1|0\.0\.0\.0)\b|\{APP_URL\}/i.test(trimmed);
  }
}

/**
 * Resolves the public production PRG SPIN URL, rejecting empty, `{APP_URL}`, or localhost URLs.
 */
export function resolvePublicPrgSpinUrl(
  rawUrl?: string,
  fallbackBase = process.env.PUBLIC_PRG_SPIN_URL || 'https://prgspin.web.id'
): string {
  const safeBaseRaw = fallbackBase?.trim() || 'https://prgspin.web.id';
  const safeBase = isLocalhostUrl(safeBaseRaw) ? 'https://prgspin.web.id' : safeBaseRaw.replace(/\/$/, '');
  const trimmed = rawUrl?.trim();
  if (!trimmed || isLocalhostUrl(trimmed)) {
    return safeBase;
  }
  return trimmed;
}

/**
 * Resolves a final activation URL by substituting `{token}`, `{code}`, or `{phone}`
 * placeholders if present, or appending `?token=...` safely.
 */
export function resolveActivationTargetUrl(
  baseOrTemplate: string | undefined,
  token: string,
  code: string,
  phone: string,
  fallbackOrigin = process.env.PUBLIC_PRG_SPIN_URL || 'https://prgspin.web.id'
): { readonly finalUrl: string; readonly redirectBase: string | null } {
  const cleanOrigin = resolvePublicPrgSpinUrl(undefined, fallbackOrigin);
  const trimmed = baseOrTemplate?.trim();
  if (!trimmed || isLocalhostUrl(trimmed)) {
    const defaultTemplate = `${cleanOrigin}/verifikasi?token={token}`;
    return {
      finalUrl: defaultTemplate.replaceAll('{token}', encodeURIComponent(token)),
      redirectBase: null,
    };
  }
  if (trimmed.includes('{token}') || trimmed.includes('{code}') || trimmed.includes('{phone}')) {
    const finalUrl = trimmed
      .replaceAll('{token}', encodeURIComponent(token))
      .replaceAll('{code}', encodeURIComponent(code))
      .replaceAll('{phone}', encodeURIComponent(phone));
    return { finalUrl, redirectBase: trimmed };
  }
  try {
    const parsed = new URL(trimmed);
    if (!parsed.searchParams.has('token')) {
      parsed.searchParams.set('token', token);
    }
    return { finalUrl: parsed.toString(), redirectBase: trimmed };
  } catch {
    const sep = trimmed.includes('?') ? '&' : '?';
    return {
      finalUrl: `${trimmed}${sep}token=${encodeURIComponent(token)}`,
      redirectBase: trimmed,
    };
  }
}

/**
 * Resolves header, clean body text (without raw URLs), footer, and button label
 * for account activation button messages.
 */
export function resolveActivationButtonContent(options: OtpMessageOptions): {
  readonly headerTitle: string;
  readonly bodyText: string;
  readonly footerText: string;
  readonly buttonText: string;
  readonly token: string;
  readonly activationUrl: string;
} {
  const { headerTitle, footerText, code } = resolveOtpContent(options);
  const ttlMinutes = options.ttlMinutes ?? 5;
  const token = options.token?.trim() || code;
  const activationUrl = options.activationUrl?.trim() || '';
  const rawBtn = options.buttonText?.trim();
  const buttonText =
    !rawBtn || rawBtn === 'SALIN KODE' || rawBtn === 'Salin Kode OTP'
      ? 'AKTIVASI AKUN'
      : rawBtn;

  const defaultBody = [
    `*Aktivasi Pendaftaran Akun*`,
    `Terima kasih telah mendaftar di layanan *PRG SPIN*.`,
    ``,
    `Tekan tombol *${buttonText}* di bawah untuk langsung menuju halaman verifikasi & mengaktifkan akun Anda secara otomatis.`,
    ``,
    `Demi keamanan, tombol aktivasi ini berlaku selama *${ttlMinutes} menit* dan hanya dapat dipakai 1 kali.`,
  ].join('\n');

  const bodyText = options.body?.trim()
    ? options.body
        .trim()
        .replaceAll('{url}', activationUrl)
        .replaceAll('{token}', token)
        .replaceAll('{code}', code)
    : defaultBody;

  return { headerTitle, bodyText, footerText, buttonText, token, activationUrl };
}

/**
 * Builds an Aero/Rubby `cta_url` interactive button message for 1-click account activation.
 */
export function buildActivationAeroUrlMessage(options: OtpMessageOptions): Proto.IMessage {
  const { headerTitle, bodyText, footerText, buttonText, activationUrl } =
    resolveActivationButtonContent(options);
  return buildAeroButtonsEnvelope({
    headerTitle,
    bodyText,
    footerText,
    buttons: [{ type: 'url', text: buttonText, url: activationUrl }],
  });
}

/**
 * Builds an Aero/Rubby `quick_reply` interactive button message for account activation.
 */
export function buildActivationQuickReplyMessage(options: OtpMessageOptions): Proto.IMessage {
  const { headerTitle, bodyText, footerText, buttonText, token } =
    resolveActivationButtonContent(options);
  return buildAeroButtonsEnvelope({
    headerTitle,
    bodyText,
    footerText,
    buttons: [{ type: 'reply', text: buttonText, id: `activate:${token}` }],
  });
}

/**
 * Builds a `templateMessage` (`hydratedFourRowTemplate`) `urlButton` activation message.
 */
export function buildActivationTemplateUrlMessage(options: OtpMessageOptions): Proto.IMessage {
  const { headerTitle, bodyText, footerText, buttonText, activationUrl } =
    resolveActivationButtonContent(options);
  return {
    templateMessage: {
      hydratedFourRowTemplate: {
        hydratedTitleText: headerTitle,
        hydratedContentText: bodyText,
        hydratedFooterText: footerText,
        hydratedButtons: [
          {
            index: 0,
            urlButton: {
              displayText: buttonText,
              url: activationUrl,
            },
          },
        ],
      },
    },
  };
}

/**
 * Builds a plain-text WhatsApp activation message containing a clickable verification URL
 * used ONLY when explicitly requested via `allowLinkFallback: true`.
 */
export function buildActivationTextMessage(options: OtpMessageOptions): string {
  const { headerTitle, footerText, code } = resolveOtpContent(options);
  const ttlMinutes = options.ttlMinutes ?? 5;
  const token = options.token?.trim() || code;
  const activationUrl = options.activationUrl?.trim() || '';

  const defaultBody = [
    `*Aktivasi Pendaftaran Akun*`,
    `Terima kasih telah mendaftar di layanan *PRG SPIN*.`,
    ``,
    `Klik tautan di bawah untuk langsung menuju halaman verifikasi & mengaktifkan akun Anda secara otomatis:`,
    ``,
    `👉 ${activationUrl}`,
    ``,
    `Demi keamanan, tautan aktivasi ini berlaku selama *${ttlMinutes} menit* dan hanya dapat dipakai 1 kali. Jangan bagikan tautan ini kepada siapa pun.`,
  ].join('\n');

  const bodyText = options.body?.trim()
    ? options.body
        .trim()
        .replaceAll('{url}', activationUrl)
        .replaceAll('{token}', token)
        .replaceAll('{code}', code)
    : defaultBody;

  return [`*${headerTitle}*`, '', bodyText, '', `_${footerText}_`].join('\n');
}

export interface ProgressNotificationOptions {
  readonly botName?: string;
  readonly header?: string;
  readonly body?: string;
  readonly footer?: string;
  readonly buttonText?: string;
  readonly memberName?: string;
  readonly hours?: number;
  readonly rewardText?: string;
  readonly targetUrl?: string;
}

/**
 * Resolves header, body, footer, URL, and CTA button label for milestone progress notifications.
 */
export function resolveProgressContent(options: ProgressNotificationOptions): {
  readonly headerTitle: string;
  readonly bodyText: string;
  readonly footerText: string;
  readonly buttonText: string;
  readonly targetUrl: string;
  readonly hours: number;
  readonly memberLabel: string;
} {
  const botName = options.botName?.trim() || 'PRG BOT';
  const rawHeader = options.header?.trim();
  const headerTitle =
    !rawHeader || rawHeader === 'SpinHadiah • Verifikasi OTP' ? 'PRG ADMIN SPIN' : rawHeader;
  const cleanedFooter = options.footer
    ?.replace(/\s*[•·|-]?\s*Jangan bagikan kode ini\.?/gi, '')
    .trim();
  const footerText = cleanedFooter || botName;
  const rawHours =
    typeof options.hours === 'number' && Number.isFinite(options.hours) && options.hours > 0
      ? options.hours
      : 10;
  const hours = Math.min(10, Math.round(rawHours * 10) / 10);
  const memberLabel = options.memberName?.trim() || 'Member PRG SPIN';
  const targetUrl = resolvePublicPrgSpinUrl(options.targetUrl);
  const rawBtn = options.buttonText?.trim();
  const buttonText =
    !rawBtn || rawBtn === 'SALIN KODE' || rawBtn === 'Salin Kode' || rawBtn === 'AKTIVASI AKUN'
      ? 'Buka PRG SPIN'
      : rawBtn;
  const effectiveReward = options.rewardText?.trim() || '1 Tiket Spin Gratis';

  const defaultBody = [
    `*Notifikasi Progres ${hours} Jam*`,
    `Selamat *${memberLabel}*! Progres bermain Anda di *PRG SPIN* telah mencapai *${hours} jam*. Anda berhak mendapatkan *${effectiveReward}*!`,
    ``,
    `Tekan tombol *${buttonText}* di bawah untuk langsung masuk ke website *PRG SPIN*.`,
  ].join('\n');

  const bodyText = options.body?.trim()
    ? options.body
        .trim()
        .replaceAll('{hours}', String(hours))
        .replaceAll('{name}', memberLabel)
        .replaceAll('{url}', targetUrl)
    : defaultBody;

  return { headerTitle, bodyText, footerText, buttonText, targetUrl, hours, memberLabel };
}

/**
 * Builds an Aero/Rubby `cta_url` button message notifying a user about their progress milestone.
 */
export function buildProgressAeroUrlMessage(options: ProgressNotificationOptions): Proto.IMessage {
  const { headerTitle, bodyText, footerText, buttonText, targetUrl } =
    resolveProgressContent(options);
  return buildAeroButtonsEnvelope({
    headerTitle,
    bodyText,
    footerText,
    buttons: [{ type: 'url', text: buttonText, url: targetUrl }],
  });
}

/**
 * Builds a `templateMessage` (`hydratedFourRowTemplate.urlButton`) progress notification message.
 */
export function buildProgressTemplateUrlMessage(options: ProgressNotificationOptions): Proto.IMessage {
  const { headerTitle, bodyText, footerText, buttonText, targetUrl } =
    resolveProgressContent(options);
  return {
    templateMessage: {
      hydratedFourRowTemplate: {
        hydratedTitleText: headerTitle,
        hydratedContentText: bodyText,
        hydratedFooterText: footerText,
        hydratedButtons: [
          {
            index: 0,
            urlButton: {
              displayText: buttonText,
              url: targetUrl,
            },
          },
        ],
      },
    },
  };
}

/**
 * Builds a plain-text progress notification fallback with clickable website URL.
 */
export function buildProgressTextFallback(options: ProgressNotificationOptions): string {
  const { headerTitle, bodyText, footerText, targetUrl } = resolveProgressContent(options);
  const cleanBody = bodyText.replace(
    /\s*Tekan tombol \*[^*]+\* di bawah untuk langsung masuk ke website \*PRG SPIN\*\.?/i,
    ''
  );
  return [
    `*${headerTitle}*`,
    '',
    cleanBody.trim(),
    '',
    `Kunjungi website PRG SPIN:`,
    targetUrl,
    '',
    `_${footerText}_`,
  ].join('\n');
}

interface StoredOtpEntry {
  readonly code: string;
  readonly expiresAtMs: number;
  attempts: number;
}

export interface OtpVerifyResult {
  readonly valid: boolean;
  readonly reason: 'ok' | 'not_found' | 'expired' | 'mismatch' | 'too_many_attempts';
  readonly remainingAttempts?: number;
}

/**
 * Lightweight in-memory OTP store for `/api/otp/request` and `/api/otp/verify`.
 */
export class OtpStore {
  private readonly entries = new Map<string, StoredOtpEntry>();
  private readonly maxAttempts: number;

  constructor(maxAttempts = 5) {
    this.maxAttempts = maxAttempts;
  }

  set(key: string, code: string, ttlMs: number): number {
    this.pruneExpired();
    const expiresAtMs = Date.now() + Math.max(10_000, ttlMs);
    this.entries.set(key, {
      code,
      expiresAtMs,
      attempts: 0,
    });
    return expiresAtMs;
  }

  verify(key: string, candidate: string): OtpVerifyResult {
    const entry = this.entries.get(key);
    if (!entry) {
      return { valid: false, reason: 'not_found' };
    }

    if (Date.now() > entry.expiresAtMs) {
      this.entries.delete(key);
      return { valid: false, reason: 'expired' };
    }

    if (entry.attempts >= this.maxAttempts) {
      this.entries.delete(key);
      return { valid: false, reason: 'too_many_attempts' };
    }

    entry.attempts += 1;

    const a = Buffer.from(entry.code, 'utf8');
    const b = Buffer.from(candidate.trim(), 'utf8');
    const matched = a.length === b.length && timingSafeEqual(a, b);

    if (!matched) {
      const remainingAttempts = Math.max(0, this.maxAttempts - entry.attempts);
      if (remainingAttempts === 0) {
        this.entries.delete(key);
      }
      return { valid: false, reason: 'mismatch', remainingAttempts };
    }

    this.entries.delete(key);
    return { valid: true, reason: 'ok' };
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [key, entry] of this.entries.entries()) {
      if (now > entry.expiresAtMs) {
        this.entries.delete(key);
      }
    }
  }
}

interface StoredActivationEntry {
  readonly token: string;
  readonly jid: string;
  readonly phone: string;
  readonly code: string;
  readonly redirectUrl: string | null;
  readonly expiresAtMs: number;
}

export interface ActivationVerifyResult {
  readonly valid: boolean;
  readonly reason: 'ok' | 'not_found' | 'expired';
  readonly jid?: string;
  readonly phone?: string;
  readonly code?: string;
  readonly redirectUrl?: string | null;
}

/**
 * In-memory single-use token store for one-click WhatsApp activation links.
 */
export class ActivationStore {
  private readonly entries = new Map<string, StoredActivationEntry>();

  set(entry: Omit<StoredActivationEntry, 'expiresAtMs'> & { readonly ttlMs: number }): number {
    this.pruneExpired();
    const expiresAtMs = Date.now() + Math.max(10_000, entry.ttlMs);
    this.entries.set(entry.token, {
      token: entry.token,
      jid: entry.jid,
      phone: entry.phone,
      code: entry.code,
      redirectUrl: entry.redirectUrl,
      expiresAtMs,
    });
    return expiresAtMs;
  }

  verify(token: string): ActivationVerifyResult {
    const clean = token.trim();
    if (!/^[A-Za-z0-9_-]{12,128}$/.test(clean)) {
      return { valid: false, reason: 'not_found' };
    }
    let matchedKey: string | null = null;
    let entry: StoredActivationEntry | undefined;
    const cleanBuf = Buffer.from(clean, 'utf8');
    for (const [key, item] of this.entries.entries()) {
      const keyBuf = Buffer.from(key, 'utf8');
      if (keyBuf.length === cleanBuf.length && timingSafeEqual(keyBuf, cleanBuf)) {
        matchedKey = key;
        entry = item;
      }
    }
    if (!entry || !matchedKey) {
      return { valid: false, reason: 'not_found' };
    }
    if (Date.now() > entry.expiresAtMs) {
      this.entries.delete(matchedKey);
      return { valid: false, reason: 'expired' };
    }
    this.entries.delete(matchedKey);
    return {
      valid: true,
      reason: 'ok',
      jid: entry.jid,
      phone: entry.phone,
      code: entry.code,
      redirectUrl: entry.redirectUrl,
    };
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [key, entry] of this.entries.entries()) {
      if (now > entry.expiresAtMs) {
        this.entries.delete(key);
      }
    }
  }
}
