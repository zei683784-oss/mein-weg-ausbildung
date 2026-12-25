/* ============================================================================
 * RecurringDialogueUI.js
 * Phase 2B — Lightweight Mobile-First Dialogue Card
 *  - Zero WebGLRenderers, zero setInterval loops, zero backdrop-filter blur.
 *  - Positioned at lower-center so it NEVER overlaps #gs-top-stack or any
 *    scene objective bar / top HUD chip.
 *  - Not registered in FULLSCREEN_MODAL_SELECTORS, so the 3D scene keeps
 *    rendering smoothly behind the dialogue while the NPC stays locked facing
 *    the player.
 *  - Smooth open/close transition (opacity + translateY), NO forced auto-close
 *    timer while reading, clean Escape/scrim/button dismissal, full destroy().
 * ============================================================================ */

const STYLE_ID = 'rc-dialogue-ui-styles';
const EXIT_MS = 190;

function ensureStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = `
    .rc-dialogue-backdrop {
      position: absolute;
      inset: 0;
      z-index: 22;
      display: flex;
      align-items: flex-end;
      justify-content: center;
      padding: 12px 12px calc(14px + env(safe-area-inset-bottom, 0px));
      background: rgba(2, 6, 23, 0.22);
      opacity: 0;
      pointer-events: none;
      transition: opacity ${EXIT_MS}ms ease;
    }
    .rc-dialogue-backdrop.open {
      opacity: 1;
      pointer-events: auto !important;
    }
    .rc-dialogue-card {
      width: min(460px, calc(100vw - 24px));
      max-height: 54dvh;
      overflow-y: auto;
      background: rgba(15, 23, 42, 0.96);
      border: 1.5px solid rgba(56, 189, 248, 0.58);
      border-radius: 18px;
      padding: 14px 16px;
      color: #f8fafc;
      box-shadow: 0 18px 42px rgba(0, 0, 0, 0.65);
      transform: translateY(14px);
      transition: transform ${EXIT_MS}ms ease;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      pointer-events: auto !important;
      touch-action: pan-y;
    }
    .rc-dialogue-backdrop.open .rc-dialogue-card {
      transform: translateY(0);
    }
    .rc-dlg-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding-bottom: 8px;
      margin-bottom: 10px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.24);
    }
    .rc-dlg-title-wrap {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .rc-dlg-name-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .rc-dlg-name {
      font-size: 0.98rem;
      font-weight: 800;
      color: #f8fafc;
    }
    .rc-dlg-badge {
      font-size: 0.68rem;
      font-weight: 800;
      color: #bae6fd;
      background: rgba(2, 132, 199, 0.28);
      border: 1px solid rgba(56, 189, 248, 0.48);
      border-radius: 999px;
      padding: 2px 8px;
      white-space: nowrap;
    }
    .rc-dlg-role {
      font-size: 0.72rem;
      color: #94a3b8;
      font-weight: 600;
    }
    .rc-dlg-x {
      min-width: 38px;
      min-height: 38px;
      border-radius: 10px;
      border: 1px solid rgba(148, 163, 184, 0.35);
      background: rgba(30, 41, 59, 0.9);
      color: #e2e8f0;
      font-size: 0.95rem;
      font-weight: 800;
      cursor: pointer;
      flex-shrink: 0;
    }
    .rc-dlg-text {
      font-size: 0.9rem;
      line-height: 1.55;
      color: #f1f5f9;
      margin: 0 0 12px 0;
      unicode-bidi: plaintext;
    }
    .rc-dlg-choices {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .rc-dlg-choice {
      width: 100%;
      min-height: 44px;
      padding: 10px 14px;
      border-radius: 12px;
      border: 1px solid rgba(56, 189, 248, 0.45);
      background: rgba(30, 41, 59, 0.92);
      color: #e0f2fe;
      font-size: 0.84rem;
      font-weight: 700;
      text-align: start;
      cursor: pointer;
      transition: background 120ms ease, transform 120ms ease;
    }
    .rc-dlg-choice:active {
      background: rgba(2, 132, 199, 0.42);
      transform: scale(0.99);
    }
    .rc-dlg-close {
      width: 100%;
      min-height: 44px;
      padding: 10px 14px;
      border-radius: 12px;
      border: 1px solid rgba(148, 163, 184, 0.42);
      background: rgba(14, 165, 233, 0.2);
      color: #e0f2fe;
      font-size: 0.86rem;
      font-weight: 800;
      cursor: pointer;
    }
    .rc-dlg-close:active {
      background: rgba(14, 165, 233, 0.36);
    }
    /* Secondary compact talk button inside scene action stacks */
    .rc-talk-btn {
      display: none;
      align-items: center;
      gap: 7px;
      min-height: 44px;
      padding: 10px 15px;
      border-radius: 14px;
      border: 2px solid rgba(186, 230, 253, 0.8);
      background: linear-gradient(135deg, #0ea5e9, #0369a1);
      color: #f8fafc;
      font-size: 0.84rem;
      font-weight: 800;
      box-shadow: 0 6px 18px rgba(2, 132, 199, 0.42);
      cursor: pointer;
      pointer-events: auto !important;
      white-space: nowrap;
    }
    .rc-talk-btn.visible {
      display: inline-flex;
    }
    @media (max-height: 500px) {
      .rc-dialogue-card {
        max-height: 68dvh;
        padding: 10px 12px;
      }
      .rc-dlg-text {
        font-size: 0.82rem;
        margin-bottom: 8px;
      }
      .rc-dlg-choice, .rc-dlg-close {
        min-height: 40px;
        padding: 8px 12px;
        font-size: 0.78rem;
      }
      .rc-talk-btn {
        min-height: 40px;
        padding: 8px 12px;
        font-size: 0.78rem;
      }
    }
  `;
  document.head.appendChild(s);
}

export class RecurringDialogueUI {
  constructor(parentEl) {
    this._parent = parentEl;
    this._root = null;
    this._isOpen = false;
    this._onClose = null;
    this._exitTimer = null;
    this._keyHandler = null;
    ensureStyles();
  }

  isOpen() {
    return this._isOpen;
  }

  open(dialogue, { onChoice = null, onClose = null } = {}) {
    if (!dialogue || !this._parent) return false;
    this._clearExitTimer();
    this._removeDomOnly();

    this._isOpen = true;
    this._onClose = typeof onClose === 'function' ? onClose : null;

    const backdrop = document.createElement('div');
    backdrop.className = 'rc-dialogue-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('dir', dialogue.isRtl ? 'rtl' : 'ltr');

    const card = document.createElement('div');
    card.className = 'rc-dialogue-card';

    const head = document.createElement('div');
    head.className = 'rc-dlg-head';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'rc-dlg-title-wrap';

    const nameRow = document.createElement('div');
    nameRow.className = 'rc-dlg-name-row';

    const nameEl = document.createElement('span');
    nameEl.className = 'rc-dlg-name';
    nameEl.textContent = dialogue.name;

    const badgeEl = document.createElement('span');
    badgeEl.className = 'rc-dlg-badge';
    badgeEl.textContent = dialogue.badge;

    nameRow.append(nameEl, badgeEl);

    const roleEl = document.createElement('div');
    roleEl.className = 'rc-dlg-role';
    roleEl.textContent = dialogue.role;

    titleWrap.append(nameRow, roleEl);

    const xBtn = document.createElement('button');
    xBtn.type = 'button';
    xBtn.className = 'rc-dlg-x';
    xBtn.setAttribute('aria-label', dialogue.closeLabel || 'Close');
    xBtn.textContent = '✕';
    xBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.close();
    });

    head.append(titleWrap, xBtn);

    const textEl = document.createElement('p');
    textEl.className = 'rc-dlg-text';
    textEl.textContent = dialogue.text;

    const choicesWrap = document.createElement('div');
    choicesWrap.className = 'rc-dlg-choices';

    const renderCloseButton = () => {
      choicesWrap.innerHTML = '';
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'rc-dlg-close';
      closeBtn.textContent = dialogue.closeLabel || 'Close';
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.close();
      });
      choicesWrap.appendChild(closeBtn);
    };

    const list = Array.isArray(dialogue.choices) ? dialogue.choices : [];
    if (list.length > 0) {
      for (let i = 0; i < list.length; i++) {
        const ch = list[i];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'rc-dlg-choice';
        btn.textContent = ch.label;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (typeof onChoice === 'function') onChoice(ch);
          textEl.textContent = ch.reply;
          renderCloseButton();
        });
        choicesWrap.appendChild(btn);
      }
    } else {
      renderCloseButton();
    }

    card.append(head, textEl, choicesWrap);
    card.addEventListener('pointerdown', (e) => e.stopPropagation());
    backdrop.appendChild(card);
    backdrop.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (e.target === backdrop) this.close();
    });

    this._keyHandler = (e) => {
      if (e.code === 'Escape' && this._isOpen) {
        e.preventDefault();
        this.close();
      }
    };
    window.addEventListener('keydown', this._keyHandler);

    this._parent.appendChild(backdrop);
    this._root = backdrop;
    // Trigger smooth CSS open transition on next frame
    requestAnimationFrame(() => {
      if (this._root === backdrop && this._isOpen) {
        backdrop.classList.add('open');
      }
    });
    return true;
  }

  close() {
    if (!this._isOpen) return;
    this._isOpen = false;
    this._detachKey();

    const cb = this._onClose;
    this._onClose = null;

    const el = this._root;
    this._root = null;
    if (el) {
      el.classList.remove('open');
      this._clearExitTimer();
      this._exitTimer = setTimeout(() => {
        el.remove();
        this._exitTimer = null;
      }, EXIT_MS + 20);
    }

    if (typeof cb === 'function') cb();
  }

  _clearExitTimer() {
    if (this._exitTimer) {
      clearTimeout(this._exitTimer);
      this._exitTimer = null;
    }
  }

  _detachKey() {
    if (this._keyHandler) {
      window.removeEventListener('keydown', this._keyHandler);
      this._keyHandler = null;
    }
  }

  _removeDomOnly() {
    this._detachKey();
    if (this._root) {
      this._root.remove();
      this._root = null;
    }
  }

  destroy() {
    const cb = this._onClose;
    this._onClose = null;
    this._isOpen = false;
    this._clearExitTimer();
    this._removeDomOnly();
    if (typeof cb === 'function') cb();
  }
}
