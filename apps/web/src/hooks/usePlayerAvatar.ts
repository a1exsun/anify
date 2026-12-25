import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/firebase';

export function usePlayerAvatar() {
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    () => auth.currentUser?.photoURL ?? null,
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAvatarUrl(user?.photoURL ?? null);
    });
    return unsubscribe;
  }, []);

  return avatarUrl;
}
