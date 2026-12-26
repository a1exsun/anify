import * as React from 'react'
import { z } from 'zod'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { auth } from '@/firebase'
import { updateProfile } from 'firebase/auth'
import { toast } from 'sonner'
import { useAuthStore } from '@/stores/auth-store'
import { shrinkAvatar, uploadAvatar } from '@/lib/avatar'
import { AvatarUpload } from '@/components/ui/avatar-upload'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const profileFormSchema = z.object({
  username: z
    .string({ message: 'Please enter your username.' })
    .min(2, 'Username must be at least 2 characters.')
    .max(30, 'Username must not be longer than 30 characters.'),
})

type ProfileFormValues = z.infer<typeof profileFormSchema>

export function ProfileForm() {
  const user = useAuthStore((state) => state.user)
  const setUser = useAuthStore((state) => state.setUser)
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  // Uploaded only with the form: the upload replaces the file and ends the address that the account still uses.
  const [avatar, setAvatar] = React.useState<{ blob: Blob; url: string }>()

  React.useEffect(
    () => () => {
      if (avatar) URL.revokeObjectURL(avatar.url)
    },
    [avatar]
  )

  const form = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: {
      username: user?.name || '',
    },
    mode: 'onChange',
  })

  // Update form when user data changes
  React.useEffect(() => {
    if (user) {
      form.reset({
        username: user.name || '',
      })
    }
  }, [user, form])

  const selectAvatar = async (file: File) => {
    try {
      const blob = await shrinkAvatar(file)
      setAvatar({ blob, url: URL.createObjectURL(blob) })
    } catch {
      toast.error('This file cannot be read as a picture')
    }
  }

  const onSubmit = async (data: ProfileFormValues) => {
    const firebaseUser = auth.currentUser
    if (!firebaseUser) {
      toast.error('You must be logged in to update your profile')
      return
    }

    setIsSubmitting(true)
    try {
      await updateProfile(firebaseUser, {
        displayName: data.username,
        photoURL: avatar && (await uploadAvatar(firebaseUser, avatar.blob)),
      })

      // Update the auth store with new user info
      setUser(firebaseUser)
      setAvatar(undefined)

      toast.success('Profile updated successfully')
    } catch {
      toast.error('Failed to update profile')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className='space-y-8'>
        <div className='grid gap-2'>
          <Label>Avatar</Label>
          <AvatarUpload
            value={avatar?.url ?? user?.avatar}
            onSelect={selectAvatar}
            uploading={isSubmitting && avatar !== undefined}
            fallback={user?.name || 'U'}
          />
          <p className='text-sm text-muted-foreground'>
            Click to choose a picture. &quot;Update profile&quot; saves it, also
            for the game.
          </p>
        </div>
        <FormField
          control={form.control}
          name='username'
          render={({ field }) => (
            <FormItem>
              <FormLabel>Username</FormLabel>
              <FormControl>
                <Input placeholder='Your display name' {...field} />
              </FormControl>
              <FormDescription>
                This is your public display name. It can be your real name or a
                pseudonym.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type='submit' disabled={isSubmitting}>
          {isSubmitting ? 'Updating...' : 'Update profile'}
        </Button>
      </form>
    </Form>
  )
}
