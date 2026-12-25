import { StrictMode } from 'react'
import ReactDOM from 'react-dom/client'
import {
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query'
import { RouterProvider, createRouter } from '@tanstack/react-router'
import { auth } from '@/firebase'
import { toast } from 'sonner'
import { StudioApiError } from './api/studio-api'
import { DirectionProvider } from './context/direction-provider'
import { FontProvider } from './context/font-provider'
import { ThemeProvider } from './context/theme-provider'
import { initSentry } from './lib/observability/sentry'
// Generated Routes
import { routeTree } from './routeTree.gen'
// Styles
import './styles/index.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Once, and never for a request that the API refused.
      retry: (failureCount, error) =>
        failureCount < 1 &&
        !(error instanceof StudioApiError && error.status < 500),
      refetchOnWindowFocus: import.meta.env.PROD,
      staleTime: 10 * 1000, // 10s
    },
  },
  queryCache: new QueryCache({
    // The API no longer accepts the account. Without one, the root route leads to the sign-in page and back.
    onError: (error) => {
      if (
        error instanceof StudioApiError &&
        error.status === 401 &&
        auth.currentUser
      ) {
        toast.error('Your session has expired. Sign in again.', {
          id: 'session-expired',
        })
        void auth.signOut()
      }
    },
  }),
})

initSentry()

// Create a new router instance
const router = createRouter({
  routeTree,
  context: { queryClient },
  // The page of the root route, also for an unknown address below another page.
  notFoundMode: 'root',
  defaultPreload: 'intent',
  defaultPreloadStaleTime: 0,
})

// Register the router instance for type safety
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

// Render the app
const rootElement = document.getElementById('root')!
if (!rootElement.innerHTML) {
  const root = ReactDOM.createRoot(rootElement)
  root.render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <FontProvider>
            <DirectionProvider>
              <RouterProvider router={router} />
            </DirectionProvider>
          </FontProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </StrictMode>
  )
}
