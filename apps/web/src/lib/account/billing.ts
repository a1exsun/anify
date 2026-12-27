// Firestore I/O for the Stripe extension (firestore-stripe-payments). The client only reads the
// plan catalog and its own subscription, and creates checkout sessions; quota is granted server-side.
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getFirestore,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';

import { auth } from '@/firebase';

import {
  buildCheckoutSession,
  listBillingPlans,
  type BillingConfig,
  type BillingPlan,
} from './billing-plans';

const firestore = getFirestore(auth.app);
// `node --run dev` of the repository has no Firestore, and so no plans. A build drops this.
const withoutFirestore = import.meta.env.DEV && Boolean(import.meta.env.VITE_AUTH_EMULATOR);

export interface ActiveSubscription {
  cancelAtPeriodEnd: boolean;
  id: string;
  priceIds: string[];
  status: string;
}

interface SubscriptionDocument {
  cancel_at_period_end?: boolean;
  items?: Array<{ price?: { id?: string } }>;
  status: string;
}

export async function loadBillingPlans(): Promise<BillingPlan[]> {
  if (withoutFirestore) return [];
  const snapshot = await getDoc(doc(firestore, 'billing', 'config'));

  return listBillingPlans(snapshot.data() as BillingConfig | undefined);
}

/** Creates the checkout session document and resolves with the Stripe URL the extension writes back. */
export async function createCheckoutUrl(uid: string, plan: BillingPlan, accountUrl: string): Promise<string> {
  const sessionRef = await addDoc(
    collection(firestore, 'customers', uid, 'checkout_sessions'),
    buildCheckoutSession(plan, accountUrl),
  );

  return await new Promise<string>((resolve, reject) => {
    const unsubscribe = onSnapshot(sessionRef, (snapshot) => {
      const data = snapshot.data() as { error?: { message?: string }; url?: string } | undefined;

      if (data?.error) {
        unsubscribe();
        reject(new Error(data.error.message ?? 'Checkout could not be started.'));
      } else if (data?.url) {
        unsubscribe();
        resolve(data.url);
      }
    }, (error) => {
      unsubscribe();
      reject(error);
    });
  });
}

export function observeActiveSubscription(
  uid: string,
  onChange: (subscription: ActiveSubscription | null) => void,
  onError: (error: Error) => void,
): () => void {
  if (withoutFirestore) return () => {};
  const activeSubscriptions = query(
    collection(firestore, 'customers', uid, 'subscriptions'),
    where('status', 'in', ['trialing', 'active', 'past_due']),
  );

  return onSnapshot(activeSubscriptions, (snapshot) => {
    const first = snapshot.docs[0];
    const data = first?.data() as SubscriptionDocument | undefined;

    onChange(first && data ? {
      cancelAtPeriodEnd: data.cancel_at_period_end === true,
      id: first.id,
      priceIds: (data.items ?? []).flatMap((item) => (item.price?.id ? [item.price.id] : [])),
      status: data.status,
    } : null);
  }, onError);
}
