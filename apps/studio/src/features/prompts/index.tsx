import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, RefreshCw, Save, Send, Trash2 } from 'lucide-react'
import { useConfirmDialog } from '@/hooks/use-confirm-dialog'
import { useUnsavedChangesDialog } from '@/hooks/use-unsaved-changes-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { ThemeSwitch } from '@/components/theme-switch'
import { useStudioSession } from '@/features/admin/session'
import { promptsApi, type PromptDocument, type PromptState } from './api'

export function Prompts() {
  const session = useStudioSession()
  return (
    <>
      <Header fixed>
        <div className='ms-auto flex items-center gap-3'>
          <ThemeSwitch />
          <ProfileDropdown />
        </div>
      </Header>
      <Main className='flex flex-col gap-6'>
        <div>
          <h1 className='text-2xl font-bold'>Prompts</h1>
          <p className='mt-1 text-muted-foreground'>
            Manage Anify instructions in one place. Save a draft, then publish
            it for the next run.
          </p>
        </div>
        {session.isPending ? (
          <p>Checking access…</p>
        ) : session.error ? (
          <p role='alert'>{session.error.message}</p>
        ) : session.data?.role !== 'admin' ? (
          <p role='alert'>Studio admin access is required.</p>
        ) : (
          <PromptEditor key={session.data.uid} uid={session.data.uid} />
        )}
      </Main>
    </>
  )
}

function PromptEditor({ uid }: { uid: string }) {
  const state = useQuery({
    queryKey: ['prompts', uid],
    queryFn: promptsApi.load,
  })
  if (state.isPending) return <p>Loading prompts…</p>
  if (state.error)
    return (
      <div role='alert'>
        <p>{state.error.message}</p>
        <Button variant='outline' onClick={() => void state.refetch()}>
          Retry
        </Button>
      </div>
    )
  return <Editor initial={state.data} />
}

const categories = ['host', 'gm', 'character', 'media', 'engine'] as const

function Editor({ initial }: { initial: PromptState }) {
  const { requestConfirmation, confirmationDialog } = useConfirmDialog()
  const [saved, setSaved] = useState(initial)
  const [documents, setDocuments] = useState(initial.documents)
  const [selected, setSelected] = useState(initial.documents[0]?.id ?? '')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [newId, setNewId] = useState('')
  const [history, setHistory] = useState<
    Array<{ revision: number; created_at: string }>
  >([])
  const [historyRevision, setHistoryRevision] = useState('')
  const [showSaved, setShowSaved] = useState(false)
  const dirty = JSON.stringify(documents) !== JSON.stringify(saved.documents)
  const unsavedChangesDialog = useUnsavedChangesDialog(
    dirty,
    'Leaving this page will discard your unsaved prompt edits.'
  )
  const active = documents.find((d) => d.id === selected)
  const previous = saved.documents.find((d) => d.id === selected)
  const filtered = documents.filter(
    (d) =>
      (category === 'all' || d.category === category) &&
      `${d.id} ${d.title}`.toLowerCase().includes(search.toLowerCase())
  )
  const update = (patch: Partial<PromptDocument>) =>
    setDocuments((items) =>
      items.map((d) => (d.id === selected ? { ...d, ...patch } : d))
    )
  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Request failed')
    } finally {
      setBusy(false)
    }
  }
  const reload = () => {
    void run(async () => {
      const result = await promptsApi.load()
      setSaved(result)
      setDocuments(result.documents)
      setNotice('Latest draft loaded.')
    })
  }
  const save = () =>
    void run(async () => {
      const result = await promptsApi.save(saved.revision, documents)
      setSaved({ ...saved, ...result })
      setDocuments(result.documents)
      setNotice('Draft saved. Publish to apply it.')
    })
  const publish = () =>
    void run(async () => {
      const result = await promptsApi.publish(saved.revision)
      setSaved({
        ...saved,
        publishedRevision: result.revision,
        publishedHash: result.hash,
      })
      setNotice(
        `Revision ${result.revision} published. Subsequent runs use the latest instructions.`
      )
    })
  const create = () => {
    const id = newId.trim()
    if (
      !/^[a-z][a-z0-9._-]{0,99}$/.test(id) ||
      documents.some((d) => d.id === id)
    ) {
      setError('Choose a unique lowercase prompt ID.')
      return
    }
    setDocuments([
      ...documents,
      {
        id,
        title: id,
        category: 'gm',
        content: '',
        filePath: null,
        variables: [],
      },
    ])
    setSelected(id)
    setNewId('')
    setError('')
  }
  return (
    <>
      <div className='flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4'>
        <div>
          <p className='font-medium'>
            Draft {saved.revision} · Published {saved.publishedRevision}
          </p>
          <p className='text-sm text-muted-foreground'>
            {documents.length} documents
            {dirty
              ? ' · Unsaved changes'
              : saved.revision !== saved.publishedRevision
                ? ' · Unpublished changes'
                : ' · Published'}
          </p>
        </div>
        <div className='flex gap-2'>
          <Button
            variant='outline'
            disabled={busy}
            onClick={() => {
              if (dirty) {
                requestConfirmation({
                  title: 'Discard unsaved changes?',
                  desc: 'Reloading will discard your unsaved prompt edits.',
                  confirmText: 'Discard and reload',
                  destructive: true,
                  onConfirm: reload,
                })
              } else {
                reload()
              }
            }}
          >
            <RefreshCw />
            Reload
          </Button>
          <Button variant='outline' disabled={busy || !dirty} onClick={save}>
            <Save />
            Save draft
          </Button>
          <Button
            disabled={
              busy || dirty || saved.revision === saved.publishedRevision
            }
            onClick={publish}
          >
            <Send />
            Publish
          </Button>
        </div>
      </div>
      {dirty && (
        <p className='text-sm text-muted-foreground'>
          Save your draft before refreshing or closing this tab. Unsaved changes
          will be lost.
        </p>
      )}
      {error && (
        <p
          role='alert'
          className='rounded-md border border-red-400 p-3 whitespace-pre-wrap text-red-600'
        >
          {error}
        </p>
      )}
      {notice && (
        <p role='status' className='rounded-md border p-3'>
          {notice}
        </p>
      )}
      <fieldset
        disabled={busy}
        className='grid min-w-0 gap-5 lg:grid-cols-[280px_minmax(0,1fr)]'
      >
        <div className='flex min-w-0 flex-col gap-3'>
          <Input
            aria-label='Search prompts'
            placeholder='Search prompts…'
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label='Filter category'
            className='h-9 rounded-md border bg-transparent px-2 text-sm'
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value='all'>All categories</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <div className='max-h-[55vh] overflow-auto rounded-lg border p-1'>
            {filtered.map((d) => (
              <button
                key={d.id}
                className={`block w-full rounded-md px-3 py-2 text-left ${selected === d.id ? 'bg-muted' : 'hover:bg-muted/50'}`}
                onClick={() => setSelected(d.id)}
              >
                <span className='block truncate text-sm font-medium'>
                  {d.title}
                </span>
                <span className='block truncate text-xs text-muted-foreground'>
                  {d.id}
                </span>
              </button>
            ))}
            {!filtered.length && (
              <p className='p-3 text-sm'>No matching prompts.</p>
            )}
          </div>
          <div className='flex gap-2'>
            <Input
              aria-label='New prompt ID'
              placeholder='new.prompt.id'
              value={newId}
              onChange={(e) => setNewId(e.target.value)}
            />
            <Button
              size='icon'
              variant='outline'
              aria-label='Create prompt'
              onClick={create}
            >
              <Plus />
            </Button>
          </div>
        </div>
        {active ? (
          <div className='flex min-w-0 flex-col gap-4'>
            <div className='flex items-center justify-between gap-3'>
              <div>
                <h2 className='font-semibold'>{active.id}</h2>
                <p className='text-xs text-muted-foreground'>
                  Required runtime documents and references are validated when
                  publishing.
                </p>
              </div>
              <Button
                variant='outline'
                size='icon'
                aria-label='Delete prompt'
                onClick={() =>
                  requestConfirmation({
                    title: 'Delete prompt?',
                    desc: `Delete ${active.id} from this draft?`,
                    confirmText: 'Delete prompt',
                    destructive: true,
                    onConfirm: () => {
                      setDocuments(documents.filter((d) => d.id !== active.id))
                      setSelected('')
                    },
                  })
                }
              >
                <Trash2 />
              </Button>
            </div>
            <div className='grid gap-3 sm:grid-cols-2'>
              <label className='text-sm'>
                Title
                <Input
                  value={active.title}
                  onChange={(e) => update({ title: e.target.value })}
                />
              </label>
              <label className='text-sm'>
                Category
                <select
                  className='block h-9 w-full rounded-md border bg-transparent px-2'
                  value={active.category}
                  onChange={(e) =>
                    update({
                      category: e.target.value as PromptDocument['category'],
                    })
                  }
                >
                  {categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className='grid gap-3 sm:grid-cols-2'>
              <label className='text-sm'>
                Skill / reference path
                <Input
                  placeholder='Optional Markdown path'
                  value={active.filePath ?? ''}
                  onChange={(e) => update({ filePath: e.target.value || null })}
                />
              </label>
              <label className='text-sm'>
                Template variables
                <Input
                  placeholder='Comma-separated names'
                  value={active.variables.join(', ')}
                  onChange={(e) =>
                    update({
                      variables: e.target.value.trim()
                        ? e.target.value.split(',').map((v) => v.trim())
                        : [],
                    })
                  }
                />
              </label>
            </div>
            <label className='text-sm'>
              Instructions
              <Textarea
                aria-label='Prompt content'
                className='mt-1 min-h-[440px] font-mono text-sm leading-6'
                value={active.content}
                onChange={(e) => update({ content: e.target.value })}
              />
            </label>
            <div className='flex items-center justify-between'>
              <span className='text-xs text-muted-foreground'>
                {active.content.length.toLocaleString()} characters
              </span>
              <Button
                variant='ghost'
                size='sm'
                onClick={() => setShowSaved(!showSaved)}
              >
                {showSaved ? 'Hide saved version' : 'Compare saved version'}
              </Button>
            </div>
            {showSaved && (
              <pre className='max-h-80 overflow-auto rounded-md border p-4 text-xs whitespace-pre-wrap'>
                {previous?.content ?? 'New document — no saved version.'}
              </pre>
            )}
          </div>
        ) : (
          <p className='rounded-lg border p-6 text-muted-foreground'>
            Select a prompt or create a document.
          </p>
        )}
      </fieldset>
      <div className='flex flex-wrap items-center gap-3 border-t pt-4'>
        <Button
          variant='outline'
          disabled={busy}
          onClick={() =>
            void run(async () =>
              setHistory((await promptsApi.history()).revisions)
            )
          }
        >
          Revision history
        </Button>
        {history.length > 0 && (
          <>
            <select
              aria-label='Revision to restore'
              className='h-9 rounded-md border bg-transparent px-2 text-sm'
              value={historyRevision}
              onChange={(e) => setHistoryRevision(e.target.value)}
            >
              <option value=''>Select revision</option>
              {history.map((r) => (
                <option key={r.revision} value={r.revision}>
                  Revision {r.revision} · {r.created_at}
                </option>
              ))}
            </select>
            <Button
              variant='outline'
              disabled={busy || !historyRevision}
              onClick={() => {
                const restore = () =>
                  void run(async () => {
                    setDocuments(
                      (await promptsApi.revision(Number(historyRevision)))
                        .documents
                    )
                    setNotice(
                      'Historical content loaded into the draft. Save and publish to apply it as the latest version.'
                    )
                  })
                if (dirty) {
                  requestConfirmation({
                    title: 'Replace unsaved changes?',
                    desc: `Replace your unsaved prompt edits with revision ${historyRevision}?`,
                    confirmText: 'Replace with revision',
                    destructive: true,
                    onConfirm: restore,
                  })
                } else {
                  restore()
                }
              }}
            >
              Restore into draft
            </Button>
          </>
        )}
      </div>
      {confirmationDialog}
      {unsavedChangesDialog}
    </>
  )
}
