import type { Message } from './model.ts';

/** What this browser keeps of a conversation about one draft. */
export interface Conversation {
  /** Without the pictures. Calls of tools at the end without their results have begun, and nobody heard how they ended. */
  messages: Message[];
  /** What the player said while a step was still going on. */
  waiting: Message[];
  /** The AI goes on by itself when the player soon comes back. */
  working: boolean;
  /** When anything here last changed. */
  changedAt: number;
}

export const NEW_CONVERSATION: Conversation = { messages: [], waiting: [], working: false, changedAt: 0 };

const STORE = 'conversations';

async function use<Result>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<Result>): Promise<Result> {
  const opening = indexedDB.open('anify-create', 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = act(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export const readConversation = (uid: string, draftId: string): Promise<Conversation | undefined> => use('readonly', (store) => store.get([uid, draftId]));
export const storeConversation = (uid: string, draftId: string, conversation: Conversation) => use('readwrite', (store) => store.put(conversation, [uid, draftId]));
export const forgetConversation = (uid: string, draftId: string) => use('readwrite', (store) => store.delete([uid, draftId]));
