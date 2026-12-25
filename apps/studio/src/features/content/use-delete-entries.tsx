import { createContext, useContext } from 'react'
import { useConfirmDialog } from '@/hooks/use-confirm-dialog'

/** Finds the places of the draft that name the given entries of the open section. */
export const EntryReferences = createContext<(ids: string[]) => string[]>(
  () => []
)

/** The question before entries of the open section are deleted. */
export function useDeleteEntries() {
  const referencesTo = useContext(EntryReferences)
  const { requestConfirmation, confirmationDialog } = useConfirmDialog()

  return {
    confirmDelete: (subject: string, ids: string[], onConfirm: () => void) => {
      const references = referencesTo(ids)
      requestConfirmation({
        title: `Delete ${subject}?`,
        desc: (
          <div className='space-y-2'>
            <p>
              {ids.length === 1 ? 'It is' : 'They are'} removed from both
              languages when you save the draft.
            </p>
            {references.length > 0 && (
              <>
                <p>
                  Still used here. Choose something else there before you
                  publish:
                </p>
                <ul className='max-h-48 list-disc overflow-y-auto ps-5'>
                  {references.map((place) => (
                    <li key={place}>{place}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        ),
        confirmText: 'Delete',
        destructive: true,
        onConfirm,
      })
    },
    confirmationDialog,
  }
}
