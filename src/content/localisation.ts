/**
 * Localisation-ready string table. Every player-facing string in the UI resolves through `t()`
 * so a second language can be added by supplying another dictionary - no UI code changes.
 */

export type LocaleId = 'en';

type Dict = Readonly<Record<string, string>>;

const EN: Dict = {
  'app.title': 'Clanforge Kingdoms',
  'app.tagline': 'Restore the floating kingdom.',

  'menu.continue': 'Continue Kingdom',
  'menu.new': 'Begin New Kingdom',
  'menu.settings': 'Settings',
  'menu.credits': 'Credits',
  'menu.newConfirm': 'Starting a new kingdom will overwrite your saved kingdom. Continue?',

  'loading.title': 'Raising the island',
  'loading.tipPrefix': 'Tip',

  'hud.gold': 'Gold',
  'hud.aether': 'Aether',
  'hud.builders': 'Builders',
  'hud.citadel': 'Citadel',
  'hud.kingdom': 'Kingdom',
  'hud.build': 'Build',
  'hud.army': 'Army',
  'hud.raid': 'Raid',
  'hud.quests': 'Quests',
  'hud.menu': 'Menu',

  'build.title': 'Build',
  'build.cat.army': 'Army',
  'build.cat.resources': 'Resources',
  'build.cat.defences': 'Defences',
  'build.cat.traps': 'Traps',
  'build.cat.decorations': 'Decor',
  'build.cat.core': 'Core',
  'build.cat.walls': 'Walls',
  'build.confirm': 'Place',
  'build.cancel': 'Cancel',
  'build.invalid': 'Blocked',
  'build.valid': 'Clear',
  'build.limitReached': 'Build limit reached at this Citadel level',
  'build.needCitadel': 'Requires Citadel {level}',
  'build.notEnough': 'Not enough {resource}',
  'build.noBuilder': 'All builders are busy',

  'panel.close': 'Close',
  'panel.move': 'Move',
  'panel.upgrade': 'Upgrade',
  'panel.collect': 'Collect',
  'panel.train': 'Train',
  'panel.research': 'Research',
  'panel.info': 'Info',
  'panel.sell': 'Remove',
  'panel.maxLevel': 'Max level for this Citadel',
  'panel.underConstruction': 'Under construction',
  'panel.upgrading': 'Upgrading',
  'panel.finishNow': 'Finish now',

  'army.capacity': 'Housing',
  'army.trainLast': 'Train Last Army',
  'army.clear': 'Clear Army',
  'army.clearConfirm': 'Disband every trained troop? Aether is not refunded.',
  'army.full': 'Army camps are full - training paused',
  'army.queue': 'Queue',
  'army.cancelRefund': 'Cancelling refunds {percent} of the aether cost.',

  'raid.title': 'Raid Map',
  'raid.attack': 'Attack',
  'raid.preview': 'Scout',
  'raid.locked': 'Requires Citadel {level}',
  'raid.emptyArmy': 'Train troops before you raid.',
  'raid.best': 'Best',
  'raid.loot': 'Available loot',
  'raid.suggested': 'Suggested army',

  'battle.deploy': 'Tap the highlighted ground to deploy',
  'battle.retreat': 'Retreat',
  'battle.retreatConfirm': 'End the raid now and keep what you have looted?',
  'battle.pause': 'Pause',
  'battle.resume': 'Resume',
  'battle.destruction': 'Destruction',
  'battle.time': 'Time',
  'battle.crests': 'Crests',
  'battle.outOfTroops': 'No troops left to deploy',

  'results.victory': 'Victory',
  'results.defeat': 'Raid Ended',
  'results.return': 'Return Home',
  'results.loot': 'Loot',
  'results.deployed': 'Troops deployed',
  'results.unused': 'Troops returned',
  'results.firstWin': 'First victory bonus',

  'offline.title': 'While you were away',
  'offline.none': 'Nothing changed while you were gone.',

  'settings.title': 'Settings',
  'settings.audio': 'Audio',
  'settings.graphics': 'Graphics',
  'settings.controls': 'Controls',
  'settings.accessibility': 'Accessibility',
  'settings.data': 'Save Data',
  'settings.reset': 'Reset Kingdom',
  'settings.export': 'Export Save',
  'settings.import': 'Import Save',
  'settings.resetConfirm': 'Erase this kingdom and start over? This cannot be undone.',

  'tutorial.skip': 'Skip tutorial',
  'tutorial.next': 'Got it',

  'common.yes': 'Yes',
  'common.no': 'No',
  'common.confirm': 'Confirm',
  'common.cancel': 'Cancel',
  'common.ok': 'OK',
  'common.back': 'Back',
  'common.level': 'Level',
  'common.free': 'Free',
  'common.ready': 'Ready',
};

const DICTIONARIES: Readonly<Record<LocaleId, Dict>> = { en: EN };

let activeLocale: LocaleId = 'en';

export function setLocale(locale: LocaleId): void {
  activeLocale = locale;
}

export function getLocale(): LocaleId {
  return activeLocale;
}

/** Looks up a key and interpolates `{token}` placeholders. Falls back to the key itself. */
export function t(key: string, params?: Readonly<Record<string, string | number>>): string {
  const dict = DICTIONARIES[activeLocale] ?? EN;
  let value = dict[key] ?? EN[key] ?? key;
  if (params) {
    for (const [name, replacement] of Object.entries(params)) {
      value = value.split(`{${name}}`).join(String(replacement));
    }
  }
  return value;
}

export const LOADING_TIPS: readonly string[] = [
  'Ramparts do not stop flyers. Storm Ballistas do.',
  'Stonebreakers deal enormous damage to ramparts - send them first.',
  'Shadow Runners hunt mines and vaults, so pair them with a tank.',
  'A Shieldbearer taunt pulls nearby defences off your fragile troops.',
  'Blast Mortars cannot hit anything standing right next to them.',
  'Collect from your mines before the carts fill up - full mines stop producing.',
  'Undeployed troops come home. Deployed troops do not.',
  'Two crests need the Citadel Core down *and* half the village flattened.',
  'Iron Golems need a wide gap. Break a rampart properly before you send one in.',
  'Research applies instantly to troops already sitting in your camps.',
];
