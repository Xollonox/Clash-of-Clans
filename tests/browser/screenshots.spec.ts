import { test, type Page } from '@playwright/test';
import { dismissTutorial, findValidPlacement, tapCanvas } from './helpers';

const DIR = 'screenshots';

async function shot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${DIR}/${name}.png` });
}

/**
 * Captures the full set of review screenshots. Run with:
 *   npm run screenshots
 */
test.describe('screenshot review', () => {
  test('captures every required state', async ({ page }) => {
    test.setTimeout(300_000);

    // Main menu + loading transition.
    await page.goto('/?speed=200', { waitUntil: 'domcontentloaded' });
    await page.getByTestId('main-menu').waitFor({ timeout: 60_000 });
    await shot(page, '01-main-menu');

    await page.getByTestId('menu-new').click();
    const confirm = page.getByTestId('confirm-ok');
    if (await confirm.isVisible().catch(() => false)) await confirm.click();
    await page.getByTestId('hud').waitFor({ timeout: 30_000 });
    await shot(page, '02-citadel-1-village-tutorial');

    await dismissTutorial(page);
    await shot(page, '03-citadel-1-village');

    // Build placement, valid and invalid.
    await page.evaluate(() => window.clanforge.grant(500_000, 500_000));
    await page.getByTestId('hud-build').click();
    await shot(page, '04-build-menu');
    await page.getByTestId('build-menu-tab-defences').click();
    await page.getByTestId('build-card-cannonTurret').click();
    await findValidPlacement(page);
    await shot(page, '05-placement-valid');
    await tapCanvas(page, 0, 0);
    await shot(page, '06-placement-invalid');
    await page.getByTestId('placement-cancel').click();

    // Army / training panel.
    await page.getByTestId('hud-army').click();
    await shot(page, '07-training-panel');
    await page.getByTestId('army-panel-tab-research').click();
    await shot(page, '08-research-panel');
    await page.getByTestId('army-panel-close').click();

    // Quests.
    await page.getByTestId('hud-quests').click();
    await shot(page, '09-quests');
    await page.getByTestId('quest-panel-close').click();

    // Raid map and scouting.
    await page.evaluate(() => window.clanforge.addTroops('militiaSwordsman', 18));
    await page.getByTestId('hud-raid').click();
    await shot(page, '10-raid-map');
    await page.getByTestId('raid-scout-mossgateCamp').click();
    await shot(page, '11-enemy-preview');

    // Early battle, then a bigger one.
    await page.getByTestId('preview-attack').click();
    await page.getByTestId('battle-hud').waitFor({ timeout: 30_000 });
    await shot(page, '12-battle-start');
    await page.evaluate(() => window.clanforge.deployAll());
    await page.waitForTimeout(1500);
    await shot(page, '13-battle-early');
    await page.evaluate(() => window.clanforge.stepBattle(600));
    await shot(page, '14-battle-destruction');
    await page.evaluate(() => window.clanforge.endBattle());
    await page.getByTestId('results-panel').waitFor({ timeout: 20_000 });
    await shot(page, '15-results');
    await page.getByTestId('results-return').click();

    // Citadel 5 village.
    await page.evaluate(() => {
      window.clanforge.grant(5_000_000, 5_000_000);
      window.clanforge.setCitadel(5);
      window.clanforge.completeTimers();
    });
    await page.waitForTimeout(800);
    await shot(page, '16-citadel-5-village');

    // A large late-game battle.
    await page.evaluate(() => {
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
        window.clanforge.addTroops(troop, 6);
      }
      window.clanforge.startRaid('skybreakerFort');
    });
    await page.getByTestId('battle-hud').waitFor({ timeout: 30_000 });
    await shot(page, '17-large-battle-start');
    await page.evaluate(() => window.clanforge.deployAll());
    await page.waitForTimeout(2500);
    await shot(page, '18-large-battle');
    await page.evaluate(() => window.clanforge.stepBattle(900));
    await shot(page, '19-large-battle-late');
    await page.evaluate(() => window.clanforge.endBattle());
    await page.getByTestId('results-panel').waitFor({ timeout: 20_000 });
    await shot(page, '20-results-citadel5');
    await page.getByTestId('results-return').click();

    // Settings and low quality.
    await page.getByTestId('hud-settings').click();
    await shot(page, '21-settings');
    await page.getByTestId('settings-panel-tab-graphics').click();
    await page.selectOption('select[aria-label="Quality"]', 'low');
    await page.getByTestId('settings-done').click();
    await page.waitForTimeout(800);
    await shot(page, '22-low-quality');
    await page.getByTestId('hud-settings').click();
    await page.getByTestId('settings-panel-tab-graphics').click();
    await page.selectOption('select[aria-label="Quality"]', 'high');
    await page.getByTestId('settings-done').click();

    // Mobile landscape and portrait.
    await page.setViewportSize({ width: 900, height: 412 });
    await page.waitForTimeout(700);
    await shot(page, '23-mobile-landscape-home');
    await page.evaluate(() => {
      window.clanforge.addTroops('militiaSwordsman', 20);
      window.clanforge.startRaid('lanternVale');
    });
    await page.getByTestId('battle-hud').waitFor({ timeout: 30_000 });
    await page.evaluate(() => window.clanforge.deployAll());
    await page.waitForTimeout(1500);
    await shot(page, '24-mobile-landscape-battle');
    await page.evaluate(() => window.clanforge.endBattle());
    await page.getByTestId('results-panel').waitFor({ timeout: 20_000 });
    await page.getByTestId('results-return').click();

    await page.setViewportSize({ width: 412, height: 915 });
    await page.waitForTimeout(900);
    await shot(page, '25-portrait-orientation-notice');
    await page.getByTestId('hud-build').click();
    await shot(page, '26-portrait-build-sheet');
  });
});
