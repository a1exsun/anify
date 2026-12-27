import { useState, type FormEvent } from 'react'
import { LogOut, Trash2, UserPlus } from 'lucide-react'
import { useWorld } from '@/context/world-context'
import { useConfirmDialog } from '@/hooks/use-confirm-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { QueryError } from '@/components/query-error'
import { ThemeSwitch } from '@/components/theme-switch'
import { useStudioSession } from '@/features/admin/session'
import {
  useAddCollaboratorMutation,
  useCollaboratorsQuery,
  useLeaveWorldMutation,
  useRemoveCollaboratorMutation,
  usePromoteCollaboratorMutation,
} from './hooks/use-collaborators'

export function Collaborators() {
  const { activeWorld, activeWorldId } = useWorld()
  const [email, setEmail] = useState('')
  const collaborators = useCollaboratorsQuery(activeWorldId || '')
  const add = useAddCollaboratorMutation()
  const remove = useRemoveCollaboratorMutation()
  const leave = useLeaveWorldMutation()
  const session = useStudioSession()
  const promote = usePromoteCollaboratorMutation()
  const { requestConfirmation, confirmationDialog } = useConfirmDialog()
  const canPromote = session.data?.role === 'admin'
  const canManage = activeWorld?.role === 'owner'

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!activeWorldId || !email.trim()) return
    await add.mutateAsync({ worldId: activeWorldId, email: email.trim() })
    setEmail('')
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
          <h1 className='text-2xl font-bold'>Collaborators</h1>
          <p className='text-muted-foreground'>
            {activeWorld
              ? `Editors for ${activeWorld.name}`
              : 'Select a world first.'}
          </p>
        </div>

        {activeWorldId && canManage && (
          <form className='flex max-w-xl gap-2' onSubmit={submit}>
            <Input
              type='email'
              required
              value={email}
              placeholder='editor@example.com'
              onChange={(event) => setEmail(event.target.value)}
            />
            <Button disabled={add.isPending}>
              <UserPlus className='me-2 size-4' /> Add editor
            </Button>
          </form>
        )}
        {activeWorldId && !canManage && (
          <p className='text-sm text-muted-foreground'>
            Only the world owner can add or remove other editors.
          </p>
        )}

        {activeWorldId && canPromote && (
          <p className='text-sm text-muted-foreground'>
            Making an editor an admin grants Studio-wide administrator access.
          </p>
        )}

        {collaborators.isLoading && (
          <p className='text-muted-foreground'>Loading editors…</p>
        )}
        <QueryError query={collaborators} />
        {collaborators.data?.length === 0 && (
          <p className='text-muted-foreground'>
            No editors yet.
            {canManage &&
              ' Add someone by the email address they use to sign in to Studio.'}
          </p>
        )}
        <div className='grid grid-cols-1 gap-3'>
          {collaborators.data?.map((member) => (
            <Card key={member.userId}>
              <CardContent className='flex items-center gap-4 py-4'>
                <div className='min-w-0 flex-1'>
                  <p className='truncate font-medium'>{member.email}</p>
                  <p className='text-xs text-muted-foreground'>
                    Added {new Date(member.addedAt).toLocaleString()}
                  </p>
                </div>
                <Badge variant='secondary'>{member.role}</Badge>
                {member.accountRole === 'admin' && <Badge>admin</Badge>}
                {canPromote &&
                  activeWorldId &&
                  member.accountRole !== 'admin' &&
                  member.userId !== session.data?.uid && (
                    <Button
                      variant='outline'
                      disabled={promote.isPending}
                      onClick={() =>
                        requestConfirmation({
                          title: `Make ${member.email} an admin?`,
                          desc: 'Admins have access to the whole Studio, not only this world.',
                          confirmText: 'Make admin',
                          onConfirm: () =>
                            promote.mutate({
                              worldId: activeWorldId,
                              userId: member.userId,
                            }),
                        })
                      }
                    >
                      Make admin
                    </Button>
                  )}
                {activeWorld?.role === 'editor' &&
                  member.userId === session.data?.uid && (
                    <Button
                      variant='outline'
                      disabled={leave.isPending}
                      onClick={() =>
                        requestConfirmation({
                          title: `退出 ${activeWorld.name}？Leave ${activeWorld.name}?`,
                          desc: '你将不能再编辑这个世界，要由拥有者重新添加。You will no longer be able to edit this world, until its owner adds you again.',
                          confirmText: '退出 Leave',
                          destructive: true,
                          onConfirm: () =>
                            leave.mutate({
                              worldId: activeWorld.id,
                              userId: member.userId,
                            }),
                        })
                      }
                    >
                      <LogOut className='me-2 size-4' />
                      退出 Leave
                    </Button>
                  )}
                {canManage && activeWorldId && (
                  <Button
                    variant='ghost'
                    size='icon'
                    disabled={remove.isPending}
                    onClick={() =>
                      requestConfirmation({
                        title: `Remove ${member.email}?`,
                        desc: `They will no longer be able to edit ${activeWorld.name}.`,
                        confirmText: 'Remove',
                        destructive: true,
                        onConfirm: () =>
                          remove.mutate({
                            worldId: activeWorldId,
                            userId: member.userId,
                          }),
                      })
                    }
                  >
                    <Trash2 className='size-4 text-destructive' />
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      </Main>
      {confirmationDialog}
    </>
  )
}
