import type { Message } from './model.ts';

/** What this browser keeps of a conversation about one draft. */
export interface Conversation {
  /** Every finished step, without its pictures. */
  messages: Message[];
  /** What the player said while a step was still going on. */
  waiting: Message[];
  /** The AI goes on by itself when the player comes back. */
  working: boolean;
  /** Code went to the room, and the messages do not hold its result. */
  unsure: boolean;
}

export const NEW_CONVERSATION: Conversation = { messages: [], waiting: [], working: false, unsure: false };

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
