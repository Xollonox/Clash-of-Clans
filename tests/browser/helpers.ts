import { expect, type Page } from '@playwright/test';

export interface BattleSnapshot {
  destruction: number;
  crests: number;
  troops: number;
  reserve: Record<string, number>;
  finished: boolean;
  timeLeft: number;
}

export interface TestApi {
  state(): string;
  gold(): number;
  aether(): number;
  citadel(): number;
  buildings(): number;
  army(): Record<string, number>;
  grant(gold: number, aether: number): void;
  fillMines(): void;
  addTroops(troopId: string, count: number): void;
  completeTimers(): void;
  setCitadel(level: number): void;
  battle(): BattleSnapshot | null;
  deployAll(): number;
  endBattle(): void;
  setSpeed(multiplier: number): void;
  stepBattle(steps: number): void;
  save(): void;
  collectAll(): number;
  select(typeId: string): string | null;
  world(): { buildings: { id: string; typeId: string; state: string; storedGold: number }[] };
  openPanel(panel: string): void;
  startRaid(baseId: string): void;
}

declare global {
  interface Window {
    clanforge: TestApi;
  }
}

/** Collects console errors so tests can assert a clean run. */
export function watchConsole(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  return errors;
}

/** Errors we tolerate: sandboxed WebGL/audio warnings that do not affect gameplay. */
const IGNORED = [
  'WebGL',
  'SwiftShader',
  'GPU stall',
  'AudioContext',
  'Automatic playback',
  'THREE.WebGLRenderer: Context Lost',
  'favicon',
];

export function meaningfulErrors(errors: string[]): string[] {
  return errors.filter((error) => !IGNORED.some((ignore) => error.includes(ignore)));
}

export async function boot(page: Page, query = ''): Promise<void> {
  await page.goto(`/${query}`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('main-menu')).toBeVisible({ timeout: 60_000 });
}

export async function startFreshGame(page: Page, query = '?speed=200'): Promise<void> {
  await boot(page, query);
  await page.getByTestId('menu-new').click();
  // A confirmation only appears when a save already exists.
  const confirm = page.getByTestId('confirm-ok');
  if (await confirm.isVisible().catch(() => false)) await confirm.click();
  await expect(page.getByTestId('hud')).toBeVisible({ timeout: 30_000 });
  await page.waitForFunction(() => window.clanforge?.state() === 'HOME_VILLAGE', undefined, {
    timeout: 30_000,
  });
  await dismissTutorial(page);
}

export async function dismissTutorial(page: Page): Promise<void> {
  const skip = page.getByTestId('tutorial-skip');
  if (await skip.isVisible().catch(() => false)) await skip.click();
}

export async function getState(page: Page): Promise<string> {
  return page.evaluate(() => window.clanforge.state());
}

/**
 * Taps the canvas at an offset from its centre, expressed as a fraction of the canvas size so the
 * same call lands on comparable ground at every viewport.
 */
export async function tapCanvas(page: Page, fx = 0, fy = 0): Promise<void> {
  const canvas = page.locator('#game-canvas');
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas has no box');
  await page.mouse.click(box.x + box.width * (0.5 + fx), box.y + box.height * (0.5 + fy));
}

export async function waitForNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

/** Asserts no visible overlay is sitting on top of the canvas centre. */
export async function assertCanvasReceivesInput(page: Page): Promise<void> {
  const tag = await page.evaluate(() => {
    const element = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
    return element ? `${element.tagName}#${element.id}` : 'none';
  });
  expect(tag).toContain('CANVAS');
}

/**
 * Moves the placement ghost until it lands somewhere legal.
 *
 * Screen-space offsets map to very different world distances across viewports and zoom levels, so
 * the test probes a few candidate spots instead of hard-coding pixels.
 */
export async function findValidPlacement(page: Page): Promise<boolean> {
  const confirm = page.getByTestId('placement-confirm');
  const candidates: [number, number][] = [
    [-0.1, 0.08],
    [0.1, 0.08],
    [-0.08, -0.06],
    [0.08, -0.06],
    [-0.14, 0.14],
    [0.14, 0.14],
    [0, 0.16],
    [0, -0.14],
    [-0.2, 0],
    [0.2, 0],
    // Tall, narrow viewports have far more usable range vertically than horizontally.
    [0, 0.3],
    [0, -0.28],
    [-0.12, 0.3],
    [0.12, -0.28],
    [0, 0.38],
    [0, -0.36],
  ];
  for (const [fx, fy] of candidates) {
    await tapCanvas(page, fx, fy);
    await page.waitForTimeout(120);
    if (await confirm.isEnabled().catch(() => false)) return true;
  }
  return false;
}
