/**
 * Original inline SVG icon set.
 *
 * Everything is a stroked or filled path drawn here in code - no imported artwork - so the UI has
 * no image dependencies and scales crisply at any device pixel ratio.
 */
const PATHS: Readonly<Record<string, string>> = {
  // Resources and meta
  gold: '<circle cx="12" cy="12" r="8" fill="currentColor" opacity=".25"/><circle cx="12" cy="12" r="6.2" fill="currentColor"/><path d="M12 8.4v7.2M9.8 10.2h4.4M9.8 13.8h4.4" stroke="#4a3505" stroke-width="1.4" fill="none"/>',
  aether: '<path d="M12 3l3.4 6.1L12 21 8.6 9.1z" fill="currentColor"/><path d="M12 3l3.4 6.1H8.6z" fill="currentColor" opacity=".5"/>',
  crest: '<path d="M12 2l8 3.6v6.1c0 5.1-3.4 8.6-8 10.3-4.6-1.7-8-5.2-8-10.3V5.6z" fill="currentColor"/><path d="M12 7.2l1.9 3.9 4.1.5-3 2.8.8 4.1-3.8-2.1-3.8 2.1.8-4.1-3-2.8 4.1-.5z" fill="#2a1c04"/>',
  builder: '<path d="M4 20l7.5-7.5" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M13 4h7v7h-7z" fill="currentColor"/><path d="M11 12.5l2.5-2.5" stroke="currentColor" stroke-width="3" fill="none"/>',
  xp: '<path d="M12 2l2.9 6.2 6.8.8-5 4.6 1.3 6.7L12 17l-6 3.3 1.3-6.7-5-4.6 6.8-.8z" fill="currentColor"/>',

  // Buildings
  citadel: '<path d="M5 21V9l7-5 7 5v12z" fill="currentColor" opacity=".45"/><path d="M9 21v-6h6v6" fill="currentColor"/><path d="M12 2.5l2.2 3.6h-4.4z" fill="currentColor"/>',
  vault: '<rect x="4" y="7" width="16" height="12" rx="2" fill="currentColor" opacity=".45"/><circle cx="12" cy="13" r="3.2" fill="currentColor"/><path d="M4 10h16" stroke="currentColor" stroke-width="1.6"/>',
  reservoir: '<rect x="5" y="8" width="5" height="12" rx="2" fill="currentColor"/><rect x="13" y="5" width="5" height="15" rx="2" fill="currentColor" opacity=".55"/>',
  barracks: '<path d="M3 11l9-6 9 6v9H3z" fill="currentColor" opacity=".45"/><path d="M8 20v-5h8v5" fill="currentColor"/><path d="M12 2v3" stroke="currentColor" stroke-width="1.6"/>',
  camp: '<path d="M12 4l7 15H5z" fill="currentColor" opacity=".5"/><path d="M12 9l3.5 10h-7z" fill="currentColor"/>',
  research: '<circle cx="12" cy="10" r="5.5" fill="currentColor" opacity=".45"/><path d="M7 19h10l-2-4H9z" fill="currentColor"/><circle cx="12" cy="10" r="2" fill="currentColor"/>',
  spell: '<path d="M12 3l1.8 4.4 4.4 1.8-4.4 1.8L12 15.4l-1.8-5.4L5.8 9.2l4.4-1.8z" fill="currentColor"/><circle cx="18" cy="17" r="2" fill="currentColor" opacity=".6"/>',
  clanhall: '<path d="M3 20V10l9-6 9 6v10z" fill="currentColor" opacity=".4"/><path d="M9 20v-7h6v7" fill="currentColor"/><path d="M6 8V4h3v2" fill="currentColor"/>',

  // Defences
  cannon: '<circle cx="8" cy="16" r="4" fill="currentColor" opacity=".5"/><path d="M9 14l9-6 2 3-9 6z" fill="currentColor"/>',
  spire: '<path d="M9 21V8h6v13z" fill="currentColor" opacity=".5"/><path d="M12 2l4 6H8z" fill="currentColor"/><path d="M10 12h4v3h-4z" fill="currentColor"/>',
  mortar: '<path d="M5 20h14l-2.5-6h-9z" fill="currentColor" opacity=".5"/><path d="M11 13V6l5 2.5" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round"/>',
  ballista: '<path d="M4 6c6 3 10 3 16 0" stroke="currentColor" stroke-width="2" fill="none"/><path d="M12 4v16" stroke="currentColor" stroke-width="2.2"/><path d="M8 20h8" stroke="currentColor" stroke-width="2.2"/>',
  arcane: '<circle cx="12" cy="12" r="4" fill="currentColor"/><circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="1.6" fill="none" opacity=".6"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3" stroke="currentColor" stroke-width="1.6"/>',
  bastion: '<path d="M4 20V9h16v11z" fill="currentColor" opacity=".5"/><path d="M4 9V6h3v3M10.5 9V6h3v3M17 9V6h3v3" fill="currentColor"/><circle cx="12" cy="15" r="2.4" fill="currentColor"/>',
  wall: '<path d="M3 20V11h18v9z" fill="currentColor" opacity=".5"/><path d="M3 11V8h4v3M10 11V8h4v3M17 11V8h4v3" fill="currentColor"/><path d="M12 11v9M3 15.5h18" stroke="#0d1219" stroke-width="1.2"/>',

  // Traps
  snare: '<circle cx="12" cy="12" r="7" stroke="currentColor" stroke-width="1.8" fill="none"/><circle cx="12" cy="12" r="3.6" stroke="currentColor" stroke-width="1.8" fill="none"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
  bomb: '<circle cx="11" cy="14" r="6" fill="currentColor"/><path d="M15 8l3-3M18 5l2 1M18 5l-1-2" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/>',
  mine: '<path d="M12 5l6 4v6l-6 4-6-4V9z" fill="currentColor" opacity=".55"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/>',
  airbomb: '<circle cx="12" cy="13" r="5" fill="currentColor"/><path d="M12 3v4M6 6l2.5 2.5M18 6l-2.5 2.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none"/>',
  seeker: '<path d="M12 3l3 6-3 12-3-12z" fill="currentColor"/><path d="M5 10l3 2M19 10l-3 2" stroke="currentColor" stroke-width="1.8" fill="none"/>',

  // Decor
  tree: '<path d="M12 3l5 7H7z" fill="currentColor"/><path d="M12 8l6 8H6z" fill="currentColor" opacity=".7"/><path d="M11 16h2v5h-2z" fill="currentColor"/>',
  shrub: '<circle cx="9" cy="14" r="4" fill="currentColor" opacity=".7"/><circle cx="15" cy="14" r="4.5" fill="currentColor"/>',
  banner: '<path d="M7 3h2v18H7z" fill="currentColor"/><path d="M9 4h10l-3 4 3 4H9z" fill="currentColor" opacity=".7"/>',
  lantern: '<path d="M9 8h6v8H9z" fill="currentColor"/><path d="M11 3h2v5h-2zM7 19h10v2H7z" fill="currentColor" opacity=".6"/>',
  pillar: '<path d="M9 5h6v13H9z" fill="currentColor" opacity=".6"/><path d="M7 18h10v3H7zM8 3h8v2H8z" fill="currentColor"/>',
  flower: '<circle cx="12" cy="9" r="3" fill="currentColor"/><path d="M11 12h2v9h-2z" fill="currentColor" opacity=".6"/><path d="M6 9a3 3 0 006 0M12 9a3 3 0 006 0" fill="currentColor" opacity=".5"/>',
  dummy: '<circle cx="12" cy="6" r="3" fill="currentColor"/><path d="M11 9h2v12h-2zM6 12h12v2H6z" fill="currentColor" opacity=".7"/>',

  // Troops
  sword: '<path d="M14 3l7 7-9 9-3-3 9-9z" fill="currentColor" opacity=".6"/><path d="M4 21l4-4M6 14l4 4" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/>',
  bow: '<path d="M6 3c8 3 8 15 0 18" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M6 3v18" stroke="currentColor" stroke-width="1.4" fill="none"/><path d="M8 12h12" stroke="currentColor" stroke-width="2" fill="none"/>',
  hammer: '<path d="M13 3h8v6h-8z" fill="currentColor"/><path d="M4 21l9-9" stroke="currentColor" stroke-width="2.6" fill="none" stroke-linecap="round"/>',
  dagger: '<path d="M12 2l2.2 6-2.2 9-2.2-9z" fill="currentColor"/><path d="M8 17h8v2H8z" fill="currentColor" opacity=".7"/>',
  shield: '<path d="M12 2l8 3.6v6.1c0 5.1-3.4 8.6-8 10.3-4.6-1.7-8-5.2-8-10.3V5.6z" fill="currentColor"/>',
  ember: '<path d="M12 2c4.5 5.5 6.5 7.5 6.5 11.5A6.5 6.5 0 015.5 13.5C5.5 9.5 7.5 7.5 12 2z" fill="currentColor"/>',
  lance: '<path d="M3 21L21 3" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M14 3h7v7z" fill="currentColor"/>',
  heal: '<path d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z" fill="currentColor"/>',
  golem: '<path d="M6 9h12v11H6z" fill="currentColor" opacity=".6"/><path d="M9 3h6v5H9z" fill="currentColor"/><circle cx="12" cy="14" r="2.4" fill="currentColor"/>',
  rally: '<path d="M12 3l2.5 5.5L20 10l-4 4 1 6-5-2.8L7 20l1-6-4-4 5.5-1.5z" fill="currentColor"/>',
  mend: '<path d="M4 14c4-6 12-6 16 0" stroke="currentColor" stroke-width="2" fill="none"/><path d="M8 16v4M12 17v4M16 16v4" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',

  // UI verbs
  build: '<path d="M3 20l8-8" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M13 3l8 8-3 3-8-8z" fill="currentColor"/><path d="M15 19h6v2h-6z" fill="currentColor" opacity=".6"/>',
  army: '<circle cx="8" cy="7" r="3" fill="currentColor"/><circle cx="16" cy="7" r="3" fill="currentColor" opacity=".6"/><path d="M2 20c0-3.4 2.7-6 6-6s6 2.6 6 6zM12.5 20c.4-2.6 2.6-4.6 5.5-4.6 2.2 0 4 1.2 4 4.6z" fill="currentColor" opacity=".8"/>',
  raid: '<path d="M12 2l3 5 5 1-3.5 3.6.8 5.4-5.3-2.8L6.7 17l.8-5.4L4 8l5-1z" fill="currentColor" opacity=".55"/><path d="M4 20l7-7 3 3-7 7z" fill="currentColor"/>',
  quest: '<path d="M6 3h9l4 4v14H6z" fill="currentColor" opacity=".45"/><path d="M9 11h7M9 15h5" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round"/>',
  settings: '<circle cx="12" cy="12" r="3.4" fill="currentColor"/><path d="M12 2v3.4M12 18.6V22M2 12h3.4M18.6 12H22M5 5l2.4 2.4M16.6 16.6L19 19M19 5l-2.4 2.4M7.4 16.6L5 19" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
  close: '<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round"/>',
  check: '<path d="M4 13l5 5L20 6" stroke="currentColor" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  move: '<path d="M12 2l3 3h-6zM12 22l-3-3h6zM2 12l3-3v6zM22 12l-3 3V9z" fill="currentColor"/><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="1.8" fill="none"/>',
  upgrade: '<path d="M12 3l7 8h-4v10h-6V11H5z" fill="currentColor"/>',
  collect: '<path d="M12 3v11M7 10l5 5 5-5" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 19h16v2H4z" fill="currentColor"/>',
  clock: '<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2" fill="none"/><path d="M12 7v5.5l4 2" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
  rotateLeft: '<path d="M9 5H4V0" fill="none"/><path d="M4.5 9A8 8 0 1112 20" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M2 5l3 5 5-2z" fill="currentColor"/>',
  rotateRight: '<path d="M19.5 9A8 8 0 1012 20" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M22 5l-3 5-5-2z" fill="currentColor"/>',
  recenter: '<circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/><circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="1.4" fill="none" opacity=".5"/>',
  zoomIn: '<circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2" fill="none"/><path d="M11 8v6M8 11h6M16.5 16.5L21 21" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
  zoomOut: '<circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2" fill="none"/><path d="M8 11h6M16.5 16.5L21 21" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
  pause: '<path d="M7 4h4v16H7zM13 4h4v16h-4z" fill="currentColor"/>',
  play: '<path d="M7 4l13 8-13 8z" fill="currentColor"/>',
  flag: '<path d="M6 3v18" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M8 4h11l-2.5 4L19 12H8z" fill="currentColor"/>',
  speed: '<path d="M4 12h6l3-7 3 14 3-7h2" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  rotateDevice: '<rect x="3" y="6" width="18" height="12" rx="2" stroke="currentColor" stroke-width="2" fill="none"/><path d="M8 3l2 2-2 2M16 21l-2-2 2-2" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
  warning: '<path d="M12 3l9 17H3z" fill="currentColor" opacity=".5"/><path d="M12 9v5M12 16.5v1.5" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/>',
  info: '<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2" fill="none"/><path d="M12 10v7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="7" r="1.3" fill="currentColor"/>',
  trash: '<path d="M5 7h14M9 7V4h6v3M6 7l1 14h10l1-14" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
  scout: '<circle cx="11" cy="11" r="6.5" stroke="currentColor" stroke-width="2.2" fill="none"/><path d="M16 16l5 5" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round"/>',
};

export type IconName = keyof typeof PATHS | string;

/** Returns an `<svg>` markup string for the named icon. Unknown names fall back to `info`. */
export function iconSvg(name: IconName, extraClass = ''): string {
  const body = PATHS[name] ?? PATHS.info!;
  return `<svg class="icon ${extraClass}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;
}

export function hasIcon(name: string): boolean {
  return name in PATHS;
}

/** Convenience for building an SVG element instead of a markup string. */
export function iconElement(name: IconName, extraClass = ''): SVGElement {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = iconSvg(name, extraClass);
  return wrapper.firstElementChild as SVGElement;
}
