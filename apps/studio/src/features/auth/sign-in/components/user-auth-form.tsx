import { useRef, useState } from 'react'
import { z } from 'zod'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate } from '@tanstack/react-router'
import { auth, appleProvider, googleProvider } from '@/firebase'
import {
  type ConfirmationResult,
  RecaptchaVerifier,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
} from 'firebase/auth'
import { Loader2, LogIn, Phone } from 'lucide-react'
import { toast } from 'sonner'
import { IconApple, IconGoogle } from '@/assets/brand-icons'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { PasswordInput } from '@/components/password-input'

const formSchema = z.object({
  email: z.email({
    error: (iss) => (iss.input === '' ? 'Please enter your email' : undefined),
  }),
  password: z
    .string()
    .min(1, 'Please enter your password')
    .min(7, 'Password must be at least 7 characters long'),
})

interface UserAuthFormProps extends React.HTMLAttributes<HTMLFormElement> {
  redirectTo?: string
}

export function UserAuthForm({
  className,
  redirectTo,
  ...props
}: UserAuthFormProps) {
  const [isLoading, setIsLoading] = useState(false)
  const navigate = useNavigate()

  // Phone auth state
  const [showPhoneModal, setShowPhoneModal] = useState(false)
  const [phoneNumber, setPhoneNumber] = useState('')
  const [verificationCode, setVerificationCode] = useState('')
  const [confirmationResult, setConfirmationResult] =
    useState<ConfirmationResult | null>(null)
  const [isCodeSent, setIsCodeSent] = useState(false)
  const [phoneError, setPhoneError] = useState<string | null>(null)
  const recaptchaContainerRef = useRef<HTMLDivElement>(null)
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null)

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  })

  // Email + password sign in
  async function onSubmit(data: z.infer<typeof formSchema>) {
    setIsLoading(true)

    try {
      const credential = await signInWithEmailAndPassword(
        auth,
        data.email.trim(),
        data.password.trim()
      )
      const { user } = credential

      if (!user.emailVerified) {
        await signOut(auth).catch(() => undefined)
        toast.error('Please verify your email before signing in.')
        return
      }

      toast.success(`Welcome back, ${data.email}!`)
      const targetPath = redirectTo || '/'
      navigate({ to: targetPath, replace: true })
    } catch (err: unknown) {
      const error = err as { code?: string }
      let message = 'Login failed. Please check your email and password.'

      if (error?.code === 'auth/user-not-found') {
        message = 'No account found with this email.'
      } else if (error?.code === 'auth/wrong-password') {
        message = 'Incorrect password. Please try again.'
      } else if (error?.code === 'auth/too-many-requests') {
        message = 'Too many attempts. Please try again later.'
      } else if (error?.code === 'auth/invalid-credential') {
        message = 'Invalid credentials. Please check your email and password.'
      }

      toast.error(message)
    } finally {
      setIsLoading(false)
    }
  }

  // Google sign in
  async function handleGoogleSignIn() {
    setIsLoading(true)

    try {
      await signInWithPopup(auth, googleProvider)
      toast.success('Google sign-in successful!')
      const targetPath = redirectTo || '/'
      navigate({ to: targetPath, replace: true })
    } catch (err: unknown) {
      const error = err as { code?: string }
      if (error?.code === 'auth/popup-closed-by-user') {
        toast.info('Sign-in cancelled.')
      } else {
        toast.error('Google sign-in failed. Please try again.')
      }
    } finally {
      setIsLoading(false)
    }
  }

  // Apple sign in
  async function handleAppleSignIn() {
    setIsLoading(true)

    try {
      await signInWithPopup(auth, appleProvider)
      toast.success('Apple sign-in successful!')
      const targetPath = redirectTo || '/'
      navigate({ to: targetPath, replace: true })
    } catch (err: unknown) {
      const error = err as { code?: string }
      if (error?.code === 'auth/popup-closed-by-user') {
        toast.info('Sign-in cancelled.')
      } else {
        toast.error('Apple sign-in failed. Please try again.')
      }
    } finally {
      setIsLoading(false)
    }
  }

  // Open phone sign-in modal
  function handlePhoneSignInClick() {
    setPhoneError(null)
    setPhoneNumber('')
    setVerificationCode('')
    setIsCodeSent(false)
    setConfirmationResult(null)
    setShowPhoneModal(true)
  }

  // Send verification code
  async function handleSendCode() {
    setPhoneError(null)

    const trimmedPhone = phoneNumber.trim()

    if (!trimmedPhone) {
      setPhoneError('Please enter your phone number.')
      return
    }

    const formattedPhone = trimmedPhone.startsWith('+')
      ? trimmedPhone
      : `+${trimmedPhone}`

    try {
      setIsLoading(true)

      if (!recaptchaVerifierRef.current && recaptchaContainerRef.current) {
        recaptchaVerifierRef.current = new RecaptchaVerifier(
          auth,
          recaptchaContainerRef.current,
          {
            size: 'invisible',
          }
        )
      }

      const result = await signInWithPhoneNumber(
        auth,
        formattedPhone,
        recaptchaVerifierRef.current!
      )

      setConfirmationResult(result)
      setIsCodeSent(true)
      toast.success(`Verification code sent to ${formattedPhone}`)
    } catch (err: unknown) {
      const error = err as { code?: string }
      let message = 'Failed to send verification code.'

      if (error?.code === 'auth/invalid-phone-number') {
        message =
          'Invalid phone number format. Please use +[country code][number].'
      } else if (error?.code === 'auth/too-many-requests') {
        message = 'Too many requests. Please try again later.'
      }

      setPhoneError(message)
      recaptchaVerifierRef.current = null
    } finally {
      setIsLoading(false)
    }
  }

  // Verify code and sign in
  async function handleVerifyCode() {
    setPhoneError(null)

    if (!verificationCode.trim()) {
      setPhoneError('Please enter the verification code.')
      return
    }

    if (!confirmationResult) {
      setPhoneError('Please send verification code first.')
      return
    }

    try {
      setIsLoading(true)

      await confirmationResult.confirm(verificationCode.trim())

      toast.success('Phone sign-in successful!')
      setShowPhoneModal(false)
      const targetPath = redirectTo || '/'
      navigate({ to: targetPath, replace: true })
    } catch (err: unknown) {
      const error = err as { code?: string }
      let message = 'Invalid verification code.'

      if (error?.code === 'auth/invalid-verification-code') {
        message = 'Invalid verification code. Please try again.'
      } else if (error?.code === 'auth/code-expired') {
        message = 'Verification code expired. Please request a new one.'
      }

      setPhoneError(message)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <>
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
              <FormItem className='relative'>
                <FormLabel>Password</FormLabel>
                <FormControl>
                  <PasswordInput placeholder='********' {...field} />
                </FormControl>
                <FormMessage />
                <Link
                  to='/forgot-password'
                  className='absolute end-0 -top-0.5 text-sm font-medium text-muted-foreground hover:opacity-75'
                >
                  Forgot password?
                </Link>
              </FormItem>
            )}
          />
          <Button className='mt-2' disabled={isLoading}>
            {isLoading ? <Loader2 className='animate-spin' /> : <LogIn />}
            Sign in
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

          <div className='grid grid-cols-3 gap-2'>
            <Button
              variant='outline'
              type='button'
              disabled={isLoading}
              onClick={handleGoogleSignIn}
            >
              <IconGoogle className='h-4 w-4' /> Google
            </Button>
            <Button
              variant='outline'
              type='button'
              disabled={isLoading}
              onClick={handleAppleSignIn}
            >
              <IconApple className='h-4 w-4' /> Apple
            </Button>
            <Button
              variant='outline'
              type='button'
              disabled={isLoading}
              onClick={handlePhoneSignInClick}
            >
              <Phone className='h-4 w-4' /> Phone
            </Button>
          </div>
        </form>
      </Form>

      {/* Phone sign-in dialog */}
      <Dialog open={showPhoneModal} onOpenChange={setShowPhoneModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {isCodeSent ? 'Enter Verification Code' : 'Phone Sign In'}
            </DialogTitle>
            <DialogDescription>
              {isCodeSent
                ? 'Enter the 6-digit code sent to your phone.'
                : 'Enter your phone number with country code.'}
            </DialogDescription>
          </DialogHeader>

          <div className='grid gap-4 py-4'>
            {!isCodeSent ? (
              <>
                <Input
                  type='tel'
                  placeholder='+1 234 567 8900'
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                />
                <p className='text-sm text-muted-foreground'>
                  Include country code (e.g., +1 for US, +86 for China)
                </p>
              </>
            ) : (
              <Input
                type='text'
                placeholder='Enter 6-digit code'
                maxLength={6}
                value={verificationCode}
                onChange={(e) => setVerificationCode(e.target.value)}
              />
            )}

            {phoneError && (
              <p className='text-sm text-destructive'>{phoneError}</p>
            )}

            <div className='flex justify-end gap-2'>
              <Button
                variant='outline'
                onClick={() => setShowPhoneModal(false)}
                disabled={isLoading}
              >
                Cancel
              </Button>
              {!isCodeSent ? (
                <Button onClick={handleSendCode} disabled={isLoading}>
                  {isLoading ? <Loader2 className='mr-2 animate-spin' /> : null}
                  Send Code
                </Button>
              ) : (
                <Button onClick={handleVerifyCode} disabled={isLoading}>
                  {isLoading ? <Loader2 className='mr-2 animate-spin' /> : null}
                  Verify
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* reCAPTCHA container (invisible) */}
      <div id='recaptcha-container' ref={recaptchaContainerRef} />
    </>
  )
}
