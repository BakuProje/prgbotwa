export function renderDashboardHtml(botName: string, requireApiKey: boolean): string {
  const safeBotName = botName.replace(/[<>&"']/g, '');
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeBotName}</title>
  <link rel="icon" type="image/png" href="/favicon.png" />
  <link rel="shortcut icon" href="/favicon.ico" />
  <style>
    :root {
      --bg: #ffffff;
      --surface: #f6f6f6;
      --ink: #0a0a0a;
      --muted: #666666;
      --line: #e5e5e5;
    }
    * {
      box-sizing: border-box;
      scrollbar-width: none;
      -ms-overflow-style: none;
    }
    *::-webkit-scrollbar {
      display: none;
      width: 0;
      height: 0;
    }
    html, body {
      height: 100%;
    }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif;
      line-height: 1.5;
    }
    .app-shell {
      min-height: 100vh;
      display: flex;
      flex-direction: row;
    }

    .conn-pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 5px 13px;
      border-radius: 999px;
      font-size: 0.78rem;
      font-weight: 700;
      border: 1.5px solid var(--ink);
      background: var(--bg);
      color: var(--ink);
    }
    .conn-pill.online {
      background: var(--ink);
      color: var(--bg);
    }
    .conn-pill.disconnected {
      border-style: dashed;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      border: 1.5px solid currentColor;
      display: inline-block;
    }
    .conn-pill.online .dot { background: var(--bg); }
    .conn-pill.waiting .dot { background: var(--ink); }

    /* Views */
    .tab-view {
      display: none;
      flex: 1;
      min-width: 0;
    }
    .tab-view.active {
      display: block;
    }
    .tab-pad {
      width: 100%;
      max-width: 1200px;
      margin: 0 auto;
      padding: 28px 28px 40px;
    }
    #tab-chats.active {
      display: flex;
      flex-direction: column;
      flex: 1;
      height: 100vh;
      max-height: 100vh;
      min-height: 520px;
      overflow: hidden;
    }

    .split {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
      gap: 32px;
      align-items: start;
    }
    .section-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 16px;
    }
    .section-head h2 {
      margin: 0;
      font-size: 1.25rem;
      font-weight: 800;
    }
    .section-sub {
      font-size: 0.84rem;
      color: var(--muted);
    }
    .section-title {
      font-size: 0.78rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--muted);
      margin: 0 0 12px;
    }

    /* Forms & Buttons */
    label {
      display: block;
      font-size: 0.8rem;
      font-weight: 700;
      color: var(--muted);
      margin: 12px 0 5px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    input, textarea, select {
      width: 100%;
      border: 1.5px solid #d4d4d4;
      border-radius: 12px;
      background: var(--bg);
      color: var(--ink);
      padding: 9px 12px;
      font-size: 0.9rem;
      font-family: inherit;
      transition: border-color 0.15s ease;
    }
    input:focus, textarea:focus, select:focus {
      outline: none;
      border-color: var(--ink);
    }
    .row { display: flex; gap: 8px; align-items: center; }
    .row > * { flex: 1; }
    .row > button, .row > .shrink { flex: 0 0 auto; }

    button.btn {
      cursor: pointer;
      border: 1.5px solid var(--ink);
      background: var(--ink);
      color: var(--bg);
      border-radius: 999px;
      font-weight: 700;
      font-size: 0.82rem;
      padding: 8px 16px;
      transition: opacity 0.15s ease, transform 0.1s ease;
      white-space: nowrap;
    }
    button.btn:hover { opacity: 0.88; }
    button.btn:active { transform: scale(0.98); }
    button.btn.ghost {
      background: var(--bg);
      color: var(--ink);
    }
    button.btn.ghost:hover { background: var(--surface); opacity: 1; }
    button.btn.sm {
      padding: 6px 12px;
      font-size: 0.76rem;
    }
    button.btn.copied {
      background: #16a34a;
      border-color: #16a34a;
      color: #ffffff;
    }

    .seg-group {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    .seg-btn {
      cursor: pointer;
      border: 1.5px solid #d4d4d4;
      background: var(--bg);
      color: var(--ink);
      border-radius: 10px;
      padding: 8px 12px;
      font-size: 0.85rem;
      font-weight: 700;
      text-align: center;
    }
    .seg-btn.active {
      background: var(--ink);
      color: var(--bg);
      border-color: var(--ink);
    }

    .msg-banner {
      margin-top: 10px;
      padding: 9px 12px;
      border-radius: 10px;
      font-size: 0.84rem;
      display: none;
      word-break: break-word;
    }
    .msg-banner.ok { display: block; background: var(--surface); color: var(--ink); }
    .msg-banner.err { display: block; background: var(--ink); color: var(--bg); }

    /* Session Cards (Dashboard Grid) */
    .session-list {
      margin-top: 18px;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
      gap: 18px;
      align-items: stretch;
    }
    .session-card {
      background: var(--bg);
      border: 1px solid var(--line);
      border-radius: 20px;
      padding: 18px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.05);
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .sc-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .sc-title {
      font-size: 1.05rem;
      font-weight: 800;
      letter-spacing: -0.01em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .sc-dark {
      background: #0e1014;
      color: #ffffff;
      border-radius: 14px;
      padding: 14px 16px;
    }
    .sc-dark-label {
      text-align: center;
      font-size: 0.68rem;
      font-weight: 700;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: #9ca3af;
    }
    .sc-dark-clock {
      text-align: center;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 1.78rem;
      font-weight: 800;
      letter-spacing: 0.06em;
      margin: 4px 0 10px;
      color: #ffffff;
    }
    .sc-divider-dark {
      border-top: 1px dashed rgba(255, 255, 255, 0.18);
      margin: 8px 0;
    }
    .sc-kv-dark {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      font-size: 0.8rem;
      padding: 2px 0;
    }
    .sc-kv-dark span:first-child { color: #9ca3af; }
    .sc-kv-dark strong { color: #ffffff; font-weight: 700; }
    .sc-summary {
      background: #fafafa;
      border: 1px solid #ececec;
      border-radius: 14px;
      padding: 11px 14px;
    }
    .sc-kv-light {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      font-size: 0.82rem;
      padding: 2px 0;
      color: var(--muted);
    }
    .sc-kv-light strong { color: var(--ink); font-weight: 700; }
    .sc-divider-light {
      border-top: 1px dashed #e0e0e0;
      margin: 7px 0;
    }
    .sc-kv-total {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 0.9rem;
      font-weight: 800;
      color: var(--ink);
    }
    .sc-note {
      font-size: 0.78rem;
      color: var(--muted);
      min-height: 18px;
    }
    .sc-actions {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 8px;
      margin-top: auto;
    }
    .sc-btn {
      cursor: pointer;
      border: 1.2px solid #d4d4d4;
      background: var(--bg);
      color: var(--ink);
      border-radius: 10px;
      padding: 9px 10px;
      font-size: 0.8rem;
      font-weight: 700;
      text-align: center;
      transition: background 0.14s ease, opacity 0.14s ease;
    }
    .sc-btn:hover { background: var(--surface); border-color: var(--ink); }
    .sc-btn.primary {
      background: var(--ink);
      color: var(--bg);
      border-color: var(--ink);
    }
    .sc-btn.primary:hover { opacity: 0.88; background: var(--ink); }
    .sc-btn.danger {
      background: #dc2626;
      color: #ffffff;
      border-color: #dc2626;
    }
    .sc-btn.danger:hover { opacity: 0.9; background: #dc2626; border-color: #dc2626; }
    .empty-state {
      grid-column: 1 / -1;
      padding: 36px 16px;
      text-align: center;
      background: var(--surface);
      border-radius: 16px;
      margin-top: 6px;
      color: var(--muted);
    }

    /* QR & Pairing Modal */
    .qr-area {
      padding: 18px;
      border-radius: 16px;
      background: var(--surface);
      text-align: center;
      min-height: 210px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 10px;
    }
    .qr-area img {
      max-width: 215px;
      border-radius: 12px;
      background: var(--bg);
      padding: 6px;
      border: 1px solid var(--line);
    }
    .pair-code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 1.75rem;
      font-weight: 800;
      letter-spacing: 0.16em;
      padding: 8px 14px;
    }

    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(17, 17, 17, 0.42);
      backdrop-filter: blur(4px);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 18px;
      z-index: 100;
    }
    .modal-backdrop.open { display: flex; }
    .modal-card {
      width: 100%;
      max-width: 440px;
      background: var(--bg);
      border: 1.5px solid var(--ink);
      border-radius: 22px;
      padding: 24px;
      box-shadow: 0 22px 54px rgba(0, 0, 0, 0.16);
      animation: modalPop 0.14s ease-out;
    }
    .modal-card.sm { max-width: 400px; }
    .modal-card.wide {
      max-width: 500px;
      max-height: 90vh;
      overflow-y: auto;
    }
    @keyframes modalPop {
      from { opacity: 0; transform: translateY(6px) scale(0.985); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    .btn.danger {
      background: var(--danger);
      color: var(--bg);
      border-color: var(--danger);
    }
    .btn.danger:hover {
      background: #9f1212;
      border-color: #9f1212;
    }

    /* Kunci API & Referensi Peran (Manga Minimalis) */
    .api-key-list {
      margin-top: 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .api-key-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 15px 18px;
      border: 1px solid var(--line);
      border-radius: 16px;
      background: var(--bg);
      box-shadow: 0 3px 12px rgba(0, 0, 0, 0.03);
    }
    .api-key-main { min-width: 240px; flex: 1; }
    .api-key-title {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      font-weight: 800;
      font-size: 0.98rem;
    }
    .api-key-code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.78rem;
      background: var(--surface);
      border: 1px solid var(--line);
      padding: 2px 9px;
      border-radius: 999px;
      color: var(--ink);
    }
    .role-badge {
      display: inline-block;
      font-size: 0.7rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      padding: 2px 9px;
      border-radius: 999px;
      border: 1.2px solid var(--ink);
      background: var(--bg);
      color: var(--ink);
    }
    .role-badge.admin { background: var(--ink); color: var(--bg); }
    .role-badge.operator { background: #f3f4f6; color: var(--ink); }
    .role-badge.viewer { border-style: dashed; color: var(--muted); }
    .api-key-meta {
      margin-top: 6px;
      display: flex;
      flex-wrap: wrap;
      gap: 14px;
      font-size: 0.8rem;
      color: var(--muted);
    }
    .api-key-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .role-ref-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 12px;
      margin-top: 10px;
    }
    .role-ref-item {
      padding: 12px 14px;
      border-radius: 14px;
      background: var(--surface);
      border: 1px solid var(--line);
    }
    .role-ref-desc {
      margin-top: 6px;
      font-size: 0.82rem;
      color: var(--muted);
    }
    .session-chip-group {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 6px;
    }
    .session-chip {
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 12px;
      border-radius: 999px;
      border: 1.5px solid #d4d4d4;
      font-size: 0.8rem;
      font-weight: 700;
      background: var(--bg);
      color: var(--muted);
      user-select: none;
    }
    .session-chip.selected {
      border-color: var(--ink);
      background: var(--ink);
      color: var(--bg);
    }
    .field-hint {
      font-size: 0.75rem;
      color: var(--muted);
      margin-top: 4px;
      line-height: 1.4;
    }
    .new-key-reveal {
      margin-top: 12px;
      padding: 12px 14px;
      border-radius: 14px;
      border: 1.5px solid var(--ink);
      background: var(--surface);
      display: none;
      gap: 10px;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
    }
    .new-key-reveal.open { display: flex; }
    .modal-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 16px;
    }
    .modal-head-left {
      display: flex;
      align-items: center;
      gap: 11px;
      min-width: 0;
    }
    .modal-badge {
      width: 36px;
      height: 36px;
      border-radius: 12px;
      border: 1.5px solid var(--ink);
      background: var(--surface);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .modal-badge svg {
      width: 18px;
      height: 18px;
      stroke: var(--ink);
      fill: none;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .modal-head h3 { margin: 0; font-size: 1.06rem; font-weight: 800; letter-spacing: -0.01em; }
    .icon-close {
      cursor: pointer;
      width: 34px;
      height: 34px;
      border-radius: 50%;
      border: 1px solid var(--line);
      background: var(--bg);
      color: var(--ink);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      transition: background 0.14s ease, border-color 0.14s ease;
    }
    .icon-close:hover { background: var(--surface); border-color: var(--ink); }
    .icon-close svg {
      width: 16px;
      height: 16px;
      stroke: currentColor;
      fill: none;
      stroke-width: 2.2;
      stroke-linecap: round;
    }
    .choice-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin-top: 14px;
    }
    .choice-btn {
      cursor: pointer;
      border: 1.5px solid var(--ink);
      background: var(--bg);
      color: var(--ink);
      border-radius: 18px;
      padding: 20px 14px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      text-align: center;
      transition: transform 0.14s ease, background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
    }
    .choice-btn:hover {
      background: var(--ink);
      color: var(--bg);
      transform: translateY(-2px);
      box-shadow: 0 10px 24px rgba(0, 0, 0, 0.12);
    }
    .choice-icon {
      width: 50px;
      height: 50px;
      border-radius: 14px;
      border: 1.5px solid var(--line);
      background: var(--surface);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: background 0.15s ease, border-color 0.15s ease;
    }
    .choice-btn:hover .choice-icon {
      background: rgba(255, 255, 255, 0.14);
      border-color: rgba(255, 255, 255, 0.32);
    }
    .choice-btn svg {
      width: 24px;
      height: 24px;
      stroke: currentColor;
      fill: none;
      stroke-width: 1.9;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .choice-btn strong { font-size: 0.94rem; font-weight: 800; }
    .choice-btn span { font-size: 0.75rem; opacity: 0.72; line-height: 1.35; }
    .modal-footer-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-top: 16px;
      padding-top: 14px;
      border-top: 1px solid var(--line);
    }
    .btn-inline-ico {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .btn-inline-ico svg {
      width: 15px;
      height: 15px;
      stroke: currentColor;
      fill: none;
      stroke-width: 2.1;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .confirm-body {
      display: flex;
      align-items: flex-start;
      gap: 14px;
    }
    .confirm-icon {
      width: 44px;
      height: 44px;
      border-radius: 14px;
      border: 1.5px solid var(--ink);
      background: var(--surface);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .confirm-icon.danger {
      border-color: var(--danger);
      background: rgba(185, 28, 28, 0.08);
      color: var(--danger);
    }
    .confirm-icon svg {
      width: 21px;
      height: 21px;
      stroke: currentColor;
      fill: none;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .confirm-title {
      margin: 0;
      font-size: 1.02rem;
      font-weight: 800;
      line-height: 1.3;
    }
    .confirm-desc {
      margin: 6px 0 0;
      font-size: 0.86rem;
      color: var(--muted);
      line-height: 1.5;
    }
    .confirm-actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-top: 20px;
    }

    /* FULL DESKTOP OBROLAN (OPENWA STYLE IN MONOCHROME MANGA) */
    .obrolan-shell {
      display: grid;
      grid-template-columns: 350px 1fr;
      flex: 1;
      height: 100%;
      min-height: 0;
      width: 100%;
      overflow: hidden;
      background: var(--bg);
    }
    @media (max-width: 820px) {
      #tab-chats.active { height: auto; max-height: none; min-height: 75vh; overflow: visible; }
      .obrolan-shell { grid-template-columns: 1fr; overflow: visible; }
    }
    .obrolan-sidebar {
      border-right: 1.5px solid var(--ink);
      display: flex;
      flex-direction: column;
      height: 100%;
      min-height: 0;
      overflow: hidden;
      background: var(--bg);
    }
    @media (max-width: 820px) {
      .obrolan-sidebar { border-right: none; border-bottom: 1.5px solid var(--ink); max-height: 360px; }
    }
    .sidebar-top {
      padding: 12px 14px 10px;
      border-bottom: 1px solid var(--line);
    }
    .wa-session-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 10px;
    }
    .wa-session-user {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
      flex: 1;
    }
    .wa-avatar-wrap {
      position: relative;
      width: 40px;
      height: 40px;
      flex: 0 0 40px;
    }
    .wa-status-dot {
      position: absolute;
      right: -1px;
      bottom: -1px;
      width: 11px;
      height: 11px;
      border-radius: 50%;
      border: 2px solid var(--bg);
      background: #a3a3a3;
    }
    .wa-status-dot.online { background: #16a34a; }
    .wa-session-info { min-width: 0; flex: 1; }
    .wa-session-name {
      font-weight: 800;
      font-size: 0.94rem;
      line-height: 1.25;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .wa-session-id {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.72rem;
      color: var(--muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .wa-session-controls {
      display: flex;
      align-items: center;
      gap: 6px;
      flex: 0 0 auto;
    }
    .wa-session-select {
      width: auto;
      max-width: 132px;
      padding: 5px 8px;
      font-size: 0.76rem;
      font-weight: 700;
      border-radius: 999px;
      border: 1.5px solid #d4d4d4;
      background: var(--bg);
      color: var(--ink);
    }
    .wa-icon-btn {
      cursor: pointer;
      width: 34px;
      height: 34px;
      border-radius: 10px;
      border: 1.4px solid #d4d4d4;
      background: var(--bg);
      color: var(--ink);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
    }
    .wa-icon-btn:hover { border-color: var(--ink); background: var(--surface); }
    .wa-icon-btn.danger:hover { border-color: #dc2626; color: #dc2626; background: #fef2f2; }
    .wa-icon-btn svg {
      width: 16px;
      height: 16px;
      stroke: currentColor;
      fill: none;
      stroke-width: 1.85;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .scope-tabs {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 4px;
      margin: 0 0 10px;
      background: #f4f4f5;
      border-radius: 10px;
      padding: 3px;
    }
    .scope-btn {
      cursor: pointer;
      border: none;
      background: transparent;
      color: var(--muted);
      font-size: 0.82rem;
      font-weight: 700;
      padding: 6px 8px;
      border-radius: 8px;
    }
    .scope-btn.active {
      background: var(--bg);
      color: var(--ink);
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
    }
    .wa-search-box {
      position: relative;
      display: flex;
      align-items: center;
    }
    .wa-search-box svg {
      position: absolute;
      left: 11px;
      width: 15px;
      height: 15px;
      stroke: var(--muted);
      fill: none;
      stroke-width: 2;
      pointer-events: none;
    }
    .wa-search-box input {
      padding-left: 33px;
      padding-top: 8px;
      padding-bottom: 8px;
      border-radius: 10px;
      font-size: 0.86rem;
    }
    .filter-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 8px;
    }
    .filter-pill {
      cursor: pointer;
      border: 1px solid #d4d4d4;
      background: var(--bg);
      color: var(--muted);
      border-radius: 999px;
      padding: 4px 10px;
      font-size: 0.74rem;
      font-weight: 600;
    }
    .filter-pill:hover { border-color: var(--ink); color: var(--ink); }
    .filter-pill.active {
      background: var(--ink);
      color: var(--bg);
      border-color: var(--ink);
    }
    .chat-list {
      flex: 1;
      overflow-y: auto;
      padding: 6px 8px 16px;
    }
    .chat-item {
      padding: 10px 10px;
      border-radius: 12px;
      cursor: pointer;
      display: flex;
      gap: 11px;
      align-items: center;
      margin-bottom: 2px;
    }
    .chat-item:hover { background: var(--surface); }
    .chat-item.active {
      background: var(--ink);
      color: var(--bg);
    }
    .avatar-circle {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      flex: 0 0 40px;
      border: 1.5px solid #d4d4d4;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 0.82rem;
      overflow: hidden;
      background: #f5f5f5;
      color: #404040;
    }
    .chat-item.active .avatar-circle {
      background: #222222;
      border-color: #404040;
      color: #ffffff;
    }
    .avatar-circle svg {
      width: 20px;
      height: 20px;
      stroke: currentColor;
      fill: none;
      stroke-width: 1.8;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .avatar-circle img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .chat-meta { min-width: 0; flex: 1; }
    .chat-top {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 6px;
    }
    .chat-name {
      font-weight: 700;
      font-size: 0.9rem;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .chat-time { font-size: 0.71rem; opacity: 0.72; flex: 0 0 auto; }
    .chat-preview {
      font-size: 0.79rem;
      opacity: 0.76;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .tag-pill {
      display: inline-block;
      font-size: 0.64rem;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 999px;
      border: 1px solid currentColor;
      margin-left: 5px;
    }

    /* Right Thread Pane */
    .obrolan-main {
      display: flex;
      flex-direction: column;
      height: 100%;
      min-height: 0;
      overflow: hidden;
      background: var(--bg);
      position: relative;
    }
    .chat-empty-desktop {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 32px 20px;
      color: var(--muted);
    }
    .chat-empty-desktop svg {
      width: 48px;
      height: 48px;
      stroke: var(--ink);
      fill: none;
      stroke-width: 1.5;
      margin-bottom: 12px;
      opacity: 0.45;
    }
    .chat-empty-desktop h3 {
      margin: 0 0 4px;
      color: var(--ink);
      font-size: 1.1rem;
    }
    .chat-thread-wrap {
      display: none;
      flex-direction: column;
      flex: 1;
      height: 100%;
      min-height: 0;
      overflow: hidden;
    }
    .chat-thread-wrap.open { display: flex; }
    .chat-thread-head {
      flex: 0 0 auto;
      padding: 12px 20px;
      border-bottom: 1px solid var(--line);
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      background: var(--bg);
    }
    .chat-head-info {
      display: flex;
      align-items: center;
      gap: 12px;
      cursor: pointer;
    }
    .chat-messages {
      flex: 1 1 auto;
      min-height: 0;
      padding: 16px 24px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 8px;
      background: var(--bg);
    }
    .date-sep {
      align-self: center;
      font-size: 0.72rem;
      font-weight: 700;
      color: var(--muted);
      background: var(--surface);
      padding: 3px 12px;
      border-radius: 999px;
      margin: 6px 0;
    }
    .bubble {
      max-width: 70%;
      padding: 10px 14px;
      border-radius: 14px;
      font-size: 0.88rem;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .bubble.in {
      align-self: flex-start;
      background: var(--bg);
      color: var(--ink);
      border: 1.5px solid var(--ink);
    }
    .bubble.out {
      align-self: flex-end;
      background: var(--ink);
      color: var(--bg);
    }
    .bubble-meta {
      font-size: 0.68rem;
      opacity: 0.65;
      margin-top: 4px;
      text-align: right;
    }
    .bubble-card-head {
      font-weight: 800;
      font-size: 0.88rem;
      margin-bottom: 4px;
    }
    .bubble-card-foot {
      font-size: 0.74rem;
      opacity: 0.72;
      margin-top: 6px;
    }
    .bubble-card-btn {
      cursor: pointer;
      display: block;
      width: 100%;
      margin-top: 9px;
      padding: 7px 10px 2px;
      border: none;
      border-top: 1px solid rgba(128, 128, 128, 0.35);
      background: transparent;
      color: inherit;
      font-weight: 800;
      font-size: 0.82rem;
      text-align: center;
    }
    .bubble-card-btn:hover { opacity: 0.8; }
    .bubble code, .wa-preview-body code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.84em;
      padding: 1px 5px;
      border-radius: 5px;
      background: rgba(128, 128, 128, 0.16);
    }
    .chat-compose {
      flex: 0 0 auto;
      padding: 12px 20px 14px;
      border-top: 1px solid var(--line);
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      background: var(--bg);
    }
    .chat-compose input { flex: 1; min-width: 200px; }

    /* Profile Modal */
    .profile-avatar-lg {
      width: 96px;
      height: 96px;
      border-radius: 50%;
      border: 2px solid var(--ink);
      margin: 0 auto 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 1.8rem;
      font-weight: 800;
      overflow: hidden;
      background: var(--surface);
    }
    .profile-avatar-lg img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .profile-row {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      padding: 9px 0;
      border-bottom: 1px solid var(--line);
      font-size: 0.88rem;
    }
    .profile-row span:first-child { color: var(--muted); }
    .profile-row strong { text-align: right; word-break: break-word; }

    /* Simple WA Preview & API Response */
    .wa-preview {
      border-radius: 16px;
      background: var(--bg);
      border: 1.5px solid var(--ink);
      padding: 16px;
    }
    .wa-preview-title { font-weight: 800; font-size: 0.92rem; }
    .wa-preview-body { margin: 8px 0; font-size: 0.88rem; white-space: pre-wrap; }
    .wa-preview-footer { font-size: 0.78rem; color: var(--muted); font-style: italic; }
    .wa-preview-btn {
      margin-top: 12px;
      padding-top: 10px;
      border-top: 1px solid var(--line);
      text-align: center;
      font-weight: 800;
      font-size: 0.85rem;
    }

    pre {
      background: var(--surface);
      border-radius: 14px;
      padding: 14px;
      overflow-x: auto;
      font-size: 0.82rem;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      line-height: 1.5;
      margin: 12px 0 0;
    }
    .snippet-tabs { display: flex; gap: 8px; margin-top: 14px; flex-wrap: wrap; }

    /* Left Minimalist Manga Sidebar */
    .left-sidebar {
      position: sticky;
      top: 0;
      height: 100vh;
      width: 220px;
      flex: 0 0 220px;
      background: #ffffff;
      border-right: 1.5px solid #e4e4e7;
      padding: 18px 14px 22px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      z-index: 60;
    }
    .sidebar-brand {
      padding: 2px 4px 14px;
      border-bottom: 1px solid var(--line);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .sidebar-logo {
      width: 100%;
      max-width: 186px;
      height: auto;
      display: block;
      object-fit: contain;
    }
    .sidebar-nav {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .tab-btn {
      cursor: pointer;
      border: 1.5px solid transparent;
      background: transparent;
      color: #404040;
      border-radius: 999px;
      padding: 11px 16px;
      width: 100%;
      display: flex;
      flex-direction: row;
      align-items: center;
      justify-content: flex-start;
      gap: 11px;
      font-size: 0.86rem;
      font-weight: 600;
      transition: background 0.16s ease, color 0.16s ease, transform 0.12s ease;
    }
    .tab-btn svg {
      width: 19px;
      height: 19px;
      flex: 0 0 19px;
      stroke: currentColor;
      fill: none;
      stroke-width: 1.85;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .tab-btn:hover { background: #f4f4f5; color: #000000; }
    .tab-btn.active {
      background: #000000;
      color: #ffffff;
      font-weight: 700;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18);
    }
    @media (max-width: 820px) {
      .app-shell { flex-direction: column; }
      .left-sidebar {
        position: sticky;
        top: 0;
        width: 100%;
        height: auto;
        flex: 0 0 auto;
        border-right: none;
        border-bottom: 1.5px solid var(--ink);
        padding: 8px 12px;
        flex-direction: row;
        align-items: center;
        gap: 10px;
      }
      .sidebar-brand {
        padding: 0;
        border-bottom: none;
        flex: 0 0 auto;
      }
      .sidebar-logo {
        max-width: 96px;
      }
      .sidebar-nav {
        flex-direction: row;
        flex: 1;
        justify-content: flex-end;
        gap: 4px;
      }
      .tab-btn {
        flex-direction: column;
        justify-content: center;
        padding: 7px 10px;
        gap: 3px;
        width: auto;
        font-size: 0.7rem;
      }
    }
  </style>
</head>
<body>
  <div class="app-shell">
    <!-- LEFT SIDEBAR NAVIGATION -->
    <aside class="left-sidebar" aria-label="Sidebar Navigasi">
      <div class="sidebar-brand">
        <img src="/assets/prg-logo.png" alt="${safeBotName}" class="sidebar-logo" />
      </div>
      <nav class="sidebar-nav" aria-label="Navigasi Dashboard">
        <button type="button" class="tab-btn active" data-tab="status" onclick="switchTab('status')">
          <svg viewBox="0 0 24 24">
            <rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/>
            <rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/>
            <rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/>
            <rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/>
          </svg>
          <span>Dashboard</span>
        </button>
        <button type="button" class="tab-btn" data-tab="chats" onclick="switchTab('chats')">
          <svg viewBox="0 0 24 24">
            <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.5 0-2.9-.38-4.12-1.05L3 20.5l1.55-5.38A8.5 8.5 0 1 1 21 11.5z"/>
            <path d="M8.5 10.5h7"/>
            <path d="M8.5 13.8h4.5"/>
          </svg>
          <span>Obrolan</span>
        </button>
        <button type="button" class="tab-btn" data-tab="otp" onclick="switchTab('otp')">
          <svg viewBox="0 0 24 24">
            <path d="M12 2.5 4.5 5.5v6c0 5 3.2 8.7 7.5 10 4.3-1.3 7.5-5 7.5-10v-6L12 2.5z"/>
            <path d="m9.2 12.2 2 2 3.8-4"/>
          </svg>
          <span>OTP</span>
        </button>
        <button type="button" class="tab-btn" data-tab="api" onclick="switchTab('api')">
          <svg viewBox="0 0 24 24">
            <path d="m8 8-5 4 5 4"/>
            <path d="m16 8 5 4-5 4"/>
            <path d="m13.5 5-3 14"/>
          </svg>
          <span>API</span>
        </button>
      </nav>
    </aside>

    <!-- TAB 1: DASHBOARD -->
    <main id="tab-status" class="tab-view active">
      <div class="tab-pad">
        <div class="section-head">
          <div>
            <h2>Dashboard</h2>
            <div class="section-sub">Kelola sesi WhatsApp, status koneksi, QR Code &amp; Pairing Code Anda</div>
          </div>
          <button type="button" class="btn" onclick="openCreateSessionModal()">Sesi Baru</button>
        </div>

        <div class="row" style="gap:10px; flex-wrap:wrap;">
          <input id="sessionSearch" name="prg_session_search" type="search" autocomplete="off" placeholder="Cari sesi..." oninput="renderSessionList()" style="min-width:200px;" />
          <select id="sessionFilter" onchange="renderSessionList()" style="max-width:200px;">
            <option value="all">Semua Status</option>
            <option value="connected">Terhubung</option>
            <option value="waiting">Menunggu Tautan</option>
            <option value="disconnected">Terputus / Berhenti</option>
          </select>
        </div>

        <div id="sessionActionMsg" class="msg-banner"></div>
        <div id="sessionList" class="session-list"></div>
      </div>
    </main>

    <!-- TAB 2: OBROLAN FULL DESKTOP -->
    <main id="tab-chats" class="tab-view">
      <div class="obrolan-shell">
        <aside class="obrolan-sidebar">
          <div class="sidebar-top">
            <div class="wa-session-head">
              <div class="wa-session-user">
                <div class="wa-avatar-wrap">
                  <div class="avatar-circle" id="sidebarBotAvatar"></div>
                  <span class="wa-status-dot" id="sidebarBotDot"></span>
                </div>
                <div class="wa-session-info">
                  <div class="wa-session-name" id="sidebarBotName">${safeBotName}</div>
                  <div class="wa-session-id" id="sidebarBotId">Memeriksa sesi...</div>
                </div>
              </div>
              <div class="wa-session-controls">
                <select id="chatSessionSelect" class="wa-session-select" onchange="onChatSessionChange()" aria-label="Pilih Sesi Obrolan"></select>
                <button type="button" class="wa-icon-btn" onclick="loadChats()" title="Refresh Obrolan" aria-label="Refresh Obrolan">
                  <svg viewBox="0 0 24 24"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
                </button>
              </div>
            </div>

            <div class="scope-tabs">
              <button type="button" class="scope-btn active" data-scope="chats" onclick="setChatScope('chats')">Obrolan</button>
              <button type="button" class="scope-btn" data-scope="channels" onclick="setChatScope('channels')">Saluran</button>
            </div>

            <div class="wa-search-box">
              <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
              <input id="chatSearch" type="text" placeholder="Cari obrolan..." oninput="debouncedLoadChats()" />
            </div>

            <div class="filter-pills" id="chatFilterPills">
              <button type="button" class="filter-pill active" data-filter="all" onclick="setChatFilter('all')">Semua</button>
              <button type="button" class="filter-pill" data-filter="unread" onclick="setChatFilter('unread')">Belum dibaca</button>
              <button type="button" class="filter-pill" data-filter="direct" onclick="setChatFilter('direct')">Obrolan 1:1</button>
              <button type="button" class="filter-pill" data-filter="group" onclick="setChatFilter('group')">Grup</button>
            </div>
          </div>

          <div id="chatList" class="chat-list">
            <div style="padding:14px; color:var(--muted); font-size:0.85rem;">Memuat daftar obrolan...</div>
          </div>
        </aside>

        <section class="obrolan-main">
          <div id="chatEmptyState" class="chat-empty-desktop">
            <svg viewBox="0 0 24 24">
              <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.5 0-2.9-.38-4.12-1.05L3 20.5l1.55-5.38A8.5 8.5 0 1 1 21 11.5z"/>
            </svg>
            <h3>Mulai berkirim pesan</h3>
            <div>Pilih percakapan di sebelah kiri untuk membaca, melihat profil, dan membalas.</div>
          </div>

          <div id="chatThreadWrap" class="chat-thread-wrap">
            <div class="chat-thread-head">
              <div class="chat-head-info" onclick="openChatProfileModal()" title="Klik untuk melihat profil">
                <div class="avatar-circle" id="activeChatAvatar"></div>
                <div>
                  <div style="font-weight:800; font-size:0.96rem;" id="activeChatTitle">-</div>
                  <div style="font-family:monospace; font-size:0.75rem; color:var(--muted);" id="activeChatJid">-</div>
                </div>
              </div>
              <div class="row shrink" style="gap:6px;">
                <button type="button" class="btn ghost sm" onclick="openChatProfileModal()">Lihat Profil</button>
                <button type="button" class="btn ghost sm" onclick="refreshActiveChat()">Muat Ulang</button>
              </div>
            </div>

            <div id="chatMessages" class="chat-messages"></div>

            <div class="chat-compose">
              <input id="quickReplyInput" type="text" placeholder="Ketik pesan..." onkeydown="if(event.key==='Enter'){event.preventDefault();sendQuickReply();}" />
              <button type="button" class="btn shrink" onclick="sendQuickReply()">Kirim</button>
              <button type="button" class="btn ghost shrink" onclick="sendQuickOtp()">Kirim OTP</button>
            </div>
            <div id="chatActionMsg" class="msg-banner" style="margin:0 20px 12px;"></div>
          </div>
        </section>
      </div>
    </main>

    <!-- TAB 3: PENGUJI PESAN / OTP -->
    <main id="tab-otp" class="tab-view">
      <div class="tab-pad">
        <div class="section-head">
          <div>
            <h2>Penguji Pesan, OTP &amp; Aktivasi</h2>
            <div class="section-sub">Pilih kirim OTP 6 digit, Link Aktivasi 1-Klik otomatis terverifikasi, atau teks biasa</div>
          </div>
        </div>

        <div class="split">
          <div>
            <h3 class="section-title">Kirim Pesan Uji</h3>
            <form onsubmit="sendTestMessage(event)">
              <label for="otpSessionSelect">Sesi</label>
              <select id="otpSessionSelect"></select>

              <label>Tipe Penerima</label>
              <div class="seg-group">
                <button type="button" class="seg-btn active" id="recipPersonalBtn" onclick="setRecipientType('personal')">Pribadi</button>
                <button type="button" class="seg-btn" id="recipGroupBtn" onclick="setRecipientType('group')">Grup</button>
              </div>

              <label for="toInput" id="toInputLabel">Nomor Telepon Penerima</label>
              <input id="toInput" type="text" required placeholder="+6281234567890 atau 0812..." />

              <label>Tipe Pesan</label>
              <div class="seg-group">
                <button type="button" class="seg-btn active" id="msgTypeOtpBtn" onclick="setMsgTestType('otp')">OTP (6 Digit)</button>
                <button type="button" class="seg-btn" id="msgTypeActivationBtn" onclick="setMsgTestType('activation')">Aktivasi (Button)</button>
                <button type="button" class="seg-btn" id="msgTypeProgressBtn" onclick="setMsgTestType('progress')">Progres 10 Jam</button>
                <button type="button" class="seg-btn" id="msgTypeTextBtn" onclick="setMsgTestType('text')">Teks Biasa</button>
              </div>

              <div id="otpFieldsWrap">
                <div id="otpCodeRowWrap">
                  <label for="codeInput">Kode OTP (kosongkan untuk acak)</label>
                  <div class="row">
                    <input id="codeInput" type="text" placeholder="Contoh: 593849" />
                    <button type="button" class="btn ghost shrink" onclick="fillRandomOtp()">Acak</button>
                  </div>
                </div>

                <div id="activationUrlWrap" style="display:none;">
                  <label for="activationUrlInput">URL Target Button Aktivasi PRG SPIN (opsional)</label>
                  <input id="activationUrlInput" type="text" placeholder="Kosongkan untuk https://prgspin.web.id/verifikasi?token={token}" />
                  <div class="field-hint">Dikirim sebagai tombol CTA URL / Quick Reply (format Aero &amp; Rubby) tanpa menampilkan link URL mentah di isi pesan.</div>
                </div>

                <div id="progressFieldsWrap" style="display:none;">
                  <div class="row">
                    <div>
                      <label for="memberNameInput">Nama Member PRG SPIN (opsional)</label>
                      <input id="memberNameInput" type="text" placeholder="Contoh: Faiz" />
                    </div>
                    <div>
                      <label for="progressHoursInput">Target Progres (Jam)</label>
                      <input id="progressHoursInput" type="number" min="1" step="0.5" value="10" />
                    </div>
                  </div>
                  <label for="progressUrlInput">URL Website PRG SPIN (saat button diklik)</label>
                  <input id="progressUrlInput" type="text" value="https://prgspin.web.id" placeholder="https://prgspin.web.id" />
                </div>

                <div class="row">
                  <div>
                    <label for="headerInput">Header</label>
                    <input id="headerInput" type="text" value="PRG ADMIN SPIN" />
                  </div>
                  <div id="buttonInputWrap" style="display:none;">
                    <label for="buttonInput">Teks Button</label>
                    <input id="buttonInput" type="text" value="SALIN KODE" />
                  </div>
                </div>

                <label for="footerInput">Footer</label>
                <input id="footerInput" type="text" value="${safeBotName}" />
              </div>

              <label for="bodyInput" id="bodyInputLabel">Isi Pesan (opsional untuk template kustom, pakai {code})</label>
              <textarea id="bodyInput" rows="4" placeholder="Kosongkan untuk memakai template PRG ADMIN SPIN..."></textarea>

              <div style="margin-top:14px;">
                <button type="submit" class="btn" style="width:100%;">Kirim Pesan</button>
              </div>
            </form>
            <div id="sendOtpMsg" class="msg-banner"></div>
          </div>

          <div>
            <h3 class="section-title">Pratinjau Pesan</h3>
            <div class="wa-preview" id="waPreviewBox">
              <div id="prevHeader" class="wa-preview-title">PRG ADMIN SPIN</div>
              <div id="prevBody" class="wa-preview-body"></div>
              <div id="prevFooter" class="wa-preview-footer">${safeBotName}</div>
              <div id="prevBtn" class="wa-preview-btn" style="display:none;">AKTIVASI AKUN</div>
            </div>

            <h3 class="section-title" style="margin-top:24px;">Respons API</h3>
            <pre id="apiResponseBox">Kirim pesan untuk melihat respons API</pre>
          </div>
        </div>
      </div>
    </main>

    <!-- TAB 4: KUNCI API -->
    <main id="tab-api" class="tab-view">
      <div class="tab-pad">
        <div class="section-head">
          <div>
            <h2>Kunci API</h2>
            <div class="section-sub">Kelola kunci API untuk autentikasi, peran, dan pembatasan akses</div>
          </div>
          <div class="row shrink" style="gap:8px;">
            <button type="button" class="wa-icon-btn" onclick="loadApiKeys()" title="Refresh Daftar API" aria-label="Refresh Daftar API">
              <svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>
            </button>
            <button type="button" class="btn" onclick="openCreateApiKeyModal()">Buat Kunci API</button>
          </div>
        </div>

        <div id="newKeyRevealBox" class="new-key-reveal">
          <div style="min-width:0; flex:1;">
            <div style="font-size:0.78rem; font-weight:800; text-transform:uppercase; letter-spacing:0.04em;" id="newKeyRevealLabel">Kunci API Baru Dibuat</div>
            <div style="font-family:monospace; font-size:0.86rem; word-break:break-all; margin-top:2px;" id="newKeyRevealValue"></div>
          </div>
          <div class="row shrink" style="gap:6px;">
            <button type="button" class="btn ghost sm" onclick="useRevealedKeyInTester()">Pakai</button>
            <button type="button" class="btn sm" id="copyRevealedKeyBtn" onclick="copyRevealedKey()">Salin</button>
          </div>
        </div>
        <div id="apiKeyManageMsg" class="msg-banner"></div>

        <div id="apiKeyList" class="api-key-list">
          <div style="padding:16px 4px; color:var(--muted); font-size:0.86rem;">Memuat daftar kunci API...</div>
        </div>

        <div style="margin-top:26px;">
          <h3 class="section-title">Referensi Peran</h3>
          <div class="role-ref-grid">
            <div class="role-ref-item">
              <span class="role-badge admin">admin</span>
              <div class="role-ref-desc">Akses penuh ke semua sumber daya</div>
            </div>
            <div class="role-ref-item">
              <span class="role-badge operator">operator</span>
              <div class="role-ref-desc">Manajemen sesi &amp; pesan</div>
            </div>
            <div class="role-ref-item">
              <span class="role-badge viewer">viewer</span>
              <div class="role-ref-desc">Akses hanya-baca</div>
            </div>
          </div>
        </div>

        <div style="margin-top:28px; padding-top:20px; border-top:1px solid var(--line);">
          <h3 class="section-title">Integrasi PRG ADMIN (Header: <code>x-api-key</code>)</h3>
          <div class="row">
            <input id="apiKeyInput" type="password" placeholder="Masukkan atau muat API_KEY..." />
            <button type="button" class="btn ghost shrink" onclick="toggleApiKeyVisibility()" id="toggleKeyBtn">Lihat</button>
            <button type="button" class="btn shrink" id="copyApiKeyBtn" onclick="copyApiKey()">Salin</button>
          </div>
          <div id="apiKeyStatus" class="msg-banner"></div>

          <div class="snippet-tabs">
            <button type="button" class="btn" onclick="showSnippet('fetch')" id="tabFetch">JS Fetch (OTP &amp; Aktivasi)</button>
            <button type="button" class="btn ghost" onclick="showSnippet('progress')" id="tabProgress">Progres 10 Jam</button>
            <button type="button" class="btn ghost" onclick="showSnippet('activation')" id="tabActivation">Aktivasi Button</button>
            <button type="button" class="btn ghost" onclick="showSnippet('prompt')" id="tabPrompt">Prompt PRG SPIN</button>
            <button type="button" class="btn ghost" onclick="showSnippet('php')" id="tabPhp">PHP cURL</button>
            <button type="button" class="btn ghost" onclick="showSnippet('openwa')" id="tabOpenwa">OpenWA Alias</button>
          </div>
          <pre id="snippetBox"></pre>
        </div>
      </div>
    </main>
  </div>

  <!-- POPUP MODAL BUAT SESI & TAUTAN QR / PAIRING -->
  <div id="pairingModal" class="modal-backdrop" onclick="onBackdropClick(event, 'pairingModal')">
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
      <div class="modal-head">
        <h3 id="modalTitle">Buat Sesi Baru</h3>
      </div>

      <div id="modalStepName">
        <form onsubmit="submitSessionName(event)">
          <label for="modalSessionName">Nama Sesi</label>
          <input id="modalSessionName" type="text" required placeholder="Contoh: prgbot atau admin-otp" />
          <div class="field-hint">
            Beri nama sesi terlebih dahulu, lalu pilih metode tautan QR Code atau Pairing Code.
          </div>
          <div class="row" style="margin-top:18px; justify-content:flex-end;">
            <button type="button" class="btn ghost shrink" onclick="closePairingModal()">Batal</button>
            <button type="submit" class="btn shrink">Lanjut Pilih Metode</button>
          </div>
        </form>
      </div>

      <div id="modalStepChoose" style="display:none;">
        <div style="font-size:0.86rem; color:var(--muted);">
          Sesi <strong id="modalChosenNameLabel" style="color:var(--ink);"></strong> siap ditautkan
        </div>
        <div class="choice-grid">
          <button type="button" class="choice-btn" onclick="chooseMethod('qr')">
            <div class="choice-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <rect x="3" y="3" width="7" height="7" rx="1.5"/>
                <rect x="14" y="3" width="7" height="7" rx="1.5"/>
                <rect x="3" y="14" width="7" height="7" rx="1.5"/>
                <path d="M6.5 6.5h.01M17.5 6.5h.01M6.5 17.5h.01"/>
                <path d="M14 14h3v3h-3z"/><path d="M21 14v3"/><path d="M14 21h4"/><path d="M21 20v1"/>
              </svg>
            </div>
            <strong>QR Code</strong>
            <span>Scan langsung via kamera WhatsApp</span>
          </button>
          <button type="button" class="choice-btn" onclick="chooseMethod('pairing')">
            <div class="choice-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <rect x="5.5" y="2.5" width="13" height="19" rx="2.8"/>
                <path d="M9.5 6.5h5"/>
                <rect x="8.5" y="10" width="7" height="4" rx="1"/>
                <path d="M10.5 18.2h3"/>
              </svg>
            </div>
            <strong>Pairing Code</strong>
            <span>Tautkan pakai kode 8 digit nomor WA</span>
          </button>
        </div>
        <div id="modalChooseError" class="msg-banner"></div>
        <div class="modal-footer-bar">
          <button type="button" class="btn ghost sm" id="modalBackToNameBtn" onclick="backToNameStep()">Ubah Nama Sesi</button>
          <button type="button" class="btn ghost sm" onclick="closePairingModal()">Tutup</button>
        </div>
      </div>

      <div id="modalStepForm" style="display:none;">
        <form onsubmit="submitModalPairing(event)">
          <label for="modalPhone">Masukkan Nomor WhatsApp Bot</label>
          <input id="modalPhone" type="text" required placeholder="Contoh: 081234567890 atau 6281234567890" />

          <div id="modalCustomCodeWrap" style="display:none;">
            <label for="modalCustomCode">Custom Pairing Code (8 karakter tanpa 0, I, O, U — atau "auto")</label>
            <input id="modalCustomCode" type="text" value="PRGB8TWA" maxlength="9" />
          </div>

          <div class="row" style="margin-top:18px; justify-content:flex-end;">
            <button type="button" class="btn ghost shrink" onclick="backToMethodChoice()">Kembali</button>
            <button type="submit" id="modalSubmitBtn" class="btn shrink">Tampilkan Kode</button>
          </div>
        </form>
        <div id="modalErrorMsg" class="msg-banner"></div>
      </div>

      <div id="modalStepResult" style="display:none; text-align:center;">
        <div id="modalResultContent" class="qr-area" style="margin-top:4px;"></div>
        <div class="modal-footer-bar" style="justify-content:flex-end;">
          <button type="button" class="btn ghost sm" onclick="backToMethodChoice()">Ganti Metode</button>
          <button type="button" class="btn sm" onclick="closePairingModal()">Tutup</button>
        </div>
      </div>
    </div>
  </div>

  <!-- POPUP MODAL KONFIRMASI (MANGA MINIMALIS) -->
  <div id="confirmModal" class="modal-backdrop" onclick="onBackdropClick(event, 'confirmModal')">
    <div class="modal-card sm" role="dialog" aria-modal="true" aria-labelledby="confirmModalTitle">
      <div class="confirm-body">
        <div id="confirmModalIcon" class="confirm-icon danger" aria-hidden="true"></div>
        <div style="flex:1; min-width:0;">
          <h3 id="confirmModalTitle" class="confirm-title">Konfirmasi</h3>
          <p id="confirmModalDesc" class="confirm-desc"></p>
        </div>
        <button type="button" class="icon-close" onclick="resolveConfirmModal(false)" aria-label="Tutup">
          <svg viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
        </button>
      </div>
      <div class="confirm-actions">
        <button type="button" class="btn ghost" id="confirmCancelBtn" onclick="resolveConfirmModal(false)">Batal</button>
        <button type="button" class="btn danger" id="confirmOkBtn" onclick="resolveConfirmModal(true)">Lanjutkan</button>
      </div>
    </div>
  </div>

  <!-- POPUP MODAL PROFIL KONTAK / GRUP -->
  <div id="profileModal" class="modal-backdrop" onclick="onBackdropClick(event, 'profileModal')">
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="profileModalTitle">
      <div class="modal-head">
        <h3 id="profileModalTitle">Profil Kontak</h3>
        <button type="button" class="icon-close" onclick="closeProfileModal()" aria-label="Tutup">&times;</button>
      </div>
      <div id="profileModalBody" style="text-align:center;">
        <div style="color:var(--muted);">Memuat profil...</div>
      </div>
    </div>
  </div>

  <!-- POPUP MODAL BUAT / EDIT KUNCI API -->
  <div id="apiKeyModal" class="modal-backdrop" onclick="onBackdropClick(event, 'apiKeyModal')">
    <div class="modal-card wide" role="dialog" aria-modal="true" aria-labelledby="apiKeyModalTitle">
      <div class="modal-head">
        <h3 id="apiKeyModalTitle">Buat Kunci API</h3>
        <button type="button" class="icon-close" onclick="closeApiKeyModal()" aria-label="Tutup">&times;</button>
      </div>
      <form onsubmit="submitApiKeyModal(event)">
        <label for="keyModalName">Nama</label>
        <input id="keyModalName" type="text" required placeholder="mis. Production Key" />

        <label for="keyModalRole">Peran</label>
        <select id="keyModalRole">
          <option value="admin">Admin</option>
          <option value="operator" selected>Operator</option>
          <option value="viewer">Viewer</option>
        </select>

        <label>Pilih sesi</label>
        <div id="keyModalSessionsWrap" class="session-chip-group"></div>

        <label for="keyModalIps">Alamat IP yang diizinkan (opsional)</label>
        <textarea id="keyModalIps" rows="3" placeholder="127.0.0.1&#10;192.168.1.0/24"></textarea>
        <div class="field-hint">Satu alamat IP atau rentang CIDR per baris. Kosongkan untuk menerima alamat apa pun.</div>

        <label for="keyModalChats">Akses obrolan (opsional)</label>
        <textarea id="keyModalChats" rows="3" placeholder="6281234567890&#10;120363012345@g.us"></textarea>
        <div class="field-hint">Satu obrolan per baris: ID grup yang diakhiri @g.us, ID kontak yang diakhiri @c.us atau @lid, atau nomor telepon. Kosongkan untuk semua obrolan.</div>

        <label for="keyModalExpires">Kedaluwarsa pada (opsional)</label>
        <input id="keyModalExpires" type="datetime-local" />
        <div class="field-hint">Menggunakan zona waktu browser ini. Kosongkan untuk kunci yang tidak pernah kedaluwarsa.</div>

        <div id="keyModalErrorMsg" class="msg-banner"></div>
        <div class="row" style="margin-top:16px; justify-content:flex-end;">
          <button type="button" class="btn ghost shrink" onclick="closeApiKeyModal()">Batal</button>
          <button type="submit" id="keyModalSubmitBtn" class="btn shrink">Buat</button>
        </div>
      </form>
    </div>
  </div>

  <script>
    const REQUIRE_API_KEY = ${requireApiKey ? 'true' : 'false'};
    const STORAGE_KEY = 'prg_bot_api_key';

    let sessionsCache = [];
    let activeChatSessionId = '';
    let selectedChat = null;
    let currentChatScope = 'chats';
    let currentChatFilter = 'all';
    let currentSnippet = 'fetch';
    let chatSearchTimer = null;
    const avatarUrlCache = new Map();

    // OTP Test state
    let recipientType = 'personal';
    let msgTestType = 'otp';

    // Modal state
    let modalIsNewSession = true;
    let modalSessionName = '';
    let modalExistingSessionId = '';
    let modalMode = 'qr';
    let modalShowingResult = false;

    let activeTabName = 'status';
    let lastRenderedMsgSig = '';
    let realtimeEventSource = null;
    let realtimeChatsDebounce = null;

    function syncBodyScrollLock() {
      document.body.style.overflow = (activeTabName === 'chats' && window.innerWidth > 820) ? 'hidden' : '';
    }
    window.addEventListener('resize', syncBodyScrollLock);

    function switchTab(name) {
      activeTabName = name;
      document.querySelectorAll('.tab-view').forEach((el) => el.classList.remove('active'));
      document.querySelectorAll('.tab-btn').forEach((el) => el.classList.remove('active'));
      const view = document.getElementById('tab-' + name);
      const btn = document.querySelector('.tab-btn[data-tab="' + name + '"]');
      if (view) view.classList.add('active');
      if (btn) btn.classList.add('active');
      syncBodyScrollLock();
      if (name === 'chats') {
        loadChats();
        if (selectedChat) loadChatMessages(selectedChat.jid, { silent: true });
      }
      if (name === 'api') loadApiKeys();
      window.scrollTo({ top: 0, behavior: 'instant' });
    }

    function escapeHtmlSafe(str) {
      return String(str || '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
    }

    function formatWaTextHtml(rawText) {
      let html = escapeHtmlSafe(rawText || '');
      html = html.replace(/\\*([^\\*\\n]+?)\\*/g, '<strong>$1</strong>');
      html = html.replace(/(^|\\s)_([^_\\n]+?)_(?=$|[\\s.,!?])/g, '$1<em>$2</em>');
      html = html.replace(/~([^~\\n]+?)~/g, '<s>$1</s>');
      html = html.replace(/\\x60([^\\x60\\n]+?)\\x60/g, '<code>$1</code>');
      html = html.replace(/(https?:\\/\\/[^\\s<]+)/g, '<span style="text-decoration:underline; font-weight:700;">$1</span>');
      return html.replaceAll('\\n', '<br>');
    }

    function getApiKey() {
      return (document.getElementById('apiKeyInput').value || '').trim();
    }

    function authHeaders() {
      const h = { 'Content-Type': 'application/json' };
      const k = getApiKey();
      if (k) h['x-api-key'] = k;
      return h;
    }

    function showBanner(id, ok, text) {
      const el = document.getElementById(id);
      if (!el) return;
      el.style.display = '';
      el.className = 'msg-banner ' + (ok ? 'ok' : 'err');
      el.textContent = text;
    }

    function hideBanner(id) {
      const el = document.getElementById(id);
      if (!el) return;
      el.style.display = '';
      el.className = 'msg-banner';
      el.textContent = '';
    }

    function formatTime(ms) {
      if (!ms) return '';
      const d = new Date(ms);
      return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    }

    function formatShortDate(ms) {
      if (!ms) return '';
      const d = new Date(ms);
      const today = new Date();
      if (d.toDateString() === today.toDateString()) return formatTime(ms);
      return d.toLocaleDateString('id-ID', { weekday: 'short', day: '2-digit', month: 'short' });
    }

    function formatDayHeading(ms) {
      if (!ms) return '';
      const d = new Date(ms);
      const today = new Date();
      if (d.toDateString() === today.toDateString()) return 'Hari Ini';
      return d.toLocaleDateString('id-ID', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
    }

    function renderDefaultAvatarSvg(el) {
      el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
    }

    function applyAvatarToElement(el, name, avatarUrl) {
      if (!el) return;
      el.innerHTML = '';
      if (avatarUrl) {
        const img = document.createElement('img');
        img.src = avatarUrl;
        img.alt = name || 'Avatar';
        img.onerror = () => {
          renderDefaultAvatarSvg(el);
        };
        el.appendChild(img);
      } else {
        renderDefaultAvatarSvg(el);
      }
    }

    // Modal Flow: Buat Sesi Baru -> Pilih Metode -> (QR langsung / Pairing input nomor)
    function openCreateSessionModal() {
      modalIsNewSession = true;
      modalSessionName = '';
      modalExistingSessionId = '';
      modalShowingResult = false;
      document.getElementById('modalSessionName').value = '';
      document.getElementById('modalPhone').value = '';
      document.getElementById('modalTitle').textContent = 'Buat Sesi Baru';
      document.getElementById('modalStepName').style.display = 'block';
      document.getElementById('modalStepChoose').style.display = 'none';
      document.getElementById('modalStepForm').style.display = 'none';
      document.getElementById('modalStepResult').style.display = 'none';
      document.getElementById('modalErrorMsg').style.display = 'none';
      document.getElementById('modalChooseError').style.display = 'none';
      document.getElementById('modalBackToNameBtn').style.display = 'block';
      document.getElementById('pairingModal').classList.add('open');
      setTimeout(() => document.getElementById('modalSessionName').focus(), 40);
    }

    function openLinkExistingModal(sessionId, sessionName) {
      modalIsNewSession = false;
      modalExistingSessionId = sessionId;
      modalSessionName = sessionName;
      modalShowingResult = false;
      document.getElementById('modalPhone').value = '';
      document.getElementById('modalChosenNameLabel').textContent = sessionName;
      document.getElementById('modalTitle').textContent = 'Tautkan Sesi: ' + sessionName;
      document.getElementById('modalStepName').style.display = 'none';
      document.getElementById('modalStepChoose').style.display = 'block';
      document.getElementById('modalStepForm').style.display = 'none';
      document.getElementById('modalStepResult').style.display = 'none';
      document.getElementById('modalErrorMsg').style.display = 'none';
      document.getElementById('modalChooseError').style.display = 'none';
      document.getElementById('modalBackToNameBtn').style.display = 'none';
      document.getElementById('pairingModal').classList.add('open');

      const existing = sessionsCache.find((s) => s.sessionId === sessionId);
      if (existing && (existing.qrDataUrl || existing.pairingCode)) {
        modalMode = existing.pairingCode ? 'pairing' : 'qr';
        modalShowingResult = true;
        document.getElementById('modalStepChoose').style.display = 'none';
        document.getElementById('modalStepResult').style.display = 'block';
        document.getElementById('modalTitle').textContent =
          modalMode === 'qr' ? ('QR Code: ' + sessionName) : 'Pairing Code';
        renderPairingVisual(document.getElementById('modalResultContent'), existing);
      }
    }

    let confirmResolver = null;
    const CONFIRM_ICONS = {
      trash: '<svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>',
      unlink: '<svg viewBox="0 0 24 24"><path d="m18.84 12.25 1.72-1.71a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="m5.17 11.75-1.71 1.71a5 5 0 0 0 7.07 7.07l1.71-1.71"/><line x1="2" y1="2" x2="22" y2="22"/></svg>',
      refresh: '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>',
    };

    function showConfirmModal(opts) {
      if (confirmResolver) {
        try { confirmResolver(false); } catch (e) {}
        confirmResolver = null;
      }
      document.getElementById('confirmModalTitle').textContent = opts.title || 'Konfirmasi';
      document.getElementById('confirmModalDesc').textContent = opts.message || '';
      const iconEl = document.getElementById('confirmModalIcon');
      iconEl.className = 'confirm-icon' + (opts.danger === false ? '' : ' danger');
      iconEl.innerHTML = CONFIRM_ICONS[opts.icon || 'trash'] || CONFIRM_ICONS.trash;
      const okBtn = document.getElementById('confirmOkBtn');
      okBtn.className = opts.danger === false ? 'btn' : 'btn danger';
      okBtn.textContent = opts.confirmLabel || 'Ya, Lanjutkan';
      document.getElementById('confirmCancelBtn').textContent = opts.cancelLabel || 'Batal';
      document.getElementById('confirmModal').classList.add('open');
      return new Promise((resolve) => {
        confirmResolver = resolve;
      });
    }

    function resolveConfirmModal(ok) {
      document.getElementById('confirmModal').classList.remove('open');
      if (confirmResolver) {
        const fn = confirmResolver;
        confirmResolver = null;
        fn(Boolean(ok));
      }
    }

    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        if (document.getElementById('confirmModal').classList.contains('open')) resolveConfirmModal(false);
        if (document.getElementById('pairingModal').classList.contains('open')) closePairingModal();
        if (document.getElementById('profileModal').classList.contains('open')) closeProfileModal();
      }
    });

    function closePairingModal() {
      document.getElementById('pairingModal').classList.remove('open');
      modalShowingResult = false;
    }

    function closeProfileModal() {
      document.getElementById('profileModal').classList.remove('open');
    }

    function onBackdropClick(ev, modalId) {
      if (ev.target && ev.target.id === modalId) {
        if (modalId === 'confirmModal') resolveConfirmModal(false);
        if (modalId === 'pairingModal') closePairingModal();
        if (modalId === 'profileModal') closeProfileModal();
      }
    }

    function submitSessionName(ev) {
      ev.preventDefault();
      const name = document.getElementById('modalSessionName').value.trim();
      if (!name) return;
      modalSessionName = name;
      document.getElementById('modalChosenNameLabel').textContent = name;
      document.getElementById('modalTitle').textContent = 'Pilih Metode Tautan';
      document.getElementById('modalStepName').style.display = 'none';
      document.getElementById('modalStepChoose').style.display = 'block';
    }

    function backToNameStep() {
      modalShowingResult = false;
      document.getElementById('modalTitle').textContent = 'Buat Sesi Baru';
      document.getElementById('modalStepName').style.display = 'block';
      document.getElementById('modalStepChoose').style.display = 'none';
    }

    function backToMethodChoice() {
      modalShowingResult = false;
      document.getElementById('modalTitle').textContent = 'Pilih Metode Tautan';
      document.getElementById('modalStepChoose').style.display = 'block';
      document.getElementById('modalStepForm').style.display = 'none';
      document.getElementById('modalStepResult').style.display = 'none';
      document.getElementById('modalErrorMsg').style.display = 'none';
      document.getElementById('modalChooseError').style.display = 'none';
    }

    async function chooseMethod(mode) {
      modalMode = mode;
      modalShowingResult = false;
      hideBanner('modalErrorMsg');
      hideBanner('modalChooseError');

      if (REQUIRE_API_KEY && !getApiKey()) {
        showBanner(
          'modalChooseError',
          false,
          'API Key admin belum diisi. Buka tab API terlebih dahulu, lalu masukkan API Key dari .env atau .auth/api-keys.json.'
        );
        return;
      }

      if (mode === 'qr') {
        document.getElementById('modalStepChoose').style.display = 'none';
        document.getElementById('modalStepForm').style.display = 'none';
        document.getElementById('modalStepResult').style.display = 'block';
        document.getElementById('modalTitle').textContent = 'Scan QR Code: ' + modalSessionName;
        const resultEl = document.getElementById('modalResultContent');
        resultEl.innerHTML = '<div style="color:#666666;">Menyiapkan QR Code dari server WhatsApp...</div>';

        try {
          if (modalIsNewSession) {
            const res = await fetch('/api/sessions', {
              method: 'POST',
              headers: authHeaders(),
              body: JSON.stringify({ name: modalSessionName, mode: 'qr' }),
            });
            const data = await res.json();
            if (!res.ok || !data.ok) {
              backToMethodChoice();
              showBanner('modalChooseError', false, data.error || 'Gagal membuat sesi QR.');
              return;
            }
            modalIsNewSession = false;
            modalExistingSessionId = data.session.sessionId;
          } else {
            const res = await fetch('/api/sessions/' + encodeURIComponent(modalExistingSessionId) + '/qr', {
              method: 'POST',
              headers: authHeaders(),
              body: JSON.stringify({}),
            });
            const data = await res.json();
            if (!res.ok || !data.ok) {
              backToMethodChoice();
              showBanner('modalChooseError', false, data.error || 'Gagal memulai QR Code.');
              return;
            }
          }
          modalShowingResult = true;
          await refreshStatus();
        } catch (err) {
          backToMethodChoice();
          showBanner('modalChooseError', false, err.message);
        }
        return;
      }

      document.getElementById('modalStepChoose').style.display = 'none';
      document.getElementById('modalStepForm').style.display = 'block';
      document.getElementById('modalStepResult').style.display = 'none';
      document.getElementById('modalTitle').textContent = 'Pairing Code';
      document.getElementById('modalCustomCodeWrap').style.display = 'block';
      document.getElementById('modalSubmitBtn').textContent = 'Buat Pairing Code';
      setTimeout(() => document.getElementById('modalPhone').focus(), 40);
    }

    async function submitModalPairing(ev) {
      ev.preventDefault();
      const phone = document.getElementById('modalPhone').value.trim();
      const customCode = document.getElementById('modalCustomCode').value.trim();
      if (!phone) {
        showBanner('modalErrorMsg', false, 'Masukkan nomor WhatsApp terlebih dahulu.');
        return;
      }

      const submitBtn = document.getElementById('modalSubmitBtn');
      const prevBtnLabel = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = 'Meminta Kode...';
      document.getElementById('modalErrorMsg').style.display = 'none';
      try {
        let immediateData = null;
        if (modalIsNewSession) {
          const res = await fetch('/api/sessions', {
            method: 'POST',
            headers: authHeaders(),
            body: JSON.stringify({
              name: modalSessionName,
              mode: 'pairing',
              phone,
              customCode: customCode || undefined,
            }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) {
            showBanner('modalErrorMsg', false, data.error || 'Gagal membuat sesi.');
            return;
          }
          modalIsNewSession = false;
          modalExistingSessionId = data.session.sessionId;
          immediateData = data.session;
        } else {
          const res = await fetch('/api/sessions/' + encodeURIComponent(modalExistingSessionId) + '/pairing-code', {
            method: 'POST',
            headers: authHeaders(),
            body: JSON.stringify({ phone, customCode: customCode || undefined }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) {
            showBanner('modalErrorMsg', false, data.error || 'Gagal meminta pairing code.');
            return;
          }
          immediateData = { sessionName: modalSessionName, pairingCode: data.code };
        }

        modalShowingResult = true;
        document.getElementById('modalStepForm').style.display = 'none';
        document.getElementById('modalStepResult').style.display = 'block';
        document.getElementById('modalTitle').textContent = 'Pairing Code';
        if (immediateData) {
          renderPairingVisual(document.getElementById('modalResultContent'), immediateData);
        }
        await refreshStatus();
      } catch (err) {
        showBanner('modalErrorMsg', false, err.message);
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = prevBtnLabel;
      }
    }

    function renderPairingVisual(container, data) {
      container.innerHTML = '';
      if (data.connected) {
        const okDiv = document.createElement('div');
        okDiv.style.fontWeight = '700';
        okDiv.textContent = 'Sesi "' + data.sessionName + '" berhasil terhubung!';
        container.appendChild(okDiv);
      } else if (data.qrDataUrl && (!modalShowingResult || modalMode === 'qr')) {
        const img = document.createElement('img');
        img.src = data.qrDataUrl;
        img.alt = 'QR WhatsApp';
        const cap = document.createElement('div');
        cap.style.fontSize = '0.82rem';
        cap.style.color = '#555555';
        cap.textContent = 'Buka WhatsApp > Perangkat Tertaut > Tautkan Perangkat';
        container.appendChild(img);
        container.appendChild(cap);
      } else if (data.pairingCode) {
        const box = document.createElement('div');
        box.className = 'pair-code';
        box.textContent = data.pairingCode;
        const cap = document.createElement('div');
        cap.style.fontSize = '0.82rem';
        cap.style.color = '#555555';
        cap.textContent = 'Masukkan kode ini di WhatsApp > Perangkat Tertaut > Tautkan dengan nomor telepon';
        container.appendChild(box);
        container.appendChild(cap);
      } else if (data.lastError) {
        const errDiv = document.createElement('div');
        errDiv.style.color = '#991b1b';
        errDiv.style.fontWeight = '700';
        errDiv.textContent = data.lastError;
        container.appendChild(errDiv);
      } else {
        const wait = document.createElement('div');
        wait.style.color = '#666666';
        wait.textContent = 'Menyiapkan QR / Pairing Code dari server WhatsApp...';
        container.appendChild(wait);
      }
    }

    function statusLabelFor(s) {
      if (s.connected) return 'Terhubung';
      if (s.status === 'qr') return 'Menunggu QR';
      if (s.status === 'pairing_code') return 'Menunggu Pairing';
      if (s.status === 'stopped') return 'Dihentikan';
      if (s.status === 'close') return 'Terputus';
      return 'Menghubungkan';
    }

    function formatDurationHms(sec) {
      const total = Math.max(0, Math.floor(sec || 0));
      const h = String(Math.floor(total / 3600)).padStart(2, '0');
      const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
      const s = String(total % 60).padStart(2, '0');
      return h + ':' + m + ':' + s;
    }

    function renderSessionList() {
      const listEl = document.getElementById('sessionList');
      const query = (document.getElementById('sessionSearch').value || '').trim().toLowerCase();
      const filter = document.getElementById('sessionFilter').value;

      const filtered = sessionsCache.filter((s) => {
        if (filter === 'connected' && !s.connected) return false;
        if (filter === 'waiting' && (s.connected || (s.status !== 'qr' && s.status !== 'pairing_code' && s.status !== 'connecting'))) return false;
        if (filter === 'disconnected' && (s.connected || s.status === 'qr' || s.status === 'pairing_code' || s.status === 'connecting')) return false;
        if (!query) return true;
        return (
          (s.sessionName || '').toLowerCase().includes(query) ||
          (s.sessionId || '').toLowerCase().includes(query) ||
          (s.meNumber || '').toLowerCase().includes(query)
        );
      });

      listEl.innerHTML = '';
      if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-state';
        empty.textContent = sessionsCache.length === 0
          ? 'Belum ada sesi. Klik "Sesi Baru" di kanan atas untuk membuat sesi WhatsApp pertama.'
          : 'Tidak ada sesi yang cocok dengan pencarian/filter.';
        listEl.appendChild(empty);
        return;
      }

      const addKvRow = (parent, cls, lbl, val) => {
        const row = document.createElement('div');
        row.className = cls;
        const l = document.createElement('span');
        l.textContent = lbl;
        const r = document.createElement('strong');
        r.textContent = val;
        row.appendChild(l);
        row.appendChild(r);
        parent.appendChild(row);
      };

      for (const s of filtered) {
        const card = document.createElement('div');
        card.className = 'session-card';

        const head = document.createElement('div');
        head.className = 'sc-head';

        const titleEl = document.createElement('div');
        titleEl.className = 'sc-title';
        titleEl.textContent = s.sessionName || s.sessionId;

        const badge = document.createElement('span');
        badge.className = 'conn-pill ' + (s.connected ? 'online' : (s.status === 'close' || s.status === 'stopped' ? 'disconnected' : 'waiting'));
        badge.style.padding = '3px 11px';
        badge.style.fontSize = '0.7rem';
        badge.style.textTransform = 'uppercase';
        badge.style.letterSpacing = '0.04em';
        badge.textContent = statusLabelFor(s);

        head.appendChild(titleEl);
        head.appendChild(badge);
        card.appendChild(head);

        const darkBox = document.createElement('div');
        darkBox.className = 'sc-dark';

        const darkLbl = document.createElement('div');
        darkLbl.className = 'sc-dark-label';
        darkLbl.textContent = s.connected ? 'WAKTU AKTIF' : 'STATUS SESI';

        const darkClock = document.createElement('div');
        darkClock.className = 'sc-dark-clock';
        darkClock.textContent = s.connected ? formatDurationHms(s.uptimeSec) : '--:--:--';

        const darkDiv = document.createElement('div');
        darkDiv.className = 'sc-divider-dark';

        darkBox.appendChild(darkLbl);
        darkBox.appendChild(darkClock);
        darkBox.appendChild(darkDiv);
        addKvRow(darkBox, 'sc-kv-dark', 'Telepon:', s.meNumber || '-');
        addKvRow(darkBox, 'sc-kv-dark', 'ID Sesi:', s.sessionId);
        addKvRow(darkBox, 'sc-kv-dark', 'Aktif:', formatShortDate(s.lastActiveAt) || '-');
        card.appendChild(darkBox);

        const summaryBox = document.createElement('div');
        summaryBox.className = 'sc-summary';
        addKvRow(summaryBox, 'sc-kv-light', 'Profil WA:', s.meDisplayName || '-');
        addKvRow(summaryBox, 'sc-kv-light', 'Total Putus:', (s.disconnectCount || 0) + 'x');

        const lightDiv = document.createElement('div');
        lightDiv.className = 'sc-divider-light';
        summaryBox.appendChild(lightDiv);

        const totalRow = document.createElement('div');
        totalRow.className = 'sc-kv-total';
        const tLbl = document.createElement('span');
        tLbl.textContent = 'Total Obrolan:';
        const tVal = document.createElement('span');
        tVal.textContent = String(s.chatCount || 0);
        totalRow.appendChild(tLbl);
        totalRow.appendChild(tVal);
        summaryBox.appendChild(totalRow);
        card.appendChild(summaryBox);

        const noteEl = document.createElement('div');
        noteEl.className = 'sc-note';
        if (!s.connected && (s.lastError || s.lastDisconnectReason)) {
          noteEl.style.color = '#991b1b';
          noteEl.textContent = s.lastError || s.lastDisconnectReason;
        } else if (s.connected) {
          noteEl.textContent = 'Siap mengirim kode OTP & pesan WhatsApp';
        } else {
          noteEl.textContent = 'Belum tertaut — klik Tautkan untuk scan QR / Pairing';
        }
        card.appendChild(noteEl);

        const actions = document.createElement('div');
        actions.className = 'sc-actions';

        if (!s.connected) {
          const qrBtn = document.createElement('button');
          qrBtn.type = 'button';
          qrBtn.className = 'sc-btn primary';
          qrBtn.textContent = (s.qrDataUrl || s.pairingCode) ? 'Lihat QR / Kode' : 'Tautkan';
          qrBtn.onclick = () => openLinkExistingModal(s.sessionId, s.sessionName);
          actions.appendChild(qrBtn);
        } else {
          const chatBtn = document.createElement('button');
          chatBtn.type = 'button';
          chatBtn.className = 'sc-btn primary';
          chatBtn.textContent = 'Obrolan';
          chatBtn.onclick = () => {
            activeChatSessionId = s.sessionId;
            syncSessionSelectors();
            switchTab('chats');
          };
          actions.appendChild(chatBtn);
        }

        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'sc-btn';
        if (s.status === 'stopped' || s.status === 'close') {
          toggleBtn.textContent = 'Sambung';
          toggleBtn.onclick = () => sessionAction(s.sessionId, 'start');
        } else {
          toggleBtn.textContent = 'Hentikan';
          toggleBtn.onclick = () => sessionAction(s.sessionId, 'stop');
        }
        actions.appendChild(toggleBtn);

        if (s.registered) {
          const logoutBtn = document.createElement('button');
          logoutBtn.type = 'button';
          logoutBtn.className = 'sc-btn';
          logoutBtn.textContent = 'Putuskan';
          logoutBtn.onclick = async () => {
            const ok = await showConfirmModal({
              title: 'Putuskan Tautan Sesi?',
              message: 'Tautan WhatsApp untuk sesi "' + s.sessionName + '" akan diputus dan perlu scan ulang.',
              confirmLabel: 'Putuskan',
              icon: 'unlink',
              danger: true,
            });
            if (ok) sessionAction(s.sessionId, 'logout');
          };
          actions.appendChild(logoutBtn);
        }

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'sc-btn danger';
        delBtn.textContent = 'Hapus';
        delBtn.onclick = async () => {
          const ok = await showConfirmModal({
            title: 'Hapus Sesi Permanen?',
            message: 'Hapus permanen sesi "' + s.sessionName + '" beserta seluruh riwayat obrolannya?',
            confirmLabel: 'Hapus Sesi',
            icon: 'trash',
            danger: true,
          });
          if (ok) sessionAction(s.sessionId, 'delete');
        };
        actions.appendChild(delBtn);

        card.appendChild(actions);
        listEl.appendChild(card);
      }
    }

    async function sessionAction(sessionId, action) {
      try {
        const res = await fetch('/api/sessions/' + encodeURIComponent(sessionId) + '/' + action, {
          method: 'POST',
          headers: authHeaders(),
        });
        const data = await res.json();
        showBanner('sessionActionMsg', res.ok && data.ok, data.message || data.error || ('Aksi ' + action + ' berhasil.'));
        await refreshStatus();
      } catch (err) {
        showBanner('sessionActionMsg', false, err.message);
      }
    }

    function syncSessionSelectors() {
      const chatSel = document.getElementById('chatSessionSelect');
      const otpSel = document.getElementById('otpSessionSelect');
      const prevChat = activeChatSessionId || chatSel.value;
      const prevOtp = otpSel.value;

      chatSel.innerHTML = '';
      otpSel.innerHTML = '';

      if (sessionsCache.length === 0) {
        const opt1 = document.createElement('option');
        opt1.value = '';
        opt1.textContent = 'Belum ada sesi';
        chatSel.appendChild(opt1);
        otpSel.appendChild(opt1.cloneNode(true));
        return;
      }

      for (const s of sessionsCache) {
        const chatOpt = document.createElement('option');
        chatOpt.value = s.sessionId;
        chatOpt.textContent = s.sessionName;
        chatSel.appendChild(chatOpt);

        const label = s.sessionName + (s.meNumber ? (' (' + s.meNumber + ')') : (' [' + statusLabelFor(s) + ']'));
        const otpOpt = document.createElement('option');
        otpOpt.value = s.sessionId;
        otpOpt.textContent = label;
        otpSel.appendChild(otpOpt);
      }

      if (prevChat && sessionsCache.some((s) => s.sessionId === prevChat)) {
        chatSel.value = prevChat;
        activeChatSessionId = prevChat;
      } else {
        const connected = sessionsCache.find((s) => s.connected) || sessionsCache[0];
        chatSel.value = connected.sessionId;
        activeChatSessionId = connected.sessionId;
      }

      if (prevOtp && sessionsCache.some((s) => s.sessionId === prevOtp)) {
        otpSel.value = prevOtp;
      } else {
        const connected = sessionsCache.find((s) => s.connected) || sessionsCache[0];
        otpSel.value = connected.sessionId;
      }
    }

    let apiKeyReloadTimer = null;
    const MISSING_KEY_HINT = 'Akses jarak jauh (VPS / Tunnel): demi keamanan, API Key tidak dimuat otomatis. Masukkan API_KEY dari file .env atau .auth/api-keys.json di VPS ke kolom Integrasi PRG ADMIN.';

    function isLocalHostname() {
      const h = (window.location && window.location.hostname || '').toLowerCase();
      return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
    }

    async function initLocalApiKey() {
      const input = document.getElementById('apiKeyInput');
      const saved = localStorage.getItem(STORAGE_KEY) || '';
      if (saved) input.value = saved;
      if (REQUIRE_API_KEY && isLocalHostname()) {
        try {
          const res = await fetch('/api/local-credentials');
          if (res.ok) {
            const data = await res.json();
            if (data.apiKey) {
              input.value = data.apiKey;
              localStorage.setItem(STORAGE_KEY, data.apiKey);
            }
          } else if (res.status === 403 && !getApiKey()) {
            showBanner('apiKeyStatus', false, MISSING_KEY_HINT);
            showBanner('apiKeyManageMsg', false, MISSING_KEY_HINT);
          }
        } catch (e) {}
      } else if (REQUIRE_API_KEY && !getApiKey()) {
        showBanner('apiKeyStatus', false, MISSING_KEY_HINT);
        showBanner('apiKeyManageMsg', false, MISSING_KEY_HINT);
      }
      input.addEventListener('input', () => {
        const currentKey = getApiKey();
        localStorage.setItem(STORAGE_KEY, currentKey);
        renderSnippet();
        clearTimeout(apiKeyReloadTimer);
        apiKeyReloadTimer = setTimeout(() => {
          if (currentKey) {
            showBanner('apiKeyStatus', true, 'API Key disimpan di browser. Memuat data...');
            showBanner('apiKeyManageMsg', true, 'API Key disimpan. Memuat daftar kunci...');
            loadApiKeys();
            loadChats();
            connectRealtimeEvents();
          } else if (REQUIRE_API_KEY) {
            showBanner('apiKeyStatus', false, MISSING_KEY_HINT);
            showBanner('apiKeyManageMsg', false, MISSING_KEY_HINT);
            connectRealtimeEvents();
          }
        }, 250);
      });
      renderSnippet();
    }

    function toggleApiKeyVisibility() {
      const input = document.getElementById('apiKeyInput');
      const btn = document.getElementById('toggleKeyBtn');
      if (input.type === 'password') {
        input.type = 'text';
        btn.textContent = 'Tutup';
      } else {
        input.type = 'password';
        btn.textContent = 'Lihat';
      }
    }

    const copyBtnTimers = new Map();

    async function copyTextWithFeedback(text, btnId, bannerId) {
      if (!text) {
        showBanner(bannerId, false, 'API Key belum terisi.');
        return;
      }
      let copied = false;
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch (e) {
        try {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          copied = document.execCommand('copy');
          document.body.removeChild(ta);
        } catch (err2) {}
      }

      const btn = document.getElementById(btnId);
      if (btn && copied) {
        if (copyBtnTimers.has(btnId)) clearTimeout(copyBtnTimers.get(btnId));
        btn.classList.add('copied');
        btn.textContent = '✓ Tersalin';
        const timer = setTimeout(() => {
          btn.classList.remove('copied');
          btn.textContent = 'Salin';
          copyBtnTimers.delete(btnId);
        }, 2200);
        copyBtnTimers.set(btnId, timer);
      }

      if (copied) {
        showBanner(bannerId, true, '✓ Kunci API sudah tersalin ke clipboard!');
      } else {
        showBanner(bannerId, true, 'Salin manual Kunci API: ' + text);
      }
    }

    async function copyApiKey() {
      await copyTextWithFeedback(getApiKey(), 'copyApiKeyBtn', 'apiKeyStatus');
    }

    let apiKeysCache = [];
    let editingApiKeyId = null;
    let modalSelectedSessions = [];
    let lastRevealedRawKey = '';

    function toDatetimeLocalValue(ms) {
      if (!ms) return '';
      const d = new Date(ms);
      const pad = (n) => String(n).padStart(2, '0');
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
        + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    }

    function formatKeyDate(ms) {
      if (!ms) return '-';
      return new Date(ms).toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' });
    }

    function roleLabel(role) {
      if (role === 'admin') return 'Admin';
      if (role === 'viewer') return 'Viewer';
      return 'Operator';
    }

    async function loadApiKeys() {
      const listEl = document.getElementById('apiKeyList');
      if (!listEl) return;
      if (REQUIRE_API_KEY && !getApiKey()) {
        listEl.innerHTML = '';
        const msg = document.createElement('div');
        msg.style.padding = '16px 4px';
        msg.style.color = '#991b1b';
        msg.style.fontSize = '0.86rem';
        msg.textContent = MISSING_KEY_HINT;
        listEl.appendChild(msg);
        return;
      }
      try {
        const res = await fetch('/api/keys', { headers: authHeaders() });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          listEl.innerHTML = '';
          const msg = document.createElement('div');
          msg.style.padding = '16px 4px';
          msg.style.color = '#991b1b';
          msg.style.fontSize = '0.86rem';
          msg.textContent = data.error || 'Gagal memuat kunci API (pastikan API Key aktif memiliki peran Admin).';
          listEl.appendChild(msg);
          return;
        }
        apiKeysCache = Array.isArray(data.keys) ? data.keys : [];
        renderApiKeyList();
      } catch (err) {
        listEl.innerHTML = '';
        const msg = document.createElement('div');
        msg.style.padding = '16px 4px';
        msg.style.fontSize = '0.86rem';
        msg.textContent = 'Error memuat kunci API: ' + err.message;
        listEl.appendChild(msg);
      }
    }

    function renderApiKeyList() {
      const listEl = document.getElementById('apiKeyList');
      if (!listEl) return;
      listEl.innerHTML = '';

      if (apiKeysCache.length === 0) {
        listEl.innerHTML = '<div class="empty-state">Belum ada kunci API. Klik <strong>Buat Kunci API</strong> untuk membuat kunci baru.</div>';
        return;
      }

      for (const k of apiKeysCache) {
        const row = document.createElement('div');
        row.className = 'api-key-row';

        const main = document.createElement('div');
        main.className = 'api-key-main';

        const title = document.createElement('div');
        title.className = 'api-key-title';

        const nameSpan = document.createElement('span');
        nameSpan.textContent = k.name;

        const codePill = document.createElement('span');
        codePill.className = 'api-key-code';
        codePill.textContent = k.maskedKey;

        const rolePill = document.createElement('span');
        rolePill.className = 'role-badge ' + k.role;
        rolePill.textContent = roleLabel(k.role);

        const statusPill = document.createElement('span');
        statusPill.className = 'conn-pill ' + (k.active ? 'online' : 'disconnected');
        statusPill.style.padding = '2px 9px';
        statusPill.style.fontSize = '0.7rem';
        statusPill.textContent = k.active ? 'Aktif' : 'Kedaluwarsa';

        title.appendChild(nameSpan);
        title.appendChild(codePill);
        title.appendChild(rolePill);
        title.appendChild(statusPill);

        const meta = document.createElement('div');
        meta.className = 'api-key-meta';

        const sesiSpan = document.createElement('span');
        sesiSpan.textContent = 'Sesi: ' + (k.sessions && k.sessions.length > 0 ? k.sessions.join(', ') : 'Semua sesi');

        const restrictParts = [];
        if (k.allowedIps && k.allowedIps.length > 0) restrictParts.push(k.allowedIps.length + ' IP');
        if (k.allowedChats && k.allowedChats.length > 0) restrictParts.push(k.allowedChats.length + ' obrolan');
        if (k.expiresAt) restrictParts.push('Exp ' + formatKeyDate(k.expiresAt));

        const limitSpan = document.createElement('span');
        limitSpan.textContent = 'Pembatasan: ' + (restrictParts.length > 0 ? restrictParts.join(' • ') : 'Tidak ada');

        const usedSpan = document.createElement('span');
        usedSpan.textContent = 'Terakhir digunakan: ' + formatKeyDate(k.lastUsedAt);

        meta.appendChild(sesiSpan);
        meta.appendChild(limitSpan);
        meta.appendChild(usedSpan);

        main.appendChild(title);
        main.appendChild(meta);

        const actions = document.createElement('div');
        actions.className = 'api-key-actions';

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'wa-icon-btn';
        editBtn.title = 'Edit Kunci API';
        editBtn.setAttribute('aria-label', 'Edit Kunci API');
        editBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>';
        editBtn.onclick = () => openEditApiKeyModal(k.id);

        const rotBtn = document.createElement('button');
        rotBtn.type = 'button';
        rotBtn.className = 'wa-icon-btn';
        rotBtn.title = 'Refresh / Buat Ulang Kunci';
        rotBtn.setAttribute('aria-label', 'Refresh Kunci API');
        rotBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>';
        rotBtn.onclick = async () => {
          const ok = await showConfirmModal({
            title: 'Refresh Kunci API?',
            message: 'Refresh kunci "' + k.name + '"? Kunci lama langsung tidak berlaku lagi.',
            confirmLabel: 'Ya, Refresh',
            icon: 'refresh',
            danger: false,
          });
          if (ok) rotateApiKey(k.id);
        };

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'wa-icon-btn danger';
        delBtn.title = 'Hapus Kunci API';
        delBtn.setAttribute('aria-label', 'Hapus Kunci API');
        delBtn.innerHTML = '<svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>';
        delBtn.onclick = async () => {
          const ok = await showConfirmModal({
            title: 'Hapus Kunci API?',
            message: 'Hapus permanen kunci API "' + k.name + '"?',
            confirmLabel: 'Hapus Kunci',
            icon: 'trash',
            danger: true,
          });
          if (ok) deleteApiKey(k.id);
        };

        actions.appendChild(editBtn);
        actions.appendChild(rotBtn);
        actions.appendChild(delBtn);

        row.appendChild(main);
        row.appendChild(actions);
        listEl.appendChild(row);
      }
    }

    function renderKeyModalSessions() {
      const wrap = document.getElementById('keyModalSessionsWrap');
      if (!wrap) return;
      wrap.innerHTML = '';

      const allChip = document.createElement('button');
      allChip.type = 'button';
      allChip.className = 'session-chip' + (modalSelectedSessions.length === 0 ? ' selected' : '');
      allChip.textContent = 'Semua sesi';
      allChip.onclick = () => {
        modalSelectedSessions = [];
        renderKeyModalSessions();
      };
      wrap.appendChild(allChip);

      for (const s of sessionsCache) {
        const isSelected = modalSelectedSessions.includes(s.sessionId) || modalSelectedSessions.includes(s.sessionName);
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'session-chip' + (isSelected ? ' selected' : '');
        chip.textContent = s.sessionName;
        chip.onclick = () => {
          if (isSelected) {
            modalSelectedSessions = modalSelectedSessions.filter((id) => id !== s.sessionId && id !== s.sessionName);
          } else {
            modalSelectedSessions = [...modalSelectedSessions, s.sessionId];
          }
          renderKeyModalSessions();
        };
        wrap.appendChild(chip);
      }
    }

    function openCreateApiKeyModal() {
      editingApiKeyId = null;
      modalSelectedSessions = [];
      document.getElementById('apiKeyModalTitle').textContent = 'Buat Kunci API';
      document.getElementById('keyModalSubmitBtn').textContent = 'Buat';
      document.getElementById('keyModalName').value = '';
      document.getElementById('keyModalRole').value = 'operator';
      document.getElementById('keyModalIps').value = '';
      document.getElementById('keyModalChats').value = '';
      document.getElementById('keyModalExpires').value = '';
      if (REQUIRE_API_KEY && !getApiKey()) {
        showBanner('keyModalErrorMsg', false, 'Isi API Key utama dari file .env di kolom Integrasi PRG ADMIN terlebih dahulu.');
      } else {
        document.getElementById('keyModalErrorMsg').style.display = 'none';
      }
      renderKeyModalSessions();
      document.getElementById('apiKeyModal').classList.add('open');
      setTimeout(() => document.getElementById('keyModalName').focus(), 40);
    }

    function openEditApiKeyModal(id) {
      const target = apiKeysCache.find((k) => k.id === id);
      if (!target) return;
      editingApiKeyId = id;
      modalSelectedSessions = Array.isArray(target.sessions) ? [...target.sessions] : [];
      document.getElementById('apiKeyModalTitle').textContent = 'Edit Kunci API';
      document.getElementById('keyModalSubmitBtn').textContent = 'Simpan';
      document.getElementById('keyModalName').value = target.name || '';
      document.getElementById('keyModalRole').value = target.role || 'operator';
      document.getElementById('keyModalIps').value = (target.allowedIps || []).join('\\n');
      document.getElementById('keyModalChats').value = (target.allowedChats || []).join('\\n');
      document.getElementById('keyModalExpires').value = toDatetimeLocalValue(target.expiresAt);
      document.getElementById('keyModalErrorMsg').style.display = 'none';
      renderKeyModalSessions();
      document.getElementById('apiKeyModal').classList.add('open');
    }

    function closeApiKeyModal() {
      document.getElementById('apiKeyModal').classList.remove('open');
    }

    function revealRawKey(label, rawKey) {
      lastRevealedRawKey = rawKey || '';
      const box = document.getElementById('newKeyRevealBox');
      if (!box || !rawKey) return;
      document.getElementById('newKeyRevealLabel').textContent = label;
      document.getElementById('newKeyRevealValue').textContent = rawKey;
      box.classList.add('open');
    }

    async function copyRevealedKey() {
      await copyTextWithFeedback(lastRevealedRawKey, 'copyRevealedKeyBtn', 'apiKeyManageMsg');
    }

    function useRevealedKeyInTester() {
      if (!lastRevealedRawKey) return;
      document.getElementById('apiKeyInput').value = lastRevealedRawKey;
      localStorage.setItem(STORAGE_KEY, lastRevealedRawKey);
      renderSnippet();
      showBanner('apiKeyManageMsg', true, 'Kunci aktif di dashboard diperbarui.');
    }

    async function submitApiKeyModal(ev) {
      ev.preventDefault();
      const errEl = document.getElementById('keyModalErrorMsg');
      errEl.style.display = 'none';
      if (REQUIRE_API_KEY && !getApiKey()) {
        showBanner('keyModalErrorMsg', false, 'API Key utama belum terisi. Masukkan API_KEY dari file .env ke kolom Integrasi PRG ADMIN terlebih dahulu.');
        return;
      }

      const name = document.getElementById('keyModalName').value.trim();
      const role = document.getElementById('keyModalRole').value;
      const ips = document.getElementById('keyModalIps').value.split(/\\r?\\n/).map((s) => s.trim()).filter(Boolean);
      const chats = document.getElementById('keyModalChats').value.split(/\\r?\\n/).map((s) => s.trim()).filter(Boolean);
      const expiresRaw = document.getElementById('keyModalExpires').value.trim();
      const expiresAt = expiresRaw ? new Date(expiresRaw).getTime() : null;

      try {
        const isEdit = Boolean(editingApiKeyId);
        const url = isEdit ? ('/api/keys/' + encodeURIComponent(editingApiKeyId)) : '/api/keys';
        const res = await fetch(url, {
          method: isEdit ? 'PUT' : 'POST',
          headers: authHeaders(),
          body: JSON.stringify({
            name,
            role,
            sessions: modalSelectedSessions,
            allowedIps: ips,
            allowedChats: chats,
            expiresAt,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          showBanner('keyModalErrorMsg', false, data.error || 'Gagal menyimpan kunci API.');
          return;
        }
        closeApiKeyModal();
        if (data.rawKey) {
          revealRawKey('Kunci API Baru Dibuat — Simpan & Salin Sekarang', data.rawKey);
        }
        showBanner('apiKeyManageMsg', true, isEdit ? 'Kunci API berhasil diperbarui.' : 'Kunci API baru berhasil dibuat.');
        await loadApiKeys();
      } catch (err) {
        showBanner('keyModalErrorMsg', false, err.message);
      }
    }

    async function rotateApiKey(id) {
      try {
        const res = await fetch('/api/keys/' + encodeURIComponent(id) + '/rotate', {
          method: 'POST',
          headers: authHeaders(),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          showBanner('apiKeyManageMsg', false, data.error || 'Gagal me-refresh kunci API.');
          return;
        }
        if (data.rawKey) {
          revealRawKey('Kunci API Berhasil Di-refresh — Salin Kunci Terbaru', data.rawKey);
          await initLocalApiKey();
        }
        showBanner('apiKeyManageMsg', true, 'Kunci API berhasil diperbarui (token baru aktif).');
        await loadApiKeys();
      } catch (err) {
        showBanner('apiKeyManageMsg', false, err.message);
      }
    }

    async function deleteApiKey(id) {
      try {
        const res = await fetch('/api/keys/' + encodeURIComponent(id), {
          method: 'DELETE',
          headers: authHeaders(),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          showBanner('apiKeyManageMsg', false, data.error || 'Gagal menghapus kunci API.');
          return;
        }
        showBanner('apiKeyManageMsg', true, data.message || 'Kunci API berhasil dihapus.');
        await loadApiKeys();
      } catch (err) {
        showBanner('apiKeyManageMsg', false, err.message);
      }
    }

    function showSnippet(kind) {
      currentSnippet = kind;
      document.getElementById('tabFetch').className = kind === 'fetch' ? 'btn' : 'btn ghost';
      document.getElementById('tabProgress').className = kind === 'progress' ? 'btn' : 'btn ghost';
      document.getElementById('tabActivation').className = kind === 'activation' ? 'btn' : 'btn ghost';
      document.getElementById('tabPrompt').className = kind === 'prompt' ? 'btn' : 'btn ghost';
      document.getElementById('tabPhp').className = kind === 'php' ? 'btn' : 'btn ghost';
      document.getElementById('tabOpenwa').className = kind === 'openwa' ? 'btn' : 'btn ghost';
      renderSnippet();
    }

    function renderSnippet() {
      const origin = window.location.origin;
      const key = getApiKey() || 'ISI_API_KEY_ANDA';
      const box = document.getElementById('snippetBox');

      if (currentSnippet === 'progress') {
        box.textContent = [
          '// Notifikasi WA saat progres member PRG SPIN mencapai 10 jam (+ button BUKA PRG SPIN):',
          'const res = await fetch("' + origin + '/api/send-progress", {',
          '  method: "POST",',
          '  headers: { "Content-Type": "application/json", "x-api-key": "' + key + '" },',
          '  body: JSON.stringify({',
          '    phone: "081234567890",',
          '    memberName: "Faiz",',
          '    hours: 10,',
          '    rewardText: "+1 Tiket Spin Gratis",',
          '    targetUrl: "https://prgspin.web.id",',
          '    buttonText: "BUKA PRG SPIN",',
          '    dedupeKey: "progress-10h-faiz"',
          '  })',
          '});',
          'const data = await res.json(); // { ok, mode: "progress", delivered, deliveryMode, targetUrl }'
        ].join('\\n');
        return;
      }

      if (currentSnippet === 'activation') {
        box.textContent = [
          '// 1. Kirim Button Aktivasi (cta_url / quick_reply — default https://prgspin.web.id/verifikasi?token={token}):',
          'const res = await fetch("' + origin + '/api/send-activation", {',
          '  method: "POST",',
          '  headers: { "Content-Type": "application/json", "x-api-key": "' + key + '" },',
          '  body: JSON.stringify({',
          '    phone: "081234567890",',
          '    mode: "activation",',
          '    buttonText: "AKTIVASI AKUN",',
          '    activationUrl: "https://prgspin.web.id/verifikasi?token={token}"',
          '  })',
          '});',
          'const data = await res.json(); // { ok, mode: "activation", delivered, deliveryMode, token, activationUrl }',
          '',
          '// 2. Di halaman /verifikasi PRG SPIN saat dibuka oleh user, verifikasi token:',
          'const cek = await fetch("' + origin + '/api/activation/verify", {',
          '  method: "POST",',
          '  headers: { "Content-Type": "application/json", "x-api-key": "' + key + '" },',
          '  body: JSON.stringify({ token })',
          '});',
          'const status = await cek.json(); // { ok: true, valid: true, phone }'
        ].join('\\n');
        return;
      }

      if (currentSnippet === 'prompt') {
        box.textContent = [
          'Integrasikan PRG SPIN (https://prgspin.web.id) dengan PRG BOT WhatsApp Gateway (' + origin + ') memakai header x-api-key: ' + key + '.',
          '',
          '1. Verifikasi Pendaftaran:',
          '   - OTP (6 Digit): POST ' + origin + '/api/send-otp dengan { phone, code, mode: "otp", header: "PRG ADMIN SPIN", ttlMinutes: 5 } (mendukung cta_copy Salin Kode OTP + fallback teks).',
          '   - Aktivasi Button: POST ' + origin + '/api/send-activation dengan { phone, mode: "activation", activationUrl: "https://prgspin.web.id/verifikasi?token={token}", buttonText: "AKTIVASI AKUN" }.',
          '   - Verifikasi Token: POST ' + origin + '/api/activation/verify dengan { token } -> { ok: true, valid: true, phone } (single-use).',
          '2. Notifikasi Progres 10 Jam:',
          '   - Saat total progres user mencapai >= 10 jam dan belum pernah dikirim (dedupeKey persisten):',
          '   - Panggil POST ' + origin + '/api/send-progress dengan JSON:',
          '     { phone, memberName, hours: 10, rewardText: "+1 Tiket Spin Gratis", targetUrl: "https://prgspin.web.id", buttonText: "BUKA PRG SPIN", dedupeKey: "progress-10h-<username>" }.'
        ].join('\\n');
        return;
      }

      if (currentSnippet === 'php') {
        box.textContent = [
          '$ch = curl_init("' + origin + '/api/send-otp");',
          'curl_setopt_array($ch, [',
          '  CURLOPT_POST => true,',
          '  CURLOPT_RETURNTRANSFER => true,',
          '  CURLOPT_HTTPHEADER => [',
          '    "Content-Type: application/json",',
          '    "x-api-key: ' + key + '"',
          '  ],',
          '  CURLOPT_POSTFIELDS => json_encode([',
          '    "phone" => $nomorWa,',
          '    "mode" => $pilihanMode, // "otp" atau "activation"',
          '    "code" => $kodeOtp,',
          '    "activationUrl" => "https://prgspin.web.id/verifikasi?token={token}",',
          '    "header" => "PRG ADMIN SPIN"',
          '  ])',
          ']);',
          '$response = curl_exec($ch);'
        ].join('\\n');
        return;
      }

      if (currentSnippet === 'openwa') {
        box.textContent = [
          '// Kompatibel OpenWA:',
          'await fetch("' + origin + '/api/sendText", {',
          '  method: "POST",',
          '  headers: {',
          '    "Content-Type": "application/json",',
          '    "x-api-key": "' + key + '"',
          '  },',
          '  body: JSON.stringify({',
          '    args: {',
          '      to: "6281234567890@c.us",',
          '      otp: "593849"',
          '    },',
          '    header: "PRG ADMIN SPIN",',
          '    buttonText: "SALIN KODE"',
          '  })',
          '});'
        ].join('\\n');
        return;
      }

      box.textContent = [
        '// Integrasi PRG ADMIN SPIN Lokal (OTP atau Aktivasi):',
        'const mode = selectedMethod; // "otp" | "activation"',
        'const res = await fetch("' + origin + '/api/send-otp", {',
        '  method: "POST",',
        '  headers: {',
        '    "Content-Type": "application/json",',
        '    "x-api-key": "' + key + '"',
        '  },',
        '  body: JSON.stringify({',
        '    phone: "081234567890",',
        '    mode,',
        '    code: mode === "otp" ? "593849" : undefined,',
        '    activationUrl: mode === "activation" ? (window.location.origin + "/verifikasi?token={token}") : undefined,',
        '    header: "PRG ADMIN SPIN",',
        '    buttonText: "SALIN KODE"',
        '  })',
        '});',
        'const data = await res.json();'
      ].join('\\n');
    }

    function updateChatSidebarHeader() {
      const avEl = document.getElementById('sidebarBotAvatar');
      const dotEl = document.getElementById('sidebarBotDot');
      const nameEl = document.getElementById('sidebarBotName');
      const idEl = document.getElementById('sidebarBotId');
      if (!avEl || !nameEl || !idEl) return;

      const active = sessionsCache.find((s) => s.sessionId === activeChatSessionId)
        || sessionsCache.find((s) => s.connected)
        || sessionsCache[0];

      if (!active) {
        applyAvatarToElement(avEl, '${safeBotName}', null);
        if (dotEl) dotEl.className = 'wa-status-dot';
        nameEl.textContent = '${safeBotName}';
        idEl.textContent = 'Belum ada sesi';
        return;
      }

      const meAvatar = active.meAvatarUrl || (active.meJid ? avatarUrlCache.get(active.meJid) : null) || null;
      applyAvatarToElement(avEl, active.sessionName || '${safeBotName}', meAvatar);
      if (dotEl) dotEl.className = 'wa-status-dot' + (active.connected ? ' online' : '');
      nameEl.textContent = active.sessionName || '${safeBotName}';
      idEl.textContent = active.meNumber ? ('ID +' + active.meNumber) : statusLabelFor(active);

      if (active.connected && active.meJid && !meAvatar && !avatarUrlCache.has(active.meJid)) {
        avatarUrlCache.set(active.meJid, null);
        fetch('/api/avatars', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ session: active.sessionId, jids: [active.meJid] }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            const url = d && d.avatars ? d.avatars[active.meJid] : null;
            if (url) {
              avatarUrlCache.set(active.meJid, url);
              applyAvatarToElement(avEl, active.sessionName || '${safeBotName}', url);
            }
          })
          .catch(() => {});
      }
    }

    async function refreshStatus() {
      try {
        const res = await fetch('/api/status');
        const data = await res.json();
        sessionsCache = Array.isArray(data.sessions) ? data.sessions : [];

        renderSessionList();
        syncSessionSelectors();
        updateChatSidebarHeader();

        if (modalShowingResult && modalExistingSessionId) {
          const target = sessionsCache.find((s) => s.sessionId === modalExistingSessionId);
          if (target) {
            renderPairingVisual(document.getElementById('modalResultContent'), target);
            if (target.connected) {
              setTimeout(() => {
                if (modalShowingResult) closePairingModal();
              }, 1200);
            }
          }
        }
      } catch (e) {
        const idEl = document.getElementById('sidebarBotId');
        if (idEl) idEl.textContent = 'Offline';
      }
    }

    function setChatScope(scope) {
      currentChatScope = scope;
      document.querySelectorAll('.scope-btn').forEach((el) => {
        el.classList.toggle('active', el.getAttribute('data-scope') === scope);
      });
      document.getElementById('chatFilterPills').style.display = scope === 'chats' ? 'flex' : 'none';
      loadChats();
    }

    function setChatFilter(filter) {
      currentChatFilter = filter;
      document.querySelectorAll('.filter-pill').forEach((el) => {
        el.classList.toggle('active', el.getAttribute('data-filter') === filter);
      });
      loadChats();
    }

    function onChatSessionChange() {
      activeChatSessionId = document.getElementById('chatSessionSelect').value;
      selectedChat = null;
      document.getElementById('chatEmptyState').style.display = 'flex';
      document.getElementById('chatThreadWrap').classList.remove('open');
      updateChatSidebarHeader();
      loadChats();
    }

    function debouncedLoadChats() {
      clearTimeout(chatSearchTimer);
      chatSearchTimer = setTimeout(loadChats, 250);
    }

    async function fetchMissingAvatars(chats) {
      const missing = chats
        .filter((c) => !c.isChannel && !avatarUrlCache.has(c.jid))
        .slice(0, 15)
        .map((c) => c.jid);
      if (missing.length === 0) return;

      try {
        const res = await fetch('/api/avatars', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ session: activeChatSessionId || undefined, jids: missing }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!data.avatars) return;
        let updated = false;
        for (const [jid, url] of Object.entries(data.avatars)) {
          avatarUrlCache.set(jid, url);
          if (url) updated = true;
        }
        if (updated) {
          document.querySelectorAll('[data-avatar-jid]').forEach((el) => {
            const jid = el.getAttribute('data-avatar-jid');
            const name = el.getAttribute('data-avatar-name') || '?';
            const url = avatarUrlCache.get(jid);
            if (url) applyAvatarToElement(el, name, url);
          });
          if (selectedChat && avatarUrlCache.get(selectedChat.jid)) {
            applyAvatarToElement(
              document.getElementById('activeChatAvatar'),
              selectedChat.name || selectedChat.number,
              avatarUrlCache.get(selectedChat.jid)
            );
          }
        }
      } catch (e) {}
    }

    async function loadChats() {
      const listEl = document.getElementById('chatList');
      if (REQUIRE_API_KEY && !getApiKey()) {
        listEl.innerHTML = '<div style="padding:14px; color:#991b1b; font-size:0.84rem;">Masukkan API Key di tab API terlebih dahulu untuk memuat obrolan.</div>';
        return;
      }
      if (sessionsCache.length === 0) {
        listEl.innerHTML = '<div style="padding:14px; color:var(--muted); font-size:0.84rem;">Buat sesi di tab Dashboard terlebih dahulu.</div>';
        return;
      }

      const q = (document.getElementById('chatSearch').value || '').trim();
      const params = new URLSearchParams({
        limit: '80',
        filter: currentChatFilter,
        scope: currentChatScope,
      });
      if (activeChatSessionId) params.set('session', activeChatSessionId);
      if (q) params.set('q', q);

      try {
        const res = await fetch('/api/chats?' + params.toString(), { headers: authHeaders() });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          listEl.innerHTML = '';
          const msg = document.createElement('div');
          msg.style.padding = '14px';
          msg.style.fontSize = '0.84rem';
          msg.textContent = data.error || 'Gagal memuat obrolan (periksa API Key di tab API).';
          listEl.appendChild(msg);
          return;
        }

        listEl.innerHTML = '';
        if (!data.chats || data.chats.length === 0) {
          const empty = document.createElement('div');
          empty.style.padding = '14px';
          empty.style.fontSize = '0.84rem';
          empty.style.color = '#666666';
          empty.textContent = currentChatScope === 'channels'
            ? 'Belum ada saluran tersimpan.'
            : 'Belum ada obrolan untuk filter ini.';
          listEl.appendChild(empty);
          return;
        }

        for (const chat of data.chats) {
          if (chat.avatarUrl) avatarUrlCache.set(chat.jid, chat.avatarUrl);
          const item = document.createElement('div');
          item.className = 'chat-item' + (selectedChat && selectedChat.jid === chat.jid ? ' active' : '');
          item.onclick = () => selectChat(chat);

          const av = document.createElement('div');
          av.className = 'avatar-circle';
          av.setAttribute('data-avatar-jid', chat.jid);
          av.setAttribute('data-avatar-name', chat.name || chat.number);
          applyAvatarToElement(av, chat.name || chat.number, avatarUrlCache.get(chat.jid) || chat.avatarUrl);

          const meta = document.createElement('div');
          meta.className = 'chat-meta';

          const top = document.createElement('div');
          top.className = 'chat-top';

          const nameSpan = document.createElement('span');
          nameSpan.className = 'chat-name';
          nameSpan.textContent = chat.name || chat.number;
          if (chat.isGroup) {
            const grp = document.createElement('span');
            grp.className = 'tag-pill';
            grp.textContent = 'Grup';
            nameSpan.appendChild(grp);
          }
          if (chat.unreadCount > 0) {
            const un = document.createElement('span');
            un.className = 'tag-pill';
            un.textContent = String(chat.unreadCount);
            nameSpan.appendChild(un);
          }

          const timeSpan = document.createElement('span');
          timeSpan.className = 'chat-time';
          timeSpan.textContent = formatShortDate(chat.lastMessageAt);

          top.appendChild(nameSpan);
          top.appendChild(timeSpan);

          const prev = document.createElement('div');
          prev.className = 'chat-preview';
          prev.textContent = (chat.lastMessageFromMe ? 'Anda: ' : '') + (chat.lastMessageText || chat.number);

          meta.appendChild(top);
          meta.appendChild(prev);
          item.appendChild(av);
          item.appendChild(meta);
          listEl.appendChild(item);
        }

        void fetchMissingAvatars(data.chats);
      } catch (err) {
        listEl.innerHTML = '';
        const div = document.createElement('div');
        div.style.padding = '14px';
        div.textContent = 'Error memuat obrolan: ' + err.message;
        listEl.appendChild(div);
      }
    }

    async function selectChat(chat) {
      selectedChat = chat;
      document.getElementById('chatEmptyState').style.display = 'none';
      document.getElementById('chatThreadWrap').classList.add('open');
      document.getElementById('activeChatTitle').textContent = chat.name || chat.number;
      document.getElementById('activeChatJid').textContent = chat.number || chat.jid;
      applyAvatarToElement(
        document.getElementById('activeChatAvatar'),
        chat.name || chat.number,
        avatarUrlCache.get(chat.jid) || chat.avatarUrl
      );
      document.getElementById('toInput').value = chat.jid;
      loadChats();
      await loadChatMessages(chat.jid);
    }

    async function refreshActiveChat() {
      if (selectedChat) await loadChatMessages(selectedChat.jid);
      await loadChats();
    }

    async function openChatProfileModal() {
      if (!selectedChat) return;
      const modal = document.getElementById('profileModal');
      const body = document.getElementById('profileModalBody');
      document.getElementById('profileModalTitle').textContent = 'Profil ' + (selectedChat.isGroup ? 'Grup' : 'Kontak');
      body.innerHTML = '<div style="padding:24px; color:#666666;">Mengambil info profil WhatsApp...</div>';
      modal.classList.add('open');

      try {
        const params = new URLSearchParams();
        if (activeChatSessionId) params.set('session', activeChatSessionId);
        const res = await fetch(
          '/api/chats/' + encodeURIComponent(selectedChat.jid) + '/profile?' + params.toString(),
          { headers: authHeaders() }
        );
        const data = await res.json();
        if (!res.ok || !data.ok) {
          body.textContent = data.error || 'Gagal memuat profil.';
          return;
        }
        const p = data.profile;
        if (p.avatarUrl) avatarUrlCache.set(p.jid, p.avatarUrl);

        body.innerHTML = '';
        const av = document.createElement('div');
        av.className = 'profile-avatar-lg';
        applyAvatarToElement(av, p.name || p.number, p.avatarUrl);

        const title = document.createElement('div');
        title.style.fontWeight = '800';
        title.style.fontSize = '1.1rem';
        title.textContent = p.name || p.number;

        const sub = document.createElement('div');
        sub.style.fontFamily = 'monospace';
        sub.style.fontSize = '0.8rem';
        sub.style.color = '#666666';
        sub.style.marginBottom = '14px';
        sub.textContent = p.number || p.jid;

        body.appendChild(av);
        body.appendChild(title);
        body.appendChild(sub);

        const addRow = (k, v) => {
          const r = document.createElement('div');
          r.className = 'profile-row';
          const s1 = document.createElement('span');
          s1.textContent = k;
          const s2 = document.createElement('strong');
          s2.textContent = v;
          r.appendChild(s1);
          r.appendChild(s2);
          body.appendChild(r);
        };

        addRow('JID', p.jid);
        addRow('Tipe', p.isChannel ? 'Saluran' : (p.isGroup ? 'Grup' : 'Obrolan 1:1'));
        if (p.memberCount !== null && p.memberCount !== undefined) {
          addRow('Jumlah Anggota', String(p.memberCount));
        }
        addRow(p.isGroup ? 'Deskripsi Grup' : 'Info / Bio', p.about || '-');

        const btnWrap = document.createElement('div');
        btnWrap.className = 'row';
        btnWrap.style.marginTop = '16px';

        const otpBtn = document.createElement('button');
        otpBtn.type = 'button';
        otpBtn.className = 'btn';
        otpBtn.textContent = 'Kirim OTP Salin';
        otpBtn.onclick = async () => {
          closeProfileModal();
          await sendQuickOtp();
        };

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'btn ghost';
        closeBtn.textContent = 'Tutup';
        closeBtn.onclick = closeProfileModal;

        btnWrap.appendChild(otpBtn);
        btnWrap.appendChild(closeBtn);
        body.appendChild(btnWrap);
      } catch (err) {
        body.textContent = 'Error: ' + err.message;
      }
    }

    async function loadChatMessages(jid, opts) {
      const silent = Boolean(opts && opts.silent);
      const box = document.getElementById('chatMessages');
      const wasNearBottom = (box.scrollHeight - box.scrollTop - box.clientHeight) < 80;
      const params = new URLSearchParams({ limit: '50' });
      if (activeChatSessionId) params.set('session', activeChatSessionId);

      try {
        const res = await fetch('/api/chats/' + encodeURIComponent(jid) + '/messages?' + params.toString(), {
          headers: authHeaders(),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          if (!silent) {
            box.innerHTML = '';
            box.textContent = data.error || 'Gagal memuat pesan.';
          }
          return;
        }
        const list = Array.isArray(data.messages) ? data.messages : [];
        const sig = jid + '|' + list.map((m) => m.id + ':' + (m.timestampMs || '')).join(',');
        if (silent && sig === lastRenderedMsgSig) {
          return;
        }
        lastRenderedMsgSig = sig;

        box.innerHTML = '';
        if (list.length === 0) {
          const empty = document.createElement('div');
          empty.style.color = '#666666';
          empty.style.fontSize = '0.84rem';
          empty.style.margin = 'auto';
          empty.textContent = 'Belum ada pesan tersimpan di obrolan ini.';
          box.appendChild(empty);
          return;
        }

        let lastDayKey = '';
        for (const m of list) {
          if (m.timestampMs) {
            const dayKey = new Date(m.timestampMs).toDateString();
            if (dayKey !== lastDayKey) {
              lastDayKey = dayKey;
              const sep = document.createElement('div');
              sep.className = 'date-sep';
              sep.textContent = formatDayHeading(m.timestampMs);
              box.appendChild(sep);
            }
          }

          const b = document.createElement('div');
          b.className = 'bubble ' + (m.fromMe ? 'out' : 'in');

          if (m.card && (m.card.body || m.card.header || m.card.buttonText)) {
            if (m.card.header) {
              const hdr = document.createElement('div');
              hdr.className = 'bubble-card-head';
              hdr.textContent = m.card.header;
              b.appendChild(hdr);
            }
            const bodyDiv = document.createElement('div');
            bodyDiv.innerHTML = formatWaTextHtml(m.card.body || m.text || '');
            b.appendChild(bodyDiv);
            if (m.card.footer) {
              const ftr = document.createElement('div');
              ftr.className = 'bubble-card-foot';
              ftr.textContent = m.card.footer;
              b.appendChild(ftr);
            }
            if (m.card.buttonText) {
              const copyBtn = document.createElement('button');
              copyBtn.type = 'button';
              copyBtn.className = 'bubble-card-btn';
              copyBtn.textContent = m.card.buttonText;
              if (m.card.copyCode) {
                copyBtn.onclick = async () => {
                  try {
                    await navigator.clipboard.writeText(m.card.copyCode);
                    copyBtn.textContent = '✓ Tersalin (' + m.card.copyCode + ')';
                    setTimeout(() => { copyBtn.textContent = m.card.buttonText; }, 1800);
                  } catch (e) {}
                };
              }
              b.appendChild(copyBtn);
            }
          } else {
            const txt = document.createElement('div');
            txt.innerHTML = formatWaTextHtml(m.text || '[Pesan]');
            b.appendChild(txt);
          }

          const meta = document.createElement('div');
          meta.className = 'bubble-meta';
          meta.textContent = (m.fromMe ? '' : ((m.senderDisplay || '') + ' • ')) + formatTime(m.timestampMs);
          b.appendChild(meta);
          box.appendChild(b);
        }
        if (!silent || wasNearBottom) {
          box.scrollTop = box.scrollHeight;
        }
      } catch (err) {
        if (!silent) {
          box.innerHTML = '';
          box.textContent = 'Error: ' + err.message;
        }
      }
    }

    async function sendQuickReply() {
      if (!selectedChat) {
        showBanner('chatActionMsg', false, 'Pilih obrolan terlebih dahulu.');
        return;
      }
      const input = document.getElementById('quickReplyInput');
      const text = input.value.trim();
      if (!text) return;
      try {
        const res = await fetch('/api/send-text', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ session: activeChatSessionId || undefined, to: selectedChat.jid, text }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          showBanner('chatActionMsg', false, data.error || 'Gagal kirim pesan.');
          return;
        }
        input.value = '';
        showBanner('chatActionMsg', true, 'Terkirim (ID: ' + data.messageId + ')');
        await loadChatMessages(selectedChat.jid);
        loadChats();
      } catch (err) {
        showBanner('chatActionMsg', false, err.message);
      }
    }

    async function sendQuickOtp() {
      if (!selectedChat) {
        showBanner('chatActionMsg', false, 'Pilih obrolan terlebih dahulu.');
        return;
      }
      try {
        const res = await fetch('/api/send-otp', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ session: activeChatSessionId || undefined, to: selectedChat.jid }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          showBanner('chatActionMsg', false, data.error || 'Gagal kirim OTP.');
          return;
        }
        showBanner('chatActionMsg', true, 'OTP "' + data.code + '" terkirim dengan tombol Salin Kode.');
        await loadChatMessages(selectedChat.jid);
        loadChats();
      } catch (err) {
        showBanner('chatActionMsg', false, err.message);
      }
    }

    // OTP Test Tab controls
    function setRecipientType(type) {
      recipientType = type;
      document.getElementById('recipPersonalBtn').classList.toggle('active', type === 'personal');
      document.getElementById('recipGroupBtn').classList.toggle('active', type === 'group');
      const label = document.getElementById('toInputLabel');
      const input = document.getElementById('toInput');
      if (type === 'group') {
        label.textContent = 'ID Grup WhatsApp';
        input.placeholder = 'Contoh: 120363012345678901@g.us';
      } else {
        label.textContent = 'Nomor Telepon Penerima';
        input.placeholder = '+6281234567890 atau 0812...';
      }
    }

    function setMsgTestType(type) {
      msgTestType = type;
      document.getElementById('msgTypeOtpBtn').classList.toggle('active', type === 'otp');
      document.getElementById('msgTypeActivationBtn').classList.toggle('active', type === 'activation');
      document.getElementById('msgTypeProgressBtn').classList.toggle('active', type === 'progress');
      document.getElementById('msgTypeTextBtn').classList.toggle('active', type === 'text');
      document.getElementById('otpFieldsWrap').style.display = type === 'text' ? 'none' : 'block';
      document.getElementById('otpCodeRowWrap').style.display = type === 'otp' ? 'block' : 'none';
      document.getElementById('activationUrlWrap').style.display = type === 'activation' ? 'block' : 'none';
      document.getElementById('progressFieldsWrap').style.display = type === 'progress' ? 'block' : 'none';
      document.getElementById('buttonInputWrap').style.display = (type === 'activation' || type === 'progress') ? 'block' : 'none';
      const btnInputEl = document.getElementById('buttonInput');
      const curBtn = btnInputEl.value.trim();
      if (type === 'activation' && (!curBtn || curBtn === 'SALIN KODE' || curBtn === 'Buka PRG SPIN')) {
        btnInputEl.value = 'AKTIVASI AKUN';
      } else if (type === 'progress' && (!curBtn || curBtn === 'SALIN KODE' || curBtn === 'AKTIVASI AKUN')) {
        btnInputEl.value = 'Buka PRG SPIN';
      }
      document.getElementById('bodyInputLabel').textContent =
        type === 'activation'
          ? 'Isi Pesan (opsional, pakai {token} atau {code})'
          : type === 'progress'
            ? 'Isi Pesan (opsional, pakai {name}, {hours}, {url})'
            : type === 'otp'
              ? 'Isi Pesan (opsional untuk template kustom, pakai {code})'
              : 'Isi Pesan';
      updatePreview();
    }

    function fillRandomOtp() {
      const arr = new Uint32Array(1);
      window.crypto.getRandomValues(arr);
      document.getElementById('codeInput').value = String(100000 + (arr[0] % 900000));
      updatePreview();
    }

    function updatePreview() {
      const code = document.getElementById('codeInput').value.trim() || '593849';
      const header = document.getElementById('headerInput').value.trim() || 'PRG ADMIN SPIN';
      const footer = document.getElementById('footerInput').value.trim() || '${safeBotName}';
      const customBody = document.getElementById('bodyInput').value.trim();
      const rawActUrl = document.getElementById('activationUrlInput').value.trim();
      const previewActUrl = rawActUrl
        ? rawActUrl.replaceAll('{token}', 'demoToken123').replaceAll('{code}', code)
        : 'https://prgspin.web.id/verifikasi?token=demoToken123';

      const hdrEl = document.getElementById('prevHeader');
      const ftrEl = document.getElementById('prevFooter');
      const btnEl = document.getElementById('prevBtn');
      const bodyEl = document.getElementById('prevBody');

      if (msgTestType === 'text') {
        hdrEl.style.display = 'none';
        ftrEl.style.display = 'none';
        btnEl.style.display = 'none';
        bodyEl.innerHTML = formatWaTextHtml(customBody || 'Masukkan isi pesan Anda di sebelah kiri...');
        return;
      }

      if (msgTestType === 'activation') {
        const actBtnLabel = document.getElementById('buttonInput').value.trim() || 'AKTIVASI AKUN';
        hdrEl.style.display = 'block';
        ftrEl.style.display = 'block';
        btnEl.style.display = 'block';
        hdrEl.textContent = header;
        ftrEl.textContent = footer;
        btnEl.textContent = actBtnLabel;
        const actPreviewBody = customBody
          ? customBody.replaceAll('{url}', previewActUrl).replaceAll('{code}', code).replaceAll('{token}', 'demoToken123')
          : [
              '*Aktivasi Pendaftaran Akun*',
              'Terima kasih telah mendaftar di layanan *PRG SPIN*.',
              '',
              'Tekan tombol *' + actBtnLabel + '* di bawah untuk langsung menuju halaman verifikasi & mengaktifkan akun Anda secara otomatis.',
              '',
              'Demi keamanan, tombol aktivasi ini berlaku selama *5 menit* dan hanya dapat dipakai 1 kali.'
            ].join('\\n');
        bodyEl.innerHTML = formatWaTextHtml(actPreviewBody);
        return;
      }

      if (msgTestType === 'progress') {
        const progBtnLabel = document.getElementById('buttonInput').value.trim() || 'BUKA PRG SPIN';
        const progName = document.getElementById('memberNameInput').value.trim() || 'Member PRG SPIN';
        const progHours = String(Math.min(10, Number(document.getElementById('progressHoursInput').value.trim()) || 10));
        const progUrlRaw = document.getElementById('progressUrlInput').value.trim();
        const progUrl = (!progUrlRaw || /localhost|127\.0\.0\.1|\{APP_URL\}/i.test(progUrlRaw)) ? 'https://prgspin.web.id' : progUrlRaw;
        hdrEl.style.display = 'block';
        ftrEl.style.display = 'block';
        btnEl.style.display = 'block';
        hdrEl.textContent = header;
        ftrEl.textContent = footer;
        btnEl.textContent = progBtnLabel;
        const progPreviewBody = customBody
          ? customBody.replaceAll('{name}', progName).replaceAll('{hours}', progHours).replaceAll('{url}', progUrl)
          : [
              '*Notifikasi Progres ' + progHours + ' Jam*',
              'Selamat *' + progName + '*! Progres bermain Anda di *PRG SPIN* telah mencapai *' + progHours + ' jam*. Anda berhak mendapatkan *1 Tiket Spin Gratis*!',
              '',
              'Tekan tombol *' + progBtnLabel + '* di bawah untuk langsung masuk ke website *PRG SPIN*.'
            ].join('\\n');
        bodyEl.innerHTML = formatWaTextHtml(progPreviewBody);
        return;
      }

      hdrEl.style.display = 'block';
      ftrEl.style.display = 'block';
      btnEl.style.display = 'block';
      btnEl.textContent = document.getElementById('buttonInput').value.trim() || 'SALIN KODE';
      hdrEl.textContent = header;
      ftrEl.textContent = footer;
      const rawPreviewBody = customBody
        ? customBody.replaceAll('{code}', code)
        : [
            '*Kode Verifikasi Pendaftaran*',
            'Terima kasih telah mendaftar di layanan *PRG SPIN*.',
            '',
            'Kode Verifikasi (OTP) Anda:',
            '*' + code + '*',
            '',
            'Silakan masukkan ' + code.length + ' digit kode di atas pada halaman verifikasi untuk mengaktifkan akun Anda. Demi keamanan, kode ini berlaku selama *5 menit*. Jangan berikan kode ini kepada siapa pun.'
          ].join('\\n');
      bodyEl.innerHTML = formatWaTextHtml(rawPreviewBody);
    }

    ['codeInput', 'headerInput', 'footerInput', 'buttonInput', 'bodyInput', 'activationUrlInput', 'memberNameInput', 'progressHoursInput', 'progressUrlInput'].forEach((id) => {
      document.getElementById(id).addEventListener('input', updatePreview);
    });

    async function sendTestMessage(ev) {
      ev.preventDefault();
      const respBox = document.getElementById('apiResponseBox');
      try {
        const sessionId = document.getElementById('otpSessionSelect').value || undefined;
        const to = document.getElementById('toInput').value.trim();

        let res;
        if (msgTestType === 'text') {
          const text = document.getElementById('bodyInput').value.trim();
          res = await fetch('/api/send-text', {
            method: 'POST',
            headers: authHeaders(),
            body: JSON.stringify({ session: sessionId, to, text }),
          });
        } else if (msgTestType === 'progress') {
          res = await fetch('/api/send-progress', {
            method: 'POST',
            headers: authHeaders(),
            body: JSON.stringify({
              session: sessionId,
              phone: to,
              memberName: document.getElementById('memberNameInput').value.trim() || undefined,
              hours: Number(document.getElementById('progressHoursInput').value) || 10,
              targetUrl: document.getElementById('progressUrlInput').value.trim() || undefined,
              header: document.getElementById('headerInput').value.trim() || undefined,
              buttonText: document.getElementById('buttonInput').value.trim() || undefined,
              footer: document.getElementById('footerInput').value.trim() || undefined,
              body: document.getElementById('bodyInput').value.trim() || undefined,
            }),
          });
        } else {
          res = await fetch('/api/send-otp', {
            method: 'POST',
            headers: authHeaders(),
            body: JSON.stringify({
              session: sessionId,
              phone: to,
              mode: msgTestType,
              activationUrl: msgTestType === 'activation' ? (document.getElementById('activationUrlInput').value.trim() || undefined) : undefined,
              code: msgTestType === 'otp' ? (document.getElementById('codeInput').value.trim() || undefined) : undefined,
              header: document.getElementById('headerInput').value.trim() || undefined,
              buttonText: msgTestType === 'activation' ? (document.getElementById('buttonInput').value.trim() || undefined) : undefined,
              footer: document.getElementById('footerInput').value.trim() || undefined,
              body: document.getElementById('bodyInput').value.trim() || undefined,
            }),
          });
        }

        const data = await res.json();
        respBox.textContent = JSON.stringify(data, null, 2);
        if (!res.ok || !data.ok) {
          showBanner('sendOtpMsg', false, data.error || 'Gagal mengirim pesan.');
          return;
        }
        if (msgTestType === 'activation' && data.delivered === false) {
          const firstErr = (data.attempts || []).find((a) => a.ackError || a.errorMessage);
          const errInfo = firstErr ? ('error=' + (firstErr.ackError || 'c1')) : 'tertahan c1';
          showBanner(
            'sendOtpMsg',
            false,
            'Tombol aktivasi belum terkirim c2 (' + errInfo + ' — diblokir server WhatsApp non-WABA). Cek detail di kotak Respons API.'
          );
          return;
        }
        showBanner(
          'sendOtpMsg',
          true,
          msgTestType === 'activation'
            ? ('Button aktivasi "' + (data.deliveryMode || 'cta_url') + '" terkirim c2 ke ' + data.to)
            : msgTestType === 'progress'
              ? ('Notifikasi progres ' + (data.hours || 10) + ' jam (' + (data.deliveryMode || 'cta_url') + ') terkirim ke ' + data.to)
              : msgTestType === 'otp'
              ? ('OTP "' + data.code + '" terkirim ke ' + data.to + ' (' + (data.receiptStatus || 'sent') + ')')
              : ('Pesan teks terkirim ke ' + to)
        );
        loadChats();
        if (selectedChat) loadChatMessages(selectedChat.jid);
      } catch (err) {
        respBox.textContent = String(err);
        showBanner('sendOtpMsg', false, err.message);
      }
    }

    function connectRealtimeEvents() {
      if (realtimeEventSource) {
        try { realtimeEventSource.close(); } catch (e) {}
        realtimeEventSource = null;
      }
      if (typeof EventSource === 'undefined') return;
      const key = getApiKey();
      if (REQUIRE_API_KEY && !key) return;
      const url = '/api/events' + (key ? ('?api_key=' + encodeURIComponent(key)) : '');
      const es = new EventSource(url);
      realtimeEventSource = es;

      es.addEventListener('chat_update', (ev) => {
        try {
          const payload = JSON.parse(ev.data || '{}');
          if (activeChatSessionId && payload.sessionId && payload.sessionId !== activeChatSessionId) {
            return;
          }
          clearTimeout(realtimeChatsDebounce);
          realtimeChatsDebounce = setTimeout(() => {
            loadChats();
            if (selectedChat) {
              loadChatMessages(selectedChat.jid, { silent: true });
            }
          }, 120);
        } catch (e) {}
      });
    }

    (async function boot() {
      await initLocalApiKey();
      updatePreview();
      await refreshStatus();
      await loadApiKeys();
      await loadChats();
      connectRealtimeEvents();
      setInterval(refreshStatus, 1800);
      setInterval(() => {
        loadChats();
        if (activeTabName === 'chats' && selectedChat) {
          loadChatMessages(selectedChat.jid, { silent: true });
        }
      }, 3000);
    })();
  </script>
</body>
</html>`;
}
