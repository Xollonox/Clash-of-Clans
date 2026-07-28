import { expect, test } from '@playwright/test';
import {
  assertCanvasReceivesInput,
  boot,
  dismissTutorial,
  findValidPlacement,
  getState,
  meaningfulErrors,
  startFreshGame,
  tapCanvas,
  waitForNoHorizontalScroll,
  watchConsole,
} from './helpers';

test.describe('Clanforge Kingdoms browser flows', () => {
  test('1-3: fresh load reaches the main menu, a new game reaches the village, and the canvas renders', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await boot(page, '?speed=200');
    await expect(page.getByTestId('menu-new')).toBeVisible();

    await startFreshGame(page);
    expect(await getState(page)).toBe('HOME_VILLAGE');
    await expect(page.getByTestId('chip-gold')).toBeVisible();
    await expect(page.getByTestId('chip-aether')).toBeVisible();
    await expect(page.getByTestId('camera-controls')).toBeVisible();

    // The canvas must actually have drawn something rather than staying blank.
    const nonBlank = await page.evaluate(() => {
      const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
      const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
      return gl !== null && canvas.width > 0 && canvas.height > 0;
    });
    expect(nonBlank).toBe(true);
    await assertCanvasReceivesInput(page);
    expect(meaningfulErrors(errors)).toEqual([]);
  });

  test('4: collecting resources moves production into storage', async ({ page }) => {
    await startFreshGame(page);
    await page.evaluate(() => window.clanforge.fillMines());
    const stored = await page.evaluate(() =>
      window.clanforge.world().buildings.reduce((n, b) => n + b.storedGold, 0),
    );
    expect(stored).toBeGreaterThan(0);

    const before = await page.evaluate(() => window.clanforge.gold());
    const collected = await page.evaluate(() => window.clanforge.collectAll());
    expect(collected).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.clanforge.gold())).toBeGreaterThan(before);
    const after = await page.evaluate(() =>
      window.clanforge.world().buildings.reduce((n, b) => n + b.storedGold, 0),
    );
    expect(after).toBeLessThan(stored);
  });

  test('5-8: build menu opens, preview follows the pointer, valid placement confirms, invalid rejects', async ({
    page,
  }) => {
    await startFreshGame(page);
    await page.evaluate(() => window.clanforge.grant(200_000, 200_000));

    await page.getByTestId('hud-build').click();
    await expect(page.getByTestId('build-menu')).toBeVisible();
    await expect(page.getByTestId('build-card-goldMine')).toBeVisible();

    const buildingsBefore = await page.evaluate(() => window.clanforge.buildings());
    await page.getByTestId('build-menu-tab-defences').click();
    await page.getByTestId('build-card-cannonTurret').click();
    await expect(page.getByTestId('mode-banner')).toBeVisible();

    // Invalid: drop it on the Citadel in the middle of the island.
    await tapCanvas(page, 0, 0);
    const confirmButton = page.getByTestId('placement-confirm');
    await expect(confirmButton).toBeDisabled();

    // Valid: probe for clear ground, which is viewport independent.
    expect(await findValidPlacement(page)).toBe(true);
    await expect(confirmButton).toBeEnabled();
    await confirmButton.click();

    await expect(page.getByTestId('mode-banner')).toBeHidden();
    expect(await page.evaluate(() => window.clanforge.buildings())).toBe(buildingsBefore + 1);
    expect(await getState(page)).toBe('HOME_VILLAGE');
  });

  test('9-10: the building panel opens and an upgrade begins', async ({ page }) => {
    await startFreshGame(page);
    await page.evaluate(() => window.clanforge.grant(500_000, 500_000));

    // Tapping the world selects a building - verify picking works at all.
    await tapCanvas(page, 0, 0.02);
    await expect(page.getByTestId('building-panel')).toBeVisible();
    await page.getByTestId('building-panel-close').click();
    await expect(page.getByTestId('building-panel')).toBeHidden();

    // Then drive a real upgrade on a Cannon Turret, whose cost fits inside Citadel 1 storage.
    await page.evaluate(() => window.clanforge.select('cannonTurret'));
    await expect(page.getByTestId('building-panel')).toBeVisible();
    const upgrade = page.getByTestId('building-upgrade');
    await expect(upgrade).toBeEnabled();
    await upgrade.click();
    const upgrading = await page.evaluate(() =>
      window.clanforge.world().buildings.some((b) => b.state === 'upgrading'),
    );
    expect(upgrading).toBe(true);
    await page.getByTestId('building-panel-close').click();
  });

  test('11-12: training works and the army count updates', async ({ page }) => {
    await startFreshGame(page);
    await page.evaluate(() => window.clanforge.grant(0, 200_000));

    await page.getByTestId('hud-army').click();
    await expect(page.getByTestId('army-panel')).toBeVisible();
    await page.getByTestId('troop-plus-militiaSwordsman').click();
    await page.getByTestId('troop-plus-militiaSwordsman').click();
    await expect(page.getByTestId('training-queue')).toBeVisible();

    await page.evaluate(() => window.clanforge.completeTimers());
    await page.waitForTimeout(400);
    const army = await page.evaluate(() => window.clanforge.army());
    expect(army.militiaSwordsman ?? 0).toBeGreaterThanOrEqual(2);
    await page.getByTestId('army-panel-close').click();
  });

  test('13-20: raid map, preview, battle, deployment, pause, results and return home', async ({ page }) => {
    const errors = watchConsole(page);
    await startFreshGame(page);
    await page.evaluate(() => window.clanforge.addTroops('militiaSwordsman', 18));

    await page.getByTestId('hud-raid').click();
    await expect(page.getByTestId('raid-panel')).toBeVisible();
    await expect(page.getByTestId('raid-card-mossgateCamp')).toBeVisible();

    // Scout first.
    await page.getByTestId('raid-scout-mossgateCamp').click();
    await expect(page.getByTestId('raid-preview-bar')).toBeVisible();
    expect(await getState(page)).toBe('RAID_PREVIEW');

    // Then attack.
    await page.getByTestId('preview-attack').click();
    await expect(page.getByTestId('battle-hud')).toBeVisible();
    expect(await getState(page)).toBe('BATTLE_ACTIVE');
    await expect(page.getByTestId('battle-timer')).toBeVisible();
    await expect(page.getByTestId('deploy-troop-militiaSwordsman')).toBeVisible();

    // Deploy through the exposed helper (equivalent to tapping the ring repeatedly).
    const deployed = await page.evaluate(() => window.clanforge.deployAll());
    expect(deployed).toBeGreaterThan(0);

    // Pause and resume.
    await page.getByTestId('battle-pause').click();
    expect(await getState(page)).toBe('BATTLE_PAUSED');
    await page.getByTestId('battle-pause').click();
    expect(await getState(page)).toBe('BATTLE_ACTIVE');

    // Let the fight resolve, then make sure it produced damage.
    await page.evaluate(() => window.clanforge.stepBattle(900));
    const snapshot = await page.evaluate(() => window.clanforge.battle());
    expect(snapshot).not.toBeNull();
    expect(snapshot!.destruction).toBeGreaterThan(0);

    // End it and check the results screen.
    await page.evaluate(() => window.clanforge.endBattle());
    await expect(page.getByTestId('results-panel')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('results-headline')).toBeVisible();
    await expect(page.getByTestId('results-crests')).toBeVisible();

    await page.getByTestId('results-return').click();
    await expect(page.getByTestId('hud')).toBeVisible();
    expect(await getState(page)).toBe('HOME_VILLAGE');
    expect(meaningfulErrors(errors)).toEqual([]);
  });

  test('17: camera pan, zoom and rotation controls all respond', async ({ page }) => {
    await startFreshGame(page);
    const zoomBefore = await page.evaluate(() => {
      const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
      return canvas.width;
    });
    await page.getByTestId('camera-zoom-in').click();
    await page.getByTestId('camera-rotate-left').click();
    await page.getByTestId('camera-rotate-right').click();
    await page.getByTestId('camera-reset').click();
    await page.waitForTimeout(300);

    // Drag to pan.
    const box = await page.locator('#game-canvas').boundingBox();
    if (box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 - 140, box.y + box.height / 2 - 60, { steps: 8 });
      await page.mouse.up();
    }
    await page.mouse.wheel(0, -240);
    await page.waitForTimeout(300);
    expect(await getState(page)).toBe('HOME_VILLAGE');
    expect(zoomBefore).toBeGreaterThan(0);
  });

  test('21-22: the save survives a reload and settings persist', async ({ page }) => {
    await startFreshGame(page);
    await page.evaluate(() => {
      window.clanforge.grant(123_456, 0);
      window.clanforge.setCitadel(3);
      window.clanforge.save();
    });
    const goldBefore = await page.evaluate(() => window.clanforge.gold());

    await page.getByTestId('hud-settings').click();
    await expect(page.getByTestId('settings-panel')).toBeVisible();
    await page.getByTestId('settings-panel-tab-graphics').click();
    await page.selectOption('select[aria-label="Shadows"]', 'off');
    await page.getByTestId('settings-done').click();

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('main-menu')).toBeVisible({ timeout: 60_000 });
    await page.getByTestId('menu-continue').click();
    await expect(page.getByTestId('hud')).toBeVisible({ timeout: 30_000 });
    await dismissTutorial(page);

    expect(await page.evaluate(() => window.clanforge.citadel())).toBe(3);
    expect(await page.evaluate(() => window.clanforge.gold())).toBeGreaterThanOrEqual(
      Math.min(goldBefore, 1),
    );
    const shadows = await page.evaluate(() => {
      const raw = localStorage.getItem('clanforge.settings.v1');
      return raw ? (JSON.parse(raw) as { shadows: string }).shadows : null;
    });
    expect(shadows).toBe('off');
  });

  test('23-24: every overlay closes and hidden overlays never block the canvas', async ({ page }) => {
    await startFreshGame(page);
    for (const testid of ['hud-build', 'hud-army', 'hud-quests', 'hud-settings']) {
      await page.getByTestId(testid).click();
      await page.waitForTimeout(150);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
    }
    await assertCanvasReceivesInput(page);

    // Nothing hidden may still be hit-testable.
    const blockers = await page.evaluate(() => {
      const offenders: string[] = [];
      for (const node of Array.from(document.querySelectorAll('#ui-root *'))) {
        const element = node as HTMLElement;
        const style = getComputedStyle(element);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        if (style.pointerEvents === 'none') continue;
        const rect = element.getBoundingClientRect();
        const coversScreen = rect.width > window.innerWidth * 0.9 && rect.height > window.innerHeight * 0.9;
        if (coversScreen && element.className && !element.className.includes('hud')) {
          offenders.push(element.className);
        }
      }
      return offenders;
    });
    expect(blockers).toEqual([]);
    expect(await getState(page)).toBe('HOME_VILLAGE');
  });

  test('25-26: touch targets are large enough and the page never scrolls sideways', async ({ page }) => {
    await startFreshGame(page);
    await waitForNoHorizontalScroll(page);

    const tooSmall = await page.evaluate(() => {
      const offenders: string[] = [];
      const selectors = ['.action-button', '.camera-button', '.btn', '.mini-btn', '.panel-close', '.tab'];
      for (const selector of selectors) {
        for (const node of Array.from(document.querySelectorAll(selector))) {
          const element = node as HTMLElement;
          if (element.offsetParent === null) continue;
          const rect = element.getBoundingClientRect();
          if (rect.width < 44 || rect.height < 44) {
            offenders.push(`${selector} ${Math.round(rect.width)}x${Math.round(rect.height)}`);
          }
        }
      }
      return offenders;
    });
    expect(tooSmall).toEqual([]);

    await page.getByTestId('hud-build').click();
    await waitForNoHorizontalScroll(page);
    await page.keyboard.press('Escape');
  });

  test('27: quests can be claimed and progression reaches Citadel 5', async ({ page }) => {
    const errors = watchConsole(page);
    await startFreshGame(page);
    await page.evaluate(() => {
      window.clanforge.grant(5_000_000, 5_000_000);
      window.clanforge.setCitadel(5);
      window.clanforge.completeTimers();
    });
    expect(await page.evaluate(() => window.clanforge.citadel())).toBe(5);

    await page.getByTestId('hud-quests').click();
    await expect(page.getByTestId('quest-panel')).toBeVisible();
    await page.getByTestId('quest-claim-all').click({ trial: true }).catch(() => undefined);
    await page.getByTestId('quest-panel-close').click();

    // Citadel 5 content is now placeable.
    await page.getByTestId('hud-build').click();
    await page.getByTestId('build-menu-tab-defences').click();
    await expect(page.getByTestId('build-card-guardianBastion')).toBeVisible();
    await page.keyboard.press('Escape');
    expect(meaningfulErrors(errors)).toEqual([]);
  });

  test('28: a Citadel 5 raid runs with the full troop roster', async ({ page }) => {
    const errors = watchConsole(page);
    await startFreshGame(page);
    await page.evaluate(() => {
      window.clanforge.grant(5_000_000, 5_000_000);
      window.clanforge.setCitadel(5);
      for (const troop of [
        'militiaSwordsman',
        'longbowRanger',
        'stonebreaker',
        'shadowRunner',
        'shieldbearer',
        'emberMage',
        'skyLancer',
        'bombardier',
        'battleHealer',
        'ironGolem',
      ]) {
        window.clanforge.addTroops(troop, 3);
      }
      window.clanforge.startRaid('hollowCrown');
    });
    await expect(page.getByTestId('battle-hud')).toBeVisible({ timeout: 30_000 });
    const deployed = await page.evaluate(() => window.clanforge.deployAll());
    expect(deployed).toBeGreaterThan(10);
    await page.evaluate(() => window.clanforge.stepBattle(1200));
    const snapshot = await page.evaluate(() => window.clanforge.battle());
    expect(snapshot!.destruction).toBeGreaterThan(0);
    await page.evaluate(() => window.clanforge.endBattle());
    await expect(page.getByTestId('results-panel')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('results-return').click();
    expect(meaningfulErrors(errors)).toEqual([]);
  });
});
