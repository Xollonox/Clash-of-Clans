import { SPEED_PRESETS } from '../../content/economy';
import { t } from '../../content/localisation';
import { Panel } from '../Panel';
import { actionButton, el, sectionTitle, select, slider, toggle } from '../dom';
import type { UIHost } from '../UIHost';

type Tab = 'audio' | 'graphics' | 'controls' | 'access' | 'data';

/** Settings, accessibility, controls reference and save-data tools. */
export class SettingsPanel {
  private readonly panel: Panel;
  private tab: Tab = 'audio';

  constructor(parent: HTMLElement, private readonly host: UIHost) {
    this.panel = new Panel(parent, {
      title: t('settings.title'),
      variant: 'modal',
      testid: 'settings-panel',
      scrim: true,
      onClose: () => this.host.closePanel(),
    });
  }

  get isVisible(): boolean {
    return this.panel.isVisible;
  }

  show(): void {
    this.panel.show();
    this.render();
  }

  hide(): void {
    this.panel.hide();
  }

  render(): void {
    this.panel.setTabs(
      [
        { id: 'audio', label: t('settings.audio') },
        { id: 'graphics', label: t('settings.graphics') },
        { id: 'controls', label: t('settings.controls') },
        { id: 'access', label: t('settings.accessibility') },
        { id: 'data', label: t('settings.data') },
      ],
      this.tab,
      (id) => {
        this.tab = id as Tab;
        this.render();
      },
    );

    const body = this.panel.body;
    body.replaceChildren();
    const s = this.host.settings;

    if (this.tab === 'audio') {
      body.appendChild(toggle('Mute all audio', s.muted, (v) => this.host.updateSettings({ muted: v })));
      body.appendChild(
        slider('Master volume', s.masterVolume, 0, 1, 0.05, (v) => this.host.updateSettings({ masterVolume: v })),
      );
      body.appendChild(
        slider('Music', s.musicVolume, 0, 1, 0.05, (v) => this.host.updateSettings({ musicVolume: v })),
      );
      body.appendChild(
        slider('Sound effects', s.sfxVolume, 0, 1, 0.05, (v) => this.host.updateSettings({ sfxVolume: v })),
      );
      body.appendChild(
        slider('Interface', s.uiVolume, 0, 1, 0.05, (v) => this.host.updateSettings({ uiVolume: v })),
      );
      body.appendChild(
        el('p', {
          className: 'lore',
          text: 'All music and sound effects are synthesised in the browser and were written for this game.',
        }),
      );
    }

    if (this.tab === 'graphics') {
      body.appendChild(
        select(
          'Quality',
          s.quality,
          [
            { value: 'auto', label: 'Auto' },
            { value: 'low', label: 'Low' },
            { value: 'medium', label: 'Medium' },
            { value: 'high', label: 'High' },
          ],
          (v) => this.host.updateSettings({ quality: v }),
        ),
      );
      body.appendChild(
        select(
          'Shadows',
          s.shadows,
          [
            { value: 'off', label: 'Off' },
            { value: 'low', label: 'Low' },
            { value: 'high', label: 'High' },
          ],
          (v) => this.host.updateSettings({ shadows: v }),
        ),
      );
      body.appendChild(
        select(
          'Particles',
          s.particles,
          [
            { value: 'low', label: 'Low' },
            { value: 'medium', label: 'Medium' },
            { value: 'high', label: 'High' },
          ],
          (v) => this.host.updateSettings({ particles: v }),
        ),
      );
      body.appendChild(toggle('Show FPS and metrics', s.showFps, (v) => this.host.updateSettings({ showFps: v })));
      body.appendChild(
        el('p', {
          className: 'lore',
          text: 'Auto picks a preset from your device. Low reduces shadows, particles and resolution for older tablets.',
        }),
      );
    }

    if (this.tab === 'controls') {
      body.appendChild(
        slider('Camera speed', s.cameraSpeed, 0.4, 2, 0.1, (v) => this.host.updateSettings({ cameraSpeed: v })),
      );
      body.appendChild(
        slider('Zoom sensitivity', s.zoomSensitivity, 0.4, 2, 0.1, (v) =>
          this.host.updateSettings({ zoomSensitivity: v }),
        ),
      );
      body.appendChild(toggle('Screen shake', s.screenShake, (v) => this.host.updateSettings({ screenShake: v })));
      body.appendChild(
        toggle('Confirm costly upgrades', s.confirmCostlyUpgrades, (v) =>
          this.host.updateSettings({ confirmCostlyUpgrades: v }),
        ),
      );

      body.appendChild(sectionTitle('Touch'));
      body.appendChild(
        el('ul', {
          className: 'help-text',
          html: `
            <li>One finger drag - pan the island</li>
            <li>Pinch - zoom in and out</li>
            <li>Two-finger twist - rotate the view</li>
            <li>Tap - select a building, or deploy a troop in battle</li>
            <li>Long press a building - open its details</li>
            <li>On-screen buttons always work as an alternative to gestures</li>`,
        }),
      );
      body.appendChild(sectionTitle('Keyboard and mouse'));
      body.appendChild(
        el('ul', {
          className: 'help-text',
          html: `
            <li>Drag with any mouse button - pan</li>
            <li>Mouse wheel - zoom</li>
            <li>Q / E - rotate 90 degrees, R - reset camera</li>
            <li>W A S D or arrow keys - pan</li>
            <li>Escape - close the current panel</li>
            <li>Enter - confirm a placement</li>`,
        }),
      );
    }

    if (this.tab === 'access') {
      body.appendChild(
        toggle('Reduced motion', s.reducedMotion, (v) => this.host.updateSettings({ reducedMotion: v })),
      );
      body.appendChild(
        toggle('Colour-blind friendly indicators', s.colourBlindAssist, (v) =>
          this.host.updateSettings({ colourBlindAssist: v }),
        ),
      );
      body.appendChild(
        toggle('Show damage numbers', s.showDamageNumbers, (v) =>
          this.host.updateSettings({ showDamageNumbers: v }),
        ),
      );
      body.appendChild(
        toggle('Show health bars', s.showHealthBars, (v) => this.host.updateSettings({ showHealthBars: v })),
      );
      body.appendChild(
        slider('Text size', s.fontScale, 0.85, 1.4, 0.05, (v) => this.host.updateSettings({ fontScale: v })),
      );
      body.appendChild(
        el('p', {
          className: 'lore',
          text: 'Placement validity is shown with a tick or a cross as well as colour, so it never depends on hue alone.',
        }),
      );
    }

    if (this.tab === 'data') {
      body.appendChild(sectionTitle('Save'));
      body.appendChild(
        el('p', {
          className: 'help-text',
          text: 'Your kingdom is stored in this browser (IndexedDB, falling back to localStorage). Nothing is uploaded.',
        }),
      );
      const textarea = el('textarea', {
        attrs: { rows: '6', 'aria-label': 'Save data', spellcheck: 'false' },
        style: {
          width: '100%',
          background: 'var(--c-slate-800)',
          color: 'var(--c-text)',
          border: '1px solid rgba(255,255,255,0.15)',
          borderRadius: '8px',
          padding: '8px',
          fontFamily: 'ui-monospace, monospace',
          fontSize: '11px',
        },
        dataset: { testid: 'save-textarea' },
      }) as HTMLTextAreaElement;
      body.appendChild(textarea);
      body.appendChild(
        el('div', {
          className: 'dialog-actions',
          children: [
            actionButton({
              label: t('settings.export'),
              variant: 'ghost',
              dataset: { testid: 'settings-export' },
              onClick: () => {
                textarea.value = this.host.exportSave();
                textarea.select();
              },
            }),
            actionButton({
              label: t('settings.import'),
              variant: 'ghost',
              dataset: { testid: 'settings-import' },
              onClick: () => {
                if (this.host.importSave(textarea.value)) this.host.closePanel();
              },
            }),
          ],
        }),
      );

      if (this.host.isDev) {
        body.appendChild(sectionTitle('Development'));
        body.appendChild(
          el('p', {
            className: 'lore',
            text: `Timer speed multiplier: ${this.host.sim.context.speedMultiplier}x. Presets: ${SPEED_PRESETS.join(', ')}`,
          }),
        );
      }
    }

    this.panel.setFooter([
      actionButton({
        label: t('settings.reset'),
        variant: 'danger',
        dataset: { testid: 'settings-reset' },
        onClick: () => this.host.resetKingdom(),
      }),
      actionButton({
        label: 'Main menu',
        variant: 'ghost',
        dataset: { testid: 'settings-main-menu' },
        onClick: () => this.host.openMainMenu(),
      }),
      actionButton({
        label: t('common.ok'),
        variant: 'primary',
        dataset: { testid: 'settings-done' },
        onClick: () => this.host.closePanel(),
      }),
    ]);
  }
}
