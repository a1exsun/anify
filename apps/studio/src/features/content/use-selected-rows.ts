import { useState } from 'react'

/** The selected entries of a list. An ID that leaves the list is forgotten, because a new entry can get it again. */
export function useSelectedRows(ids: string[]) {
  const [selectedRows, setSelectedRows] = useState<string[]>([])
  if (selectedRows.some((id) => !ids.includes(id)))
    setSelectedRows(selectedRows.filter((id) => ids.includes(id)))
  return [selectedRows, setSelectedRows] as const
}
