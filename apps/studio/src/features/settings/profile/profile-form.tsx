import * as React from 'react'
import { z } from 'zod'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { auth } from '@/firebase'
import { updateProfile } from 'firebase/auth'
import { toast } from 'sonner'
import { useAuthStore } from '@/stores/auth-store'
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

const profileFormSchema = z.object({
  avatar: z.string().optional(),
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

  const form = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: {
      avatar: user?.avatar || '',
      username: user?.name || '',
    },
    mode: 'onChange',
  })

  // Update form when user data changes
  React.useEffect(() => {
    if (user) {
      form.reset({
        avatar: user.avatar || '',
        username: user.name || '',
      })
    }
  }, [user, form])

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
        photoURL: data.avatar || undefined,
      })

      // Update the auth store with new user info
      setUser(firebaseUser)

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
        <FormField
          control={form.control}
          name='avatar'
          render={({ field }) => (
            <FormItem>
              <FormLabel>Avatar</FormLabel>
              <FormControl>
                <AvatarUpload
                  value={field.value}
                  onChange={field.onChange}
                  storagePath='avatars'
                  fallback={user?.name || 'U'}
                />
              </FormControl>
              <FormDescription>
                Click to upload a new avatar. Recommended size is 256x256
                pixels.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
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
