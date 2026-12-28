import { useEffect, useState } from 'react';

import { SettingsGroup, SettingsInput, SettingsSelect } from '@/components/settings';
import { useAppI18n } from '@/i18n/useAppI18n';

import type { Connections, Drawing } from './connection';
import { failureOf, type FailureReason } from './failure';
import { FIRST_MODEL, loadPictureModels, pictureConnection } from './image';
import { ModelChoice } from './ModelChoice';
import { PROVIDERS, type ListedModel } from './providers';

/** Where the player chooses who draws the portraits, from the connections that are already there. */
export function DrawingSettings({ connections, onChange }: { connections: Connections; onChange: (drawing: Drawing) => void }) {
  const { t } = useAppI18n();
  const { keys, custom, drawing } = connections;
  const able = [...(['openai', 'openrouter'] as const).filter((id) => keys[id]), ...custom ? ['custom' as const] : []];
  const current = pictureConnection(connections);
  const using = drawing?.using ?? current?.using;
  const model = drawing?.model ?? current?.model ?? '';
  const nameOf = (id: Drawing['using']) => id === 'custom' ? new URL(custom!.baseUrl).host : PROVIDERS[id].name;

  return (
    <SettingsGroup title={t('create.drawing.title')} icon="🎨" description={t('create.drawing.about')}>
      <p className="py-3 text-base text-white" role="status">
        {current ? t('create.drawing.inUse', { name: `${nameOf(current.using)} · ${current.model}` }) : t(able.length > 0 ? 'create.drawing.choose' : 'create.drawing.none')}
      </p>
      {connections.using === 'chatgpt' && <p className="pb-3 text-base text-white/50">{t('create.drawing.notChatGPT')}</p>}
      {able.length > 0 && (
        <SettingsSelect
          label={t('create.drawing.using')}
          value={using ?? ''}
          onChange={(value) => {
            const next = value as Drawing['using'];
            if (next !== using) onChange({ using: next, model: next === 'custom' ? '' : FIRST_MODEL[next] });
          }}
          options={able.map((value) => ({ value, label: nameOf(value) }))}
          variant="buttons"
        />
      )}
      {using === 'custom' && (
        <SettingsInput label={t('create.drawing.model')} description={t('create.drawing.customHint')} value={model} onChange={(next) => onChange({ using, model: next.trim() })} />
      )}
      {using && using !== 'custom' && <PictureModel key={using} using={using} model={model} onChange={(next) => onChange({ using, model: next.trim() })} />}
    </SettingsGroup>
  );
}

function PictureModel({ using, model, onChange }: { using: 'openai' | 'openrouter'; model: string; onChange: (model: string) => void }) {
  const { t } = useAppI18n();
  const [listed, setListed] = useState<ListedModel[] | FailureReason | null>(null);

  useEffect(() => {
    const stop = new AbortController();
    loadPictureModels(using, stop.signal).then(setListed, (error: unknown) => {
      if (!stop.signal.aborted) setListed(failureOf(error));
    });
    return () => stop.abort();
  }, [using]);

  return listed ? <ModelChoice label={t('create.drawing.model')} listed={listed} model={model} onChange={onChange} />
    : <p className="py-3 text-base text-white/50" role="status">{t('create.connection.modelLoading')}</p>;
}
