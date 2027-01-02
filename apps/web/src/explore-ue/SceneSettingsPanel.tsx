import { RotateCcw } from 'lucide-react';

import { GameOverlayPanel } from '@/components/GameOverlayPanel';
import { GAME_DOCK_PANEL_SIZE_CLASS } from '@/components/panels/panelSize';
import { SettingsGroup, SettingsSelect, SettingsSlider, SettingsToggle } from '@/components/settings';
import { GlassButton } from '@/components/ui/glass-card';
import { useAppI18n } from '@/i18n/useAppI18n';

import { resetSceneSettings, setSceneSettings, useSceneSettings, type SceneSettings } from './sceneSettings.ts';

const KEYS = ['move', 'look', 'interact', 'sprint', 'jump', 'crouch', 'gait', 'capture', 'pointer', 'menu'] as const;

export function SceneSettingsPanel({ touch, inRoom, onGo, onClose }: {
  /** Without keys there is nothing to look up. */
  touch: boolean;
  inRoom: boolean;
  onGo: (where: 'reset' | 'exit') => void;
  onClose: () => void;
}) {
  const { t } = useAppI18n();
  const { settings } = useSceneSettings();
  const toggle = (key: 'invertX' | 'invertY' | 'walk' | 'vsync') => (
    <SettingsToggle label={t(`exploreUe.settings.${key}`)} value={settings[key]} onChange={(value) => setSceneSettings({ [key]: value })} />
  );
  const factor = (value: number) => `${value.toFixed(1)}×`;

  return (
    <GameOverlayPanel onClose={onClose} title={t('home.dock.settings')} widthClass={GAME_DOCK_PANEL_SIZE_CLASS}>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {inRoom && <GlassButton className="min-h-11 flex-1" onClick={() => onGo('exit')}>{t('exploreUe.settings.exit')}</GlassButton>}
          <GlassButton className="min-h-11 flex-1" onClick={() => onGo('reset')}>{t('exploreUe.settings.reset')}</GlassButton>
        </div>
        <SettingsGroup title={t('exploreUe.settings.camera')}>
          <SettingsSlider format={factor} label={t('exploreUe.settings.yaw')} max={3} min={0.2} step={0.1} value={settings.yaw} onChange={(yaw) => setSceneSettings({ yaw })} />
          <SettingsSlider format={factor} label={t('exploreUe.settings.pitch')} max={3} min={0.2} step={0.1} value={settings.pitch} onChange={(pitch) => setSceneSettings({ pitch })} />
          <SettingsSlider format={(value) => `${value}°`} label={t('exploreUe.settings.fov')} max={105} min={65} value={settings.fov} onChange={(fov) => setSceneSettings({ fov })} />
          {toggle('invertY')}
          {toggle('invertX')}
          {toggle('walk')}
        </SettingsGroup>
        <SettingsGroup title={t('exploreUe.settings.display')}>
          <SettingsSelect
            columns={3}
            label={t('exploreUe.settings.quality')}
            options={([0, 1, 2] as const).map((value) => ({ value: String(value), label: t(`exploreUe.settings.qualities.${value}`) }))}
            value={String(settings.quality)}
            variant="buttons"
            onChange={(value) => setSceneSettings({ quality: Number(value) as SceneSettings['quality'] })}
          />
          <SettingsSelect
            columns={4}
            label={t('exploreUe.settings.fps')}
            options={([30, 60, 120, 0] as const).map((value) => ({ value: String(value), label: value ? String(value) : t('exploreUe.settings.auto') }))}
            value={String(settings.fps)}
            variant="buttons"
            onChange={(value) => setSceneSettings({ fps: Number(value) as SceneSettings['fps'] })}
          />
          {toggle('vsync')}
        </SettingsGroup>
        {!touch && (
          <SettingsGroup title={t('exploreUe.settings.keys')}>
            <table className="w-full text-left text-base text-white/80">
              <tbody>
                {KEYS.map((key) => {
                  const [keyboard, pad] = t(`exploreUe.settings.key.${key}`).split('|');
                  return (
                    <tr key={key} className="border-b border-white/5 last:border-0">
                      <th className="py-2 pr-2 font-normal text-white" scope="row">{t(`exploreUe.settings.action.${key}`)}</th>
                      <td className="py-2 pr-2">{keyboard}</td>
                      <td className="py-2">{pad}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </SettingsGroup>
        )}
        <GlassButton className="flex min-h-11 w-full items-center justify-center gap-2" variant="secondary" onClick={resetSceneSettings}>
          <RotateCcw aria-hidden className="size-4" />{t('exploreUe.settings.defaults')}
        </GlassButton>
      </div>
    </GameOverlayPanel>
  );
}
