import { useState } from 'react'

/** The open state of a confirm dialog. */
export default function useDialogState() {
  const [open, _setOpen] = useState<boolean | null>(null)

  const setOpen = (next: boolean | null) =>
    _setOpen((prev) => (prev === next ? null : next))

  return [open, setOpen] as const
}
