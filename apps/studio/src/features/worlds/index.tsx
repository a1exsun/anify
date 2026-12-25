import { useState } from 'react'
import { Check, Plus, Trash2 } from 'lucide-react'
import { useWorld } from '@/context/world-context'
import { useConfirmDialog } from '@/hooks/use-confirm-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { CreateWorldDialog } from '@/components/layout/create-world-dialog'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { QueryError } from '@/components/query-error'
import { ThemeSwitch } from '@/components/theme-switch'
import { useDeleteWorldMutation, useWorldsQuery } from './hooks/use-worlds'

export function Worlds() {
  const worldsQuery = useWorldsQuery()
  const { data: worlds = [], isLoading } = worldsQuery
  const { activeWorldId, setActiveWorldId } = useWorld()
  const deleteWorld = useDeleteWorldMutation()
  const { requestConfirmation, confirmationDialog } = useConfirmDialog()
  const [createOpen, setCreateOpen] = useState(false)

  return (
    <>
      <Header fixed>
        <div className='ms-auto flex items-center gap-3'>
          <ThemeSwitch />
          <ProfileDropdown />
        </div>
      </Header>
      <Main className='flex flex-1 flex-col gap-6'>
        <div className='flex items-end justify-between gap-4'>
          <div>
            <h1 className='text-2xl font-bold'>Worlds</h1>
            <p className='text-muted-foreground'>
              Drafts are visible only to the owner and editors. Published
              content is public; Available controls whether players can enter
              the world.
            </p>
          </div>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className='me-2 size-4' /> Create world
          </Button>
        </div>

        {isLoading && <p className='text-muted-foreground'>Loading worlds…</p>}
        <QueryError query={worldsQuery} />
        {worldsQuery.data?.length === 0 && (
          <p className='text-muted-foreground'>
            No worlds yet. Create one, or ask the owner of a world to add you as
            an editor.
          </p>
        )}
        <div className='grid gap-4 md:grid-cols-2 xl:grid-cols-3'>
          {worlds.map((world) => (
            <Card
              key={world.id}
              className={
                activeWorldId === world.id ? 'border-primary shadow-sm' : ''
              }
            >
              <CardHeader>
                <div className='flex items-start justify-between gap-3'>
                  <CardTitle>{world.name}</CardTitle>
                  <Badge
                    variant={world.publishedRevision ? 'default' : 'outline'}
                  >
                    {world.publishedRevision ? 'Published' : 'Draft only'}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className='space-y-4'>
                <div className='grid grid-cols-2 gap-2 text-sm'>
                  <span className='text-muted-foreground'>Role</span>
                  <span>{world.role}</span>
                  <span className='text-muted-foreground'>Current</span>
                  <span>revision {world.currentRevision}</span>
                  <span className='text-muted-foreground'>Published</span>
                  <span>
                    {world.publishedRevision
                      ? `revision ${world.publishedRevision}`
                      : 'never'}
                  </span>
                </div>
                <div className='flex gap-2'>
                  <Button
                    className='flex-1'
                    variant={
                      activeWorldId === world.id ? 'secondary' : 'default'
                    }
                    disabled={activeWorldId === world.id}
                    onClick={() => setActiveWorldId(world.id)}
                  >
                    {activeWorldId === world.id && (
                      <Check className='me-2 size-4' />
                    )}
                    {activeWorldId === world.id ? 'Selected' : 'Select world'}
                  </Button>
                  {world.role === 'owner' &&
                    !world.isDefault &&
                    !world.publishedRevision && (
                      <Button
                        variant='destructive'
                        size='icon'
                        disabled={deleteWorld.isPending}
                        aria-label={`Delete world ${world.name}`}
                        onClick={() =>
                          requestConfirmation({
                            title: `Delete ${world.name}?`,
                            desc: `This permanently deletes the world "${world.name}" and all its drafts.`,
                            confirmText: 'Delete',
                            destructive: true,
                            onConfirm: () => deleteWorld.mutate(world.id),
                          })
                        }
                      >
                        <Trash2 className='size-4' />
                      </Button>
                    )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </Main>
      {confirmationDialog}
      <CreateWorldDialog open={createOpen} onOpenChange={setCreateOpen} />
    </>
  )
}
