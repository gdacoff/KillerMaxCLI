import { dockWriter } from './terminalLayout.js';
import { paint, ACCENT, BOLD, DIM, RESET } from './ui.js';
import SessionManager from '../session/manager.js';

export class DurerModal {
  constructor({ workspacePath = process.cwd(), sessionManager = null } = {}) {
    this.sessionManager = sessionManager || new SessionManager({ workspacePath });
    this.isOpen = false;
    this.sessions = [];
    this.selectedIndex = 0;
    this.lastTopRow = 0;
    this.selectedSession = null;
    this.statusMessage = '';
    this.statusTimer = null;
    this.pollTimer = null;
    this.onTick = null;
  }

  loadSessions() {
    const previous = this.sessions[this.selectedIndex]?.id;
    this.sessions = this.sessionManager.listSessions().filter(item => item.isCurrentWorkspace !== false);
    const next = this.sessions.findIndex(item => item.id === previous);
    if (next !== -1) this.selectedIndex = next;
    if (this.selectedIndex >= this.sessions.length) {
      this.selectedIndex = Math.max(0, this.sessions.length - 1);
    }
  }

  async open() {
    this.isOpen = true;
    this.sessions = [];
    this.selectedIndex = 0;
    this.statusMessage = '';
    this.loadSessions();
    clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => {
      if (this.isOpen) {
        this.loadSessions();
        if (typeof this.onTick === 'function') {
          this.onTick();
        }
      }
    }, 1500);
    this.pollTimer.unref();
  }

  close() {
    this.isOpen = false;
    this.pendingDelete = null;
    clearTimeout(this.statusTimer);
    this.statusMessage = '';
    clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  flashStatus(msg) {
    this.statusMessage = msg;
    clearTimeout(this.statusTimer);
    this.statusTimer = setTimeout(() => {
      this.statusMessage = '';
      this.pendingDelete = null;
      if (this.isOpen) this.onTick?.();
    }, 3500);
    this.statusTimer.unref();
  }

  up() {
    this.pendingDelete = null;
    this.statusMessage = "";
    if (!this.sessions.length) return;
    this.selectedIndex = (this.selectedIndex - 1 + this.sessions.length) % this.sessions.length;
  }

  down() {
    this.pendingDelete = null;
    this.statusMessage = "";
    if (!this.sessions.length) return;
    this.selectedIndex = (this.selectedIndex + 1) % this.sessions.length;
  }

  getSelectedSession() {
    this.loadSessions();
    if (!this.sessions.length) return null;
    const item = this.sessions[this.selectedIndex];
    if (!item) return null;
    return this.sessionManager.getSession(item.id);
  }

  requestDelete() {
    const item = this.sessions[this.selectedIndex];
    if (!item) return;
    if (this.pendingDelete !== item.id) {
      this.pendingDelete = item.id;
      this.flashStatus('Ещё раз нажми D, чтобы удалить «' + item.title + '»');
      return;
    }
    this.pendingDelete = null;
    try {
      this.deleteCurrent();
      return item.id;
    } catch (error) { this.flashStatus(error.message); }
  }

  deleteCurrent() {
    if (!this.sessions.length) return;
    const item = this.sessions[this.selectedIndex];
    if (!item) return;

    this.sessionManager.deleteSession(item.id);
    this.flashStatus(`Удален диалог: "${item.title}"`);
    this.loadSessions();
  }

  render({ rows, cols, sep = '', footerRight = '' }) {
    if (!this.isOpen) return;
    const write = dockWriter(rows,cols);
    this.loadSessions();

    const visibleSlots = Math.max(1,Math.min(8,rows-7));
    const totalHeight = visibleSlots + 7;
    const topRow = Math.max(1, rows - totalHeight + 1);

    if (this.lastTopRow && this.lastTopRow < topRow) {
      for (let r = this.lastTopRow; r < topRow; r += 1) {
        write(`\x1b[${r};1H\x1b[2K`);
      }
    }
    this.lastTopRow = topRow;

    write('\x1b7'); // Save cursor

    // 1. Top separator
    write(`\x1b[${topRow};1H\x1b[2K${sep}`);

    // 2. Title bar (Albrecht Dürer Renaissance header)
    const titleBar = `  \x1b[1;36m✦ ALBRECHT DÜRER ARCHIVES (Архив диалогов) ✦\x1b[0m   \x1b[90m(kil dr / kil durer)\x1b[0m`;
    write(`\x1b[${topRow + 1};1H\x1b[2K${titleBar}`);

    // 3. Status or Subheader
    const subheaderRow = topRow + 2;
    if (this.statusMessage) {
      write(`\x1b[${subheaderRow};1H\x1b[2K  \x1b[33m${this.statusMessage}\x1b[0m`);
    } else {
      write(`\x1b[${subheaderRow};1H\x1b[2K  \x1b[90mСемантическое авто-наименование по контексту задач. Всего диалогов: ${this.sessions.length}\x1b[0m`);
    }

    write(`\x1b[${topRow + 3};1H\x1b[2K  \x1b[38;2;75;85;99m${'─'.repeat(Math.max(0, cols - 4))}\x1b[0m`);

    // 4. Session list slots
    let startIndex = 0;
    if (this.selectedIndex >= visibleSlots) {
      startIndex = this.selectedIndex - visibleSlots + 1;
    }
    const visibleItems = this.sessions.slice(startIndex, startIndex + visibleSlots);

    for (let i = 0; i < visibleSlots; i++) {
      const lineRow = topRow + 4 + i;
      if (i < visibleItems.length) {
        const item = visibleItems[i];
        const actualIndex = startIndex + i;
        const isSelected = actualIndex === this.selectedIndex;
        const marker = isSelected ? `\x1b[36m❯\x1b[0m` : ' ';
        const titleText = isSelected ? `\x1b[1m${item.title}\x1b[0m` : item.title;

        const activeTag = item.isActive ? ` \x1b[32m● В сети\x1b[0m` : '';
        const wsTag = item.workspaceName ? ` · \x1b[36m${item.workspaceName}\x1b[0m` : '';
        const dateStr = item.updatedAt ? new Date(item.updatedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : '';
        const metaTag = `\x1b[90m[${dateStr} · ${item.messageCount} сообщ.${wsTag}]\x1b[0m`;

        write(`\x1b[${lineRow};1H\x1b[2K   ${marker} ${titleText}${activeTag}  ${metaTag}`);
      } else if (i === 0 && !this.sessions.length) {
        write(`\x1b[${lineRow};1H\x1b[2K   \x1b[90m(Архив диалогов пуст. Введите запрос для создания первого диалога)\x1b[0m`);
      } else {
        write(`\x1b[${lineRow};1H\x1b[2K`);
      }
    }

    // 5. Shortcuts bar
    const shortcutsRow = rows - 2;
    const shortcuts = paint(
      DIM,
      cols < 70 ? 'Up/Down | Enter open | D x2 delete | N new | Esc' : 'Up/Down select / Enter open / D twice delete / N new / Esc close'
    );
    write(`\x1b[${shortcutsRow};1H\x1b[2K  ${shortcuts}`);

    // 6. Dock footer
    const footerRow = rows;
    const escText = paint(DIM, 'esc to cancel');
    write(`\x1b[${footerRow};1H\x1b[2K  ${escText}`);

    // Hide cursor during navigation
    write(`\x1b[?25l`);
  }
}

export default DurerModal;
