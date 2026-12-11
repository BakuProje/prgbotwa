import { proto, unwrapMessage, type Proto } from 'zapo-js';

/**
 * Extracts a human-readable preview string from a WhatsApp Proto.IMessage.
 */
export function describeProtoMessage(rawMessage: Proto.IMessage | undefined): string {
  if (!rawMessage) return '';
  let msg = unwrapMessage(rawMessage);

  if (msg.editedMessage?.message) {
    msg = unwrapMessage(msg.editedMessage.message);
  } else if (msg.protocolMessage?.editedMessage) {
    msg = unwrapMessage(msg.protocolMessage.editedMessage);
  }

  if (msg.conversation) return msg.conversation;
  if (msg.extendedTextMessage?.text) return msg.extendedTextMessage.text;

  if (msg.interactiveMessage) {
    const title = msg.interactiveMessage.header?.title;
    const body = msg.interactiveMessage.body?.text;
    const btn = msg.interactiveMessage.nativeFlowMessage?.buttons?.[0]?.name;
    if (body) return title ? `${title}\n${body}` : body;
    if (title) return title;
    if (btn === 'cta_copy') return '[Pesan OTP Salin]';
    return '[Pesan Interaktif]';
  }

  if (msg.buttonsMessage?.contentText) return msg.buttonsMessage.contentText;
  if (msg.listMessage?.description || msg.listMessage?.title) {
    return msg.listMessage.description ?? msg.listMessage.title ?? '[Daftar Menu]';
  }
  if (msg.templateMessage?.hydratedTemplate?.hydratedContentText) {
    return msg.templateMessage.hydratedTemplate.hydratedContentText;
  }
  if (msg.templateMessage?.hydratedFourRowTemplate?.hydratedContentText) {
    return msg.templateMessage.hydratedFourRowTemplate.hydratedContentText;
  }

  if (msg.imageMessage) {
    return msg.imageMessage.caption ? `[Gambar] ${msg.imageMessage.caption}` : '[Gambar]';
  }
  if (msg.videoMessage) {
    return msg.videoMessage.caption ? `[Video] ${msg.videoMessage.caption}` : '[Video]';
  }
  if (msg.ptvMessage) {
    return msg.ptvMessage.caption ? `[Pesan Video] ${msg.ptvMessage.caption}` : '[Pesan Video]';
  }
  if (msg.documentMessage) {
    const file = msg.documentMessage.fileName ?? msg.documentMessage.title ?? 'Dokumen';
    return `[Dokumen: ${file}]`;
  }
  if (msg.audioMessage) {
    return msg.audioMessage.ptt ? '[Pesan Suara]' : '[Audio]';
  }
  if (msg.stickerMessage) return '[Stiker]';
  if (msg.locationMessage) return '[Lokasi]';
  if (msg.liveLocationMessage) return '[Lokasi Terkini]';
  if (msg.contactMessage) return `[Kontak: ${msg.contactMessage.displayName ?? ''}]`.trim();
  if (msg.pollCreationMessage || msg.pollCreationMessageV2 || msg.pollCreationMessageV3) {
    return `[Polling] ${msg.pollCreationMessage?.name ?? msg.pollCreationMessageV3?.name ?? ''}`.trim();
  }
  if (msg.reactionMessage) return `[Reaksi ${msg.reactionMessage.text ?? ''}]`.trim();
  if (msg.call || msg.callLogMesssage) return '[Panggilan]';
  if (msg.protocolMessage) return '[Pesan Sistem]';

  return '[Pesan]';
}

/**
 * Returns true if the message only carries system/protocol metadata (such as
 * history sync, security notification sync, or app-state key shares) and has
 * no user-visible chat payload or edit content.
 */
export function isProtocolOnlyMessage(rawMessage: Proto.IMessage | undefined): boolean {
  if (!rawMessage) return false;
  const msg = unwrapMessage(rawMessage);
  if (msg.editedMessage?.message || msg.protocolMessage?.editedMessage) {
    return false;
  }
  return Boolean(msg.protocolMessage && describeProtoMessage(msg) === '[Pesan Sistem]');
}

/**
 * Decodes serialized protobuf `messageBytes` and checks whether it is a
 * protocol/system-only record that should be hidden from chat history.
 */
export function isProtocolOnlyMessageBytes(bytes: Uint8Array | undefined): boolean {
  if (!bytes || bytes.byteLength === 0) return false;
  try {
    return isProtocolOnlyMessage(proto.Message.decode(bytes));
  } catch {
    return false;
  }
}

export interface StoredMessageCard {
  readonly header?: string;
  readonly body: string;
  readonly footer?: string;
  readonly buttonText?: string;
  readonly copyCode?: string;
  readonly buttonUrl?: string;
}

/**
 * Extracts structured card metadata (header, body, footer, copy button) from
 * serialized protobuf `messageBytes` for rich rendering in the Obrolan view.
 */
export function decodeStoredMessageCard(bytes: Uint8Array | undefined): StoredMessageCard | null {
  if (!bytes || bytes.byteLength === 0) return null;
  try {
    let msg = unwrapMessage(proto.Message.decode(bytes));
    if (msg.editedMessage?.message) msg = unwrapMessage(msg.editedMessage.message);
    if (msg.interactiveMessage) {
      const header = msg.interactiveMessage.header?.title?.trim() || undefined;
      const body = msg.interactiveMessage.body?.text?.trim() || '';
      const footer = msg.interactiveMessage.footer?.text?.trim() || undefined;
      const firstBtn = msg.interactiveMessage.nativeFlowMessage?.buttons?.[0];
      let buttonText: string | undefined;
      let copyCode: string | undefined;
      let buttonUrl: string | undefined;
      if (firstBtn?.buttonParamsJson) {
        try {
          const parsed = JSON.parse(firstBtn.buttonParamsJson) as Record<string, unknown>;
          if (typeof parsed.display_text === 'string' && parsed.display_text.trim()) {
            buttonText = parsed.display_text.trim();
          }
          if (typeof parsed.copy_code === 'string' && parsed.copy_code.trim()) {
            copyCode = parsed.copy_code.trim();
          }
          if (typeof parsed.url === 'string' && parsed.url.trim()) {
            buttonUrl = parsed.url.trim();
          }
        } catch {
          // ignore invalid buttonParamsJson
        }
      }
      if (!buttonText && firstBtn?.name === 'cta_copy') {
        buttonText = 'SALIN KODE';
      } else if (!buttonText && (firstBtn?.name === 'cta_url' || firstBtn?.name === 'quick_reply')) {
        buttonText = 'AKTIVASI AKUN';
      }
      return { header, body, footer, buttonText, copyCode, buttonUrl };
    }
    if (msg.buttonsMessage) {
      let copyCode: string | undefined;
      const firstBtn = msg.buttonsMessage.buttons?.[0];
      if (firstBtn?.nativeFlowInfo?.paramsJson) {
        try {
          const parsed = JSON.parse(firstBtn.nativeFlowInfo.paramsJson) as Record<string, unknown>;
          if (typeof parsed.copy_code === 'string' && parsed.copy_code.trim()) {
            copyCode = parsed.copy_code.trim();
          }
        } catch {
          // ignore malformed paramsJson
        }
      }
      return {
        header: msg.buttonsMessage.text ?? undefined,
        body: msg.buttonsMessage.contentText ?? '',
        footer: msg.buttonsMessage.footerText ?? undefined,
        buttonText: firstBtn?.buttonText?.displayText ?? undefined,
        copyCode,
      };
    }
    if (msg.templateMessage?.hydratedFourRowTemplate) {
      const tpl = msg.templateMessage.hydratedFourRowTemplate;
      const firstUrl = tpl.hydratedButtons?.[0]?.urlButton;
      const copyMatch = firstUrl?.url?.match(/\/otp\/copy\/([^/?#]+)/);
      return {
        header: tpl.hydratedTitleText ?? undefined,
        body: tpl.hydratedContentText ?? '',
        footer: tpl.hydratedFooterText ?? undefined,
        buttonText: firstUrl?.displayText ?? undefined,
        copyCode: copyMatch ? decodeURIComponent(copyMatch[1]) : undefined,
        buttonUrl: copyMatch ? undefined : (firstUrl?.url ?? undefined),
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Decodes serialized protobuf `messageBytes` from SQLite into a readable preview.
 */
export function decodeStoredMessageBytes(bytes: Uint8Array | undefined): string {
  if (!bytes || bytes.byteLength === 0) return '';
  try {
    const decoded = proto.Message.decode(bytes);
    return describeProtoMessage(decoded);
  } catch {
    return '[Pesan tidak dapat didekode]';
  }
}
