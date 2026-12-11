import type { WabaConfig } from '../config';

export interface WabaSendButtonInput {
  readonly toDigits: string;
  readonly mode: 'otp' | 'activation';
  readonly code: string;
  readonly token?: string;
  readonly urlSuffix?: string;
}

export interface WabaSendResult {
  readonly messageId: string;
  readonly raw: unknown;
}

/**
 * Returns true when Meta WhatsApp Cloud API (WABA) credentials are configured.
 */
export function isWabaConfigured(waba: WabaConfig): boolean {
  return Boolean(waba.phoneNumberId && waba.accessToken);
}

/**
 * Builds the Meta WhatsApp Cloud API template payload with native copy_code / url buttons.
 */
export function buildWabaTemplatePayload(
  waba: WabaConfig,
  input: WabaSendButtonInput
): Record<string, unknown> {
  const isActivation = input.mode === 'activation';
  const templateName = isActivation ? waba.activationTemplateName : waba.otpTemplateName;

  const components: Array<Record<string, unknown>> = [
    {
      type: 'body',
      parameters: [
        {
          type: 'text',
          text: input.code,
        },
      ],
    },
  ];

  if (!isActivation) {
    components.push({
      type: 'button',
      sub_type: 'copy_code',
      index: '0',
      parameters: [
        {
          type: 'coupon_code',
          coupon_code: input.code,
        },
      ],
    });
  }

  const suffix = input.urlSuffix?.trim();
  if (suffix) {
    components.push({
      type: 'button',
      sub_type: 'url',
      index: isActivation ? '0' : '1',
      parameters: [
        {
          type: 'text',
          text: suffix,
        },
      ],
    });
  }

  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: input.toDigits,
    type: 'template',
    template: {
      name: templateName,
      language: { code: waba.templateLang },
      components,
    },
  };
}

/**
 * Sends a WhatsApp template message with native buttons through Meta's official Cloud API.
 */
export async function sendWabaTemplateMessage(
  waba: WabaConfig,
  input: WabaSendButtonInput,
  fetchImpl: typeof fetch = fetch
): Promise<WabaSendResult> {
  if (!isWabaConfigured(waba)) {
    throw new Error('WABA Cloud API belum dikonfigurasi (WABA_PHONE_NUMBER_ID / WABA_ACCESS_TOKEN kosong).');
  }
  const url = `https://graph.facebook.com/${encodeURIComponent(waba.apiVersion)}/${encodeURIComponent(waba.phoneNumberId)}/messages`;
  const payload = buildWabaTemplatePayload(waba, input);

  const response = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${waba.accessToken}`,
    },
    body: JSON.stringify(payload),
  });

  const raw = (await response.json().catch(() => ({}))) as {
    messages?: Array<{ id?: string }>;
    error?: { message?: string; code?: number };
  };
  if (!response.ok) {
    const errMsg = raw.error?.message || `HTTP ${response.status}`;
    throw new Error(`WABA Cloud API gagal: ${errMsg}`);
  }
  const messageId = raw.messages?.[0]?.id || `waba-${Date.now()}`;
  return { messageId, raw };
}
