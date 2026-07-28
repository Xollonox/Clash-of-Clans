import { el } from './dom';

interface Toast {
  node: HTMLElement;
  life: number;
}

/** Short, non-blocking notifications. Never steals input; always self-dismissing. */
export class ToastManager {
  private readonly stack: HTMLElement;
  private readonly toasts: Toast[] = [];
  private readonly live: HTMLElement;

  constructor(parent: HTMLElement) {
    this.stack = el('div', { className: 'toast-stack', attrs: { 'aria-hidden': 'true' } });
    // A polite live region so screen readers hear the same messages.
    this.live = el('div', { className: 'sr-only', attrs: { role: 'status', 'aria-live': 'polite' } });
    parent.appendChild(this.stack);
    parent.appendChild(this.live);
  }

  show(message: string, tone: 'info' | 'good' | 'bad' = 'info', seconds = 2.6): void {
    // Collapse duplicates so spamming an action does not stack ten identical toasts.
    const existing = this.toasts.find((t) => t.node.textContent === message);
    if (existing) {
      existing.life = seconds;
      return;
    }
    const node = el('div', { className: `toast ${tone}`, text: message });
    this.stack.appendChild(node);
    this.toasts.push({ node, life: seconds });
    this.live.textContent = message;
    while (this.toasts.length > 3) {
      const oldest = this.toasts.shift();
      oldest?.node.remove();
    }
  }

  update(dt: number): void {
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      const toast = this.toasts[i]!;
      toast.life -= dt;
      if (toast.life <= 0.4) toast.node.style.opacity = String(Math.max(0, toast.life / 0.4));
      if (toast.life <= 0) {
        toast.node.remove();
        this.toasts.splice(i, 1);
      }
    }
  }

  clear(): void {
    for (const toast of this.toasts) toast.node.remove();
    this.toasts.length = 0;
  }
}
