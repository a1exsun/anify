import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { gamesApi, type GameVersion } from './api'
import { hostGame } from './game-host'

export function GamePreview({
  game,
  onClose,
}: {
  game: GameVersion
  onClose: () => void
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [started, setStarted] = useState(false)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  // A ticket is only good for this one opening, so it is never reused or renewed.
  const ticket = useQuery({
    queryKey: ['games', 'launch', game.pointId],
    queryFn: () => gamesApi.launch(game.pointId),
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
  })
  useEffect(
    () =>
      hostGame(() => frame.current?.contentWindow, {
        onStart: () => setStarted(true),
        onExit: () => close.current(),
      }),
    []
  )

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className='flex h-[90svh] flex-col sm:max-w-5xl'>
        <DialogHeader>
          <DialogTitle>{game.title}</DialogTitle>
          <DialogDescription role='status'>
            {ticket.error
              ? ticket.error.message
              : started
                ? `Private preview of version ${game.version}`
                : 'Waiting for the game to start…'}
          </DialogDescription>
        </DialogHeader>
        {ticket.data && (
          <iframe
            ref={frame}
            title={game.title}
            src={ticket.data}
            sandbox='allow-scripts'
            allow=''
            referrerPolicy='no-referrer'
            className='min-h-0 w-full flex-1 rounded-md border'
          />
        )}
        <DialogFooter className='mt-auto'>
          <Button variant='outline' onClick={onClose}>
            Exit game
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
