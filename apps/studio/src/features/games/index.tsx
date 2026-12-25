import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Play, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { useConfirmDialog } from '@/hooks/use-confirm-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { ThemeSwitch } from '@/components/theme-switch'
import { gamesApi, playOrigin, type GameVersion } from './api'
import { GamePreview } from './game-preview'

const LIST = ['games', 'list']

export function Games() {
  const queryClient = useQueryClient()
  const { requestConfirmation, confirmationDialog } = useConfirmDialog()
  const [file, setFile] = useState<File>()
  const [playing, setPlaying] = useState<GameVersion>()
  const games = useQuery({ queryKey: LIST, queryFn: gamesApi.list })
  // A conflict means the list is out of date, so it is reloaded after errors too.
  const onSettled = () => queryClient.invalidateQueries({ queryKey: LIST })
  const onError = (error: Error) => toast.error(error.message)
  const upload = useMutation({
    mutationFn: gamesApi.upload,
    onSuccess: ({ title }) => toast.success(`${title} uploaded as private`),
    // The form shows the reasons; this replaces the generic error toast.
    onError: () => undefined,
    onSettled,
  })
  const publish = useMutation({
    mutationFn: gamesApi.publish,
    onSuccess: () => toast.success('Game published'),
    onError,
    onSettled,
  })
  const unpublish = useMutation({
    mutationFn: gamesApi.unpublish,
    onSuccess: () => toast.success('Game withdrawn'),
    onError,
    onSettled,
  })
  const busy = publish.isPending || unpublish.isPending

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    if (!file) return
    upload.mutate(file, {
      onSuccess: () => {
        form.reset()
        setFile(undefined)
      },
    })
  }

  return (
    <>
      <Header fixed>
        <div className='ms-auto flex items-center gap-3'>
          <ThemeSwitch />
          <ProfileDropdown />
        </div>
      </Header>
      <Main className='flex flex-1 flex-col gap-6'>
        <div>
          <h1 className='text-2xl font-bold'>Games</h1>
          <p className='text-muted-foreground'>
            Upload a game, try it privately, then publish it to players.
          </p>
        </div>

        <form className='max-w-xl space-y-2' onSubmit={submit}>
          <Label htmlFor='game-package'>Game package</Label>
          <div className='flex gap-2'>
            <Input
              id='game-package'
              type='file'
              accept='.zip,application/zip'
              required
              aria-describedby='game-package-help'
              onChange={(event) => {
                setFile(event.target.files?.[0])
                upload.reset()
              }}
            />
            <Button disabled={!file || upload.isPending}>
              <Upload className='me-2 size-4' />
              {upload.isPending ? 'Uploading…' : 'Upload'}
            </Button>
          </div>
          <p id='game-package-help' className='text-sm text-muted-foreground'>
            ZIP up to 10 MiB with manifest.json and index.html at its root. A
            version cannot be changed after upload.
          </p>
          {upload.error && (
            <p
              role='alert'
              className='text-sm wrap-anywhere whitespace-pre-line text-destructive'
            >
              {upload.error.message}
            </p>
          )}
        </form>

        {games.isLoading && (
          <p className='text-muted-foreground'>Loading games…</p>
        )}
        {games.error && (
          <p role='alert' className='text-destructive'>
            {games.error.message}
          </p>
        )}
        {games.data?.points.length === 0 && (
          <p className='text-muted-foreground'>No games uploaded yet.</p>
        )}
        {games.data && !games.data.canPublish && (
          <p className='text-sm text-muted-foreground'>
            This account can upload and play privately, but cannot publish to
            players.
          </p>
        )}
        <p className='max-w-3xl text-sm text-muted-foreground'>
          {playOrigin
            ? 'Only play packages you trust. The sandbox blocks ordinary web requests, but a game can still contact other servers through WebRTC. Private play uses a temporary address: anyone who copies it can open the game files for up to an hour.'
            : 'Private play is off because this Studio has no game site configured.'}
        </p>
        <div className='grid gap-3'>
          {games.data?.points.map((game) => (
            <Card key={game.pointId}>
              <CardContent className='flex flex-wrap items-center gap-3 py-4'>
                <div className='min-w-0 flex-1'>
                  <p className='truncate font-medium'>{game.title}</p>
                  <p className='text-xs text-muted-foreground'>
                    Version {game.version}
                  </p>
                </div>
                <Badge variant={game.published ? 'default' : 'outline'}>
                  {game.published ? 'Published' : 'Private'}
                </Badge>
                <Button
                  variant='outline'
                  disabled={!playOrigin}
                  onClick={() => setPlaying(game)}
                >
                  <Play className='me-2 size-4' /> Play
                </Button>
                {game.published ? (
                  <Button
                    variant='outline'
                    disabled={busy}
                    onClick={() => unpublish.mutate(game)}
                  >
                    Withdraw
                  </Button>
                ) : (
                  games.data.canPublish && (
                    <Button
                      disabled={busy}
                      onClick={() =>
                        requestConfirmation({
                          title: `Publish ${game.title} ${game.version}?`,
                          desc: 'All signed-in players will be able to open it. It replaces any other published version of this game.',
                          confirmText: 'Publish',
                          onConfirm: () => publish.mutate(game),
                        })
                      }
                    >
                      Publish
                    </Button>
                  )
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      </Main>
      {confirmationDialog}
      {playing && (
        <GamePreview game={playing} onClose={() => setPlaying(undefined)} />
      )}
    </>
  )
}
