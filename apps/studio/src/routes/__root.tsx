import * as React from 'react'
import {
  createRootRoute,
  Outlet,
  useLocation,
  useNavigate,
} from '@tanstack/react-router'
import { auth } from '@/firebase'
import { onAuthStateChanged } from 'firebase/auth'
import { useAuthStore } from '@/stores/auth-store'
import { safeRedirect } from '@/lib/safe-redirect'
import { Toaster } from '@/components/ui/sonner'
import { NavigationProgress } from '@/components/navigation-progress'
import { GeneralError } from '@/features/errors/general-error'
import { NotFoundError } from '@/features/errors/not-found-error'

export const Route = createRootRoute({
  component: RootComponent,
  notFoundComponent: NotFoundError,
  errorComponent: GeneralError,
})

function RootComponent() {
  const navigate = useNavigate()
  const location = useLocation()
  const setUser = useAuthStore((state) => state.setUser)
  const [isAuthenticated, setIsAuthenticated] = React.useState<boolean | null>(
    null
  )

  React.useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setIsAuthenticated(!!user)
      setUser(user)
    })
    return () => unsubscribe()
  }, [setUser])

  React.useEffect(() => {
    if (isAuthenticated === null) return

    const publicPaths = ['/sign-in', '/sign-up', '/forgot-password']
    const isPublic = publicPaths.some(
      (path) =>
        location.pathname === path || location.pathname.startsWith(`${path}/`)
    )
    // Signing up or in briefly holds an unverified account, which the API refuses.
    const hasAuthenticatedUser = Boolean(auth.currentUser?.emailVerified)

    if (hasAuthenticatedUser && isPublic) {
      const { redirect } = location.search as { redirect?: unknown }
      navigate({ href: safeRedirect(redirect), replace: true })
    } else if (!hasAuthenticatedUser && !isPublic) {
      navigate({
        to: '/sign-in',
        search: { redirect: location.href },
        replace: true,
      })
    }
  }, [isAuthenticated, location, navigate])

  if (isAuthenticated === null) {
    return (
      <div className='flex h-screen items-center justify-center'>
        <p>Loading...</p>
      </div>
    )
  }

  return (
    <>
      <NavigationProgress />
      <Outlet />
      <Toaster duration={5000} />
    </>
  )
}
