'use client'

import * as React from 'react'
import { ChevronsUpDown, Globe, Plus, Users } from 'lucide-react'
import { useWorld } from '@/context/world-context'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar'
import { Skeleton } from '@/components/ui/skeleton'
import { CreateWorldDialog } from './create-world-dialog'

export function WorldSwitcher() {
  const { isMobile } = useSidebar()
  const { worlds, isLoading, activeWorld, setActiveWorldId } = useWorld()
  const [createDialogOpen, setCreateDialogOpen] = React.useState(false)

  if (isLoading) {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton size='lg' disabled>
            <Skeleton className='size-8 rounded-lg' />
            <div className='grid flex-1 gap-1'>
              <Skeleton className='h-4 w-24' />
              <Skeleton className='h-3 w-16' />
            </div>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    )
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size='lg'
              className='data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground'
            >
              <div className='flex size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground'>
                {activeWorld?.role === 'editor' ? (
                  <Users className='size-4' />
                ) : (
                  <Globe className='size-4' />
                )}
              </div>
              <div className='grid flex-1 text-start text-sm leading-tight'>
                <span className='truncate font-semibold'>
                  {activeWorld?.name ?? 'Select World'}
                </span>
                <span className='truncate text-xs text-muted-foreground'>
                  {activeWorld
                    ? `Revision ${activeWorld.currentRevision}`
                    : 'No world selected'}
                </span>
              </div>
              <ChevronsUpDown className='ms-auto' />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className='w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg'
            align='start'
            side={isMobile ? 'bottom' : 'right'}
            sideOffset={4}
          >
            <DropdownMenuLabel className='text-xs text-muted-foreground'>
              Worlds
            </DropdownMenuLabel>
            {worlds.length === 0 && (
              <div className='px-2 py-4 text-center text-sm text-muted-foreground'>
                No worlds yet
              </div>
            )}
            {worlds.map((world, index) => (
              <DropdownMenuItem
                key={world.id}
                onClick={() => setActiveWorldId(world.id)}
                className='gap-2 p-2'
              >
                <div className='flex size-6 items-center justify-center rounded-sm border'>
                  {world.role === 'editor' ? (
                    <Users className='size-4 shrink-0' />
                  ) : (
                    <Globe className='size-4 shrink-0' />
                  )}
                </div>
                <span className='flex-1 truncate'>{world.name}</span>
                {world.role === 'editor' && (
                  <Badge
                    variant='secondary'
                    className='px-1.5 py-0 text-[10px]'
                  >
                    Editor
                  </Badge>
                )}
                {index < 9 && (
                  <DropdownMenuShortcut>{index + 1}</DropdownMenuShortcut>
                )}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className='gap-2 p-2'
              onSelect={() => setCreateDialogOpen(true)}
            >
              <div className='flex size-6 items-center justify-center rounded-md border bg-background'>
                <Plus className='size-4' />
              </div>
              <div className='font-medium text-muted-foreground'>
                Create new world
              </div>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
      <CreateWorldDialog
        open={createDialogOpen}
        onOpenChange={setCreateDialogOpen}
      />
    </SidebarMenu>
  )
}
