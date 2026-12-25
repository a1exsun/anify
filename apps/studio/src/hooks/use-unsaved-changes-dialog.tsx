import { useBlocker } from '@tanstack/react-router'
import { ConfirmDialog } from '@/components/confirm-dialog'

/** Asks before the page is left, and lets the browser ask before a refresh. */
export function useUnsavedChangesDialog(dirty: boolean, desc: string) {
  const blocker = useBlocker({
    shouldBlockFn: () => dirty,
    withResolver: true,
    enableBeforeUnload: () => dirty,
  })
  return (
    <ConfirmDialog
      open={blocker.status === 'blocked'}
      onOpenChange={(open) => {
        if (!open) blocker.reset?.()
      }}
      title='Discard unsaved changes?'
      desc={desc}
      confirmText='Discard and leave'
      destructive
      handleConfirm={() => blocker.proceed?.()}
    />
  )
}
