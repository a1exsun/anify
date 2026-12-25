import { createFileRoute } from '@tanstack/react-router'
import { PlayerSaves } from '@/features/admin/player-saves'

export const Route = createFileRoute('/_authenticated/player-saves/')({
  component: PlayerSaves,
})
