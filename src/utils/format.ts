/** Display formatting. All player-facing numbers funnel through here. */

export function formatNumber(value: number): string {
  const v = Math.floor(value);
  if (Math.abs(v) < 1000) return String(v);
  if (Math.abs(v) < 100_000) return v.toLocaleString('en-US');
  if (Math.abs(v) < 1_000_000) return `${Math.floor(v / 1000)}K`;
  const m = v / 1_000_000;
  return `${m >= 10 ? m.toFixed(0) : m.toFixed(2).replace(/\.?0+$/, '')}M`;
}

export function formatExact(value: number): string {
  return Math.floor(value).toLocaleString('en-US');
}

/** Compact duration, e.g. `1d 4h`, `12m 30s`, `9s`. */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return 'Ready';
  const total = Math.ceil(ms / 1000);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

export function formatPercent(fraction: number, decimals = 0): string {
  return `${(fraction * 100).toFixed(decimals)}%`;
}

export function formatRate(perHour: number): string {
  return `${formatNumber(perHour)}/hr`;
}

export function formatSigned(value: number): string {
  return value >= 0 ? `+${formatNumber(value)}` : `-${formatNumber(-value)}`;
}
