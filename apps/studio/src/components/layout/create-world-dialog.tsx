import { z } from 'zod'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useWorld } from '@/context/world-context'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { useCreateWorldMutation } from '@/features/worlds/hooks/use-worlds'

const formSchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
})
type CreateWorldForm = z.infer<typeof formSchema>

export function CreateWorldDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { setActiveWorldId } = useWorld()
  const createMutation = useCreateWorldMutation()
  const form = useForm<CreateWorldForm>({
    resolver: zodResolver(formSchema),
    defaultValues: { name: '' },
  })

  const onSubmit = async ({ name }: CreateWorldForm) => {
    const world = await createMutation.mutateAsync(name)
    setActiveWorldId(world.id)
    form.reset()
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>Create world</DialogTitle>
          <DialogDescription>
            A new bilingual draft is created. Only you and the editors you add
            can see it until a Studio admin publishes it.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form id='create-world-form' onSubmit={form.handleSubmit(onSubmit)}>
            <FormField
              control={form.control}
              name='name'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Name</FormLabel>
                  <FormControl>
                    <Input autoComplete='off' {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </form>
        </Form>
        <DialogFooter>
          <Button
            type='submit'
            form='create-world-form'
            disabled={createMutation.isPending}
          >
            {createMutation.isPending ? 'Creating…' : 'Create'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
