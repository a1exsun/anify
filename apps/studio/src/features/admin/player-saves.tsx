import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { studioApi } from '@/api/studio-api'
import { useConfirmDialog } from '@/hooks/use-confirm-dialog'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { QueryError } from '@/components/query-error'
import { ThemeSwitch } from '@/components/theme-switch'
import { useStudioSession } from './session'

type SaveEnvelope = {
  initialized: boolean
  record: Record<string, unknown> | null
  version: number
}

export function PlayerSaves() {
  const session = useStudioSession()
  return (
    <>
      <Header fixed>
        <div className='ms-auto flex items-center gap-3'>
          <ThemeSwitch />
          <ProfileDropdown />
        </div>
      </Header>
      <Main className='flex flex-col gap-5'>
        <h1 className='text-2xl font-bold'>Test player saves</h1>
        {session.isPending ? (
          <p>Checking access…</p>
        ) : session.error ? (
          <QueryError query={session} />
        ) : session.data?.role !== 'admin' ? (
          <p role='alert'>Studio admin access is required.</p>
        ) : (
          <SaveEditor key={session.data.uid} actorUid={session.data.uid} />
        )}
      </Main>
    </>
  )
}

function SaveEditor({ actorUid }: { actorUid: string }) {
  const { requestConfirmation, confirmationDialog } = useConfirmDialog()
  const players = useQuery({
    queryKey: ['admin-test-players', actorUid],
    queryFn: ({ signal }) =>
      studioApi<{ players: Array<{ uid: string }> }>(
        '/api/admin/test-players',
        { signal }
      ),
  })
  const [uid, setUid] = useState('')
  const [loaded, setLoaded] = useState<{ uid: string; version: number } | null>(
    null
  )
  const [draft, setDraft] = useState('')
  const [savedDraft, setSavedDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const pending = useRef<{ body: string; key: string } | null>(null)

  const accept = (target: string, result: SaveEnvelope) => {
    const text = result.record ? JSON.stringify(result.record, null, 2) : ''
    setDraft(text)
    setSavedDraft(text)
    setLoaded(result.record ? { uid: target, version: result.version } : null)
    pending.current = null
  }
  const load = async () => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const result = await studioApi<SaveEnvelope>(
        `/api/admin/players/${encodeURIComponent(uid)}/save`
      )
      accept(uid, result)
      if (!result.record)
        setNotice(
          'This test account has no initialized save. Initialize it in Anify first.'
        )
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load save')
    } finally {
      setBusy(false)
    }
  }
  const save = async () => {
    if (!loaded || loaded.uid !== uid) return
    setError(null)
    let body: string
    try {
      const record: unknown = JSON.parse(draft)
      if (
        !record ||
        typeof record !== 'object' ||
        !('uid' in record) ||
        record.uid !== loaded.uid
      )
        throw new Error('The save UID must match the selected test account.')
      body = JSON.stringify({ record, expectedVersion: loaded.version })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Invalid save JSON')
      return
    }
    requestConfirmation({
      title: 'Replace test save?',
      desc: `Replace the complete save for test account ${loaded.uid}? This clears its pending Engine turn. Stop active gameplay before editing.`,
      confirmText: 'Replace save',
      destructive: true,
      onConfirm: () => void replaceSave(loaded.uid, body),
    })
  }
  const replaceSave = async (target: string, body: string) => {
    const submission =
      pending.current?.body === body
        ? pending.current
        : { body, key: crypto.randomUUID() }
    pending.current = submission
    setBusy(true)
    setNotice(null)
    try {
      const result = await studioApi<SaveEnvelope>(
        `/api/admin/players/${encodeURIComponent(target)}/save`,
        {
          method: 'PUT',
          headers: { 'Idempotency-Key': submission.key },
          body: submission.body,
        }
      )
      accept(target, result)
      setNotice('Test save updated.')
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message === 'save_version_conflict'
          ? 'This save changed during editing. Reload it before applying your changes.'
          : cause instanceof Error
            ? cause.message
            : 'Unable to save. Reload if the save changed during editing.'
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <p className='text-muted-foreground'>
        Only explicitly designated test accounts are available. Editing replaces
        the full save and clears its pending Engine turn. Reload after gameplay
        changes; stale edits are rejected.
      </p>
      <QueryError query={players} />
      {!players.isPending &&
        !players.error &&
        !players.data?.players.length && (
          <p>No test accounts have been designated.</p>
        )}
      <div className='flex flex-wrap items-center gap-3'>
        <label htmlFor='test-player'>Test account UID</label>
        <select
          id='test-player'
          className='rounded border bg-background p-2'
          value={uid}
          disabled={busy}
          onChange={(event) => {
            const target = event.target.value
            const selectAccount = () => {
              setUid(target)
              setLoaded(null)
              setDraft('')
              setSavedDraft('')
              setError(null)
              setNotice(null)
              pending.current = null
            }
            if (draft !== savedDraft) {
              requestConfirmation({
                title: 'Discard unsaved changes?',
                desc: 'Switching test accounts will discard your unsaved save edits.',
                confirmText: 'Discard and switch',
                destructive: true,
                onConfirm: selectAccount,
              })
            } else {
              selectAccount()
            }
          }}
        >
          <option value=''>Select a test account</option>
          {players.data?.players.map((player) => (
            <option key={player.uid} value={player.uid}>
              {player.uid}
            </option>
          ))}
        </select>
        <Button
          variant='outline'
          disabled={!uid || busy}
          onClick={() => {
            if (draft !== savedDraft) {
              requestConfirmation({
                title: 'Discard unsaved changes?',
                desc: 'Reloading this test save will discard your unsaved edits.',
                confirmText: 'Discard and reload',
                destructive: true,
                onConfirm: () => void load(),
              })
            } else {
              void load()
            }
          }}
        >
          Load / reload
        </Button>
        <Button
          disabled={
            !loaded || loaded.uid !== uid || busy || draft === savedDraft
          }
          onClick={() => void save()}
        >
          Save test account
        </Button>
      </div>
      {error && (
        <p role='alert' className='text-destructive'>
          {error}
        </p>
      )}
      {notice && <p role='status'>{notice}</p>}
      {loaded && (
        <>
          <p className='text-sm text-muted-foreground'>
            Account: {loaded.uid} · Version: {loaded.version}
          </p>
          <Textarea
            aria-label='Test save JSON'
            className='min-h-[32rem] font-mono'
            value={draft}
            disabled={busy}
            onChange={(event) => setDraft(event.target.value)}
          />
        </>
      )}
      {confirmationDialog}
    </>
  )
}
