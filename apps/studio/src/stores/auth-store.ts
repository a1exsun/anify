import { auth } from '@/firebase'
import type { User } from 'firebase/auth'
import { create } from 'zustand'

interface UserInfo {
  uid: string
  name: string
  email: string
  avatar: string
}

interface AuthState {
  user: UserInfo | null
  setUser: (user: User | null) => void
  auth: {
    reset: () => void
  }
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

export const useAuthStore = create<AuthState>()((set) => ({
  user: null,
  setUser: (firebaseUser: User | null) => {
    if (!firebaseUser) {
      set({ user: null })
      return
    }
    set({
      user: {
        uid: firebaseUser.uid,
        name:
          firebaseUser.displayName ||
          firebaseUser.email?.split('@')[0] ||
          'User',
        email: firebaseUser.email || '',
        avatar: firebaseUser.photoURL || '/avatars/default.png',
      },
    })
  },
  auth: {
    reset: () => {
      auth.signOut()
      set({ user: null })
    },
  },
}))

// Helper to get initials for avatar fallback
export { getInitials }
