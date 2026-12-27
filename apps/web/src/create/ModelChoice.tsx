import { useState } from 'react';

import { SettingsInput, SettingsSelect } from '@/components/settings';
import { useAppI18n } from '@/i18n/useAppI18n';

import type { FailureReason } from './failure';
import type { ListedModel } from './providers';

const OTHER = ' other';

/** Lets the player choose from a list, or type the name when there is none or the model is missing in it. */
export function ModelChoice({ label, listed, model, blind = false, onChange }: {
  label: string;
  listed: ListedModel[] | FailureReason;
  model: string;
  blind?: boolean;
  onChange: (model: string, vision?: boolean) => void;
}) {
  const { t } = useAppI18n();
  const [typing, setTyping] = useState(false);
  const noList = typeof listed === 'string' || listed.length === 0;
  if (noList || typing) {
    return (
      <SettingsInput
        label={t('create.connection.modelName')}
        description={noList ? t('create.connection.modelNoList', { reason: typeof listed === 'string' ? t(`create.failure.${listed}`) : '' }) : undefined}
        value={model}
        onChange={(next) => onChange(next)}
      />
    );
  }
  return (
    <SettingsSelect
      label={label}
      description={blind ? t('create.connection.blind') : undefined}
      value={model}
      onChange={(next) => {
        if (next === OTHER) setTyping(true);
        onChange(next === OTHER ? '' : next, listed.find(({ id }) => id === next)?.vision);
      }}
      options={[
        ...model ? [] : [{ value: '', label: t('create.connection.modelChoose') }],
        // One that was typed before, or that the service has dropped from its list.
        ...model && !listed.some(({ id }) => id === model) ? [{ value: model, label: model }] : [],
        ...listed.map(({ id, name, vision }) => ({ value: id, label: vision === false ? `${name} · ${t('create.connection.blind')}` : name })),
        { value: OTHER, label: t('create.connection.modelOther') },
      ]}
    />
  );
}
