import { Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { NumberInput } from './draft-input'
import {
  addStarterGrant,
  deleteStarterGrant,
  normalizeStarterQuantity,
  updateStarterGrant,
  type StarterKitRecord,
} from './starter-kit-editor-model'

type StarterKitVisualEditorProps = {
  kit: StarterKitRecord
  catalogIds: string[]
  onChange: (kit: StarterKitRecord) => void
}

export function StarterKitVisualEditor({
  kit,
  catalogIds,
  onChange,
}: StarterKitVisualEditorProps) {
  const updateGrant = (
    index: number,
    patch: Parameters<typeof updateStarterGrant>[2]
  ) => {
    try {
      onChange(updateStarterGrant(kit, index, patch))
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'Unable to update starter item.'
      )
    }
  }

  return (
    <div className='space-y-4'>
      <Card>
        <CardHeader className='flex flex-row items-center justify-between'>
          <div>
            <CardTitle className='text-base'>Starter kit</CardTitle>
            <p className='mt-1 text-xs text-muted-foreground'>
              Items or equipment granted once when Engine creates a fresh save.
            </p>
          </div>
          <Button
            type='button'
            size='sm'
            onClick={() => onChange(addStarterGrant(kit))}
          >
            <Plus className='size-4' /> Add grant
          </Button>
        </CardHeader>
        <CardContent className='space-y-5'>
          <div className='flex items-center gap-3 rounded-md border p-3'>
            <Switch
              checked={kit.enabled}
              onCheckedChange={(enabled) => onChange({ ...kit, enabled })}
            />
            <div>
              <Label>Enabled</Label>
              <p className='text-xs text-muted-foreground'>
                An enabled kit must contain at least one valid catalog grant.
              </p>
            </div>
          </div>

          <datalist id='starter-kit-catalog-ids'>
            {catalogIds.map((id) => (
              <option key={id} value={id} />
            ))}
          </datalist>

          {kit.grants.length === 0 ? (
            <p className='rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground'>
              No starter grants. Keep the kit disabled or add an item/equipment
              ID.
            </p>
          ) : (
            <div className='space-y-3'>
              {kit.grants.map((grant, index) => (
                <div
                  key={index}
                  className='grid items-end gap-3 rounded-md border p-3 sm:grid-cols-[minmax(0,1fr)_160px_auto]'
                >
                  <div className='space-y-2'>
                    <Label>Item / Equipment ID</Label>
                    <Input
                      list='starter-kit-catalog-ids'
                      className='font-mono'
                      value={grant.itemId}
                      onChange={(event) =>
                        updateGrant(index, { itemId: event.target.value })
                      }
                    />
                    {grant.itemId && !catalogIds.includes(grant.itemId) && (
                      <p className='text-xs text-destructive'>
                        This ID is not present in the current items/equipment
                        catalog.
                      </p>
                    )}
                  </div>
                  <div className='space-y-2'>
                    <Label>Quantity</Label>
                    <NumberInput
                      min={1}
                      step={1}
                      value={grant.quantity}
                      onChange={(event) =>
                        updateGrant(index, {
                          quantity: normalizeStarterQuantity(
                            event.target.value
                          ),
                        })
                      }
                    />
                  </div>
                  <Button
                    type='button'
                    variant='outline'
                    size='icon'
                    aria-label={`Delete starter grant ${grant.itemId}`}
                    onClick={() => onChange(deleteStarterGrant(kit, index))}
                  >
                    <Trash2 className='size-4' />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
