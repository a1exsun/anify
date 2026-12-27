import { BilingualField } from './bilingual-field'
import { IdInput } from './draft-input'
import { Field } from './editor-parts'
import type { JsonObject } from './types'

type TextProps<Patch> = {
  zh: JsonObject
  en: JsonObject
  onChange: (locale: 'zh' | 'en', patch: Patch) => void
}

const text = (entry: JsonObject, key: string) =>
  typeof entry[key] === 'string' ? entry[key] : ''

/** The ID and the name of an entry, in the grid of its form. */
export function EntryNameFields({
  zh,
  en,
  idClassName = 'md:col-span-2',
  onRename,
  onChange,
}: TextProps<{ name: string }> & {
  zh: { id: string }
  idClassName?: string
  /** Throws an error with the reason when the new ID is refused. */
  onRename: (nextId: string) => void
}) {
  return (
    <>
      <Field label='ID' className={idClassName}>
        <IdInput id={zh.id} onRename={onRename} />
      </Field>
      <div className='col-span-full'>
        <BilingualField
          label='Name'
          required
          zhValue={text(zh, 'name')}
          enValue={text(en, 'name')}
          onZhChange={(name) => onChange('zh', { name })}
          onEnChange={(name) => onChange('en', { name })}
        />
      </div>
    </>
  )
}

/** The description of an entry that needs one. */
export function EntryDescriptionField({
  zh,
  en,
  onChange,
}: TextProps<{ description: string }>) {
  return (
    <div className='col-span-full'>
      <BilingualField
        label='Description'
        required
        multiline
        zhValue={text(zh, 'description')}
        enValue={text(en, 'description')}
        onZhChange={(description) => onChange('zh', { description })}
        onEnChange={(description) => onChange('en', { description })}
      />
    </div>
  )
}
