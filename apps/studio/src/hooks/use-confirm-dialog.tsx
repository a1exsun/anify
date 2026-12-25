import { useState, type JSX } from 'react'
import { ConfirmDialog } from '@/components/confirm-dialog'

type Confirmation = {
  title: string
  desc: JSX.Element | string
  confirmText: string
  destructive?: boolean
  onConfirm: () => void
}

export function useConfirmDialog() {
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)

  return {
    requestConfirmation: setConfirmation,
    confirmationDialog: confirmation && (
      <ConfirmDialog
        open
        title={confirmation.title}
        desc={confirmation.desc}
        confirmText={confirmation.confirmText}
        destructive={confirmation.destructive}
        onOpenChange={(open) => {
          if (!open) setConfirmation(null)
        }}
        handleConfirm={() => {
          setConfirmation(null)
          confirmation.onConfirm()
        }}
      />
    ),
  }
}
