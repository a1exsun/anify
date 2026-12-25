import { useState } from 'react'
import { z } from 'zod'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useNavigate } from '@tanstack/react-router'
import { auth, appleProvider, googleProvider } from '@/firebase'
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithPopup,
  signOut,
} from 'firebase/auth'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { IconApple, IconGoogle } from '@/assets/brand-icons'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/password-input'

const formSchema = z
  .object({
    email: z.email({
      error: (iss) =>
        iss.input === '' ? 'Please enter your email' : undefined,
    }),
    password: z
      .string()
      .min(1, 'Please enter your password')
      .min(7, 'Password must be at least 7 characters long'),
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords don't match.",
    path: ['confirmPassword'],
  })

export function SignUpForm({
  className,
  ...props
}: React.HTMLAttributes<HTMLFormElement>) {
  const [isLoading, setIsLoading] = useState(false)
  const navigate = useNavigate()

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      email: '',
      password: '',
      confirmPassword: '',
    },
  })

  async function onSubmit(data: z.infer<typeof formSchema>) {
    setIsLoading(true)

    try {
      const cred = await createUserWithEmailAndPassword(
        auth,
        data.email.trim(),
        data.password.trim()
      )
      try {
        await sendEmailVerification(cred.user)
      } finally {
        await signOut(auth)
      }

      toast.success(
        `Verification email has been sent to ${data.email}. Please verify your email before signing in.`
      )
      navigate({ to: '/sign-in' })
    } catch (err: unknown) {
      const error = err as { code?: string }
      let message = 'Failed to create account or send verification email.'

      if (error?.code === 'auth/email-already-in-use') {
        message = 'This email is already in use.'
      } else if (error?.code === 'auth/invalid-email') {
        message = 'Invalid email address.'
      } else if (error?.code === 'auth/weak-password') {
        message = 'Password should be at least 6 characters.'
      }

      toast.error(message)
    } finally {
      setIsLoading(false)
    }
  }

  // Google sign up
  async function handleGoogleSignUp() {
    setIsLoading(true)

    try {
      await signInWithPopup(auth, googleProvider)
      toast.success('Account created successfully!')
      navigate({ to: '/', replace: true })
    } catch (err: unknown) {
      const error = err as { code?: string }
      if (error?.code === 'auth/popup-closed-by-user') {
        toast.info('Sign-up cancelled.')
      } else {
        toast.error('Google sign-up failed. Please try again.')
      }
    } finally {
      setIsLoading(false)
    }
  }

  // Apple sign up
  async function handleAppleSignUp() {
    setIsLoading(true)

    try {
      await signInWithPopup(auth, appleProvider)
      toast.success('Account created successfully!')
      navigate({ to: '/', replace: true })
    } catch (err: unknown) {
      const error = err as { code?: string }
      if (error?.code === 'auth/popup-closed-by-user') {
        toast.info('Sign-up cancelled.')
      } else {
        toast.error('Apple sign-up failed. Please try again.')
      }
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className={cn('grid gap-3', className)}
        {...props}
      >
        <FormField
          control={form.control}
          name='email'
          render={({ field }) => (
            <FormItem>
              <FormLabel>Email</FormLabel>
              <FormControl>
                <Input placeholder='name@example.com' {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name='password'
          render={({ field }) => (
            <FormItem>
              <FormLabel>Password</FormLabel>
              <FormControl>
                <PasswordInput placeholder='********' {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name='confirmPassword'
          render={({ field }) => (
            <FormItem>
              <FormLabel>Confirm Password</FormLabel>
              <FormControl>
                <PasswordInput placeholder='********' {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button className='mt-2' disabled={isLoading}>
          {isLoading ? <Loader2 className='animate-spin' /> : null}
          Create Account
        </Button>

        <div className='relative my-2'>
          <div className='absolute inset-0 flex items-center'>
            <span className='w-full border-t' />
          </div>
          <div className='relative flex justify-center text-xs uppercase'>
            <span className='bg-background px-2 text-muted-foreground'>
              Or continue with
            </span>
          </div>
        </div>

        <div className='grid grid-cols-2 gap-2'>
          <Button
            variant='outline'
            className='w-full'
            type='button'
            disabled={isLoading}
            onClick={handleGoogleSignUp}
          >
            <IconGoogle className='h-4 w-4' /> Google
          </Button>
          <Button
            variant='outline'
            className='w-full'
            type='button'
            disabled={isLoading}
            onClick={handleAppleSignUp}
          >
            <IconApple className='h-4 w-4' /> Apple
          </Button>
        </div>
      </form>
    </Form>
  )
}
