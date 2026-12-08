import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { OfflineAudioQueueItem, TranscriptDoc } from '../types/transcript';

interface VerveNoteDB extends DBSchema {
  localTranscripts: {
    key: string;
    value: TranscriptDoc;
    indexes: { 'by-updated': number };
  };
  audioQueue: {
    key: string;
    value: OfflineAudioQueueItem;
    indexes: { 'by-created': number };
  };
}

let dbPromise: Promise<IDBPDatabase<VerveNoteDB>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<VerveNoteDB>('vervenote-offline-db', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('localTranscripts')) {
          const store = db.createObjectStore('localTranscripts', { keyPath: 'id' });
          store.createIndex('by-updated', 'clientUpdatedAt');
        }
        if (!db.objectStoreNames.contains('audioQueue')) {
          const queue = db.createObjectStore('audioQueue', { keyPath: 'id' });
          queue.createIndex('by-created', 'createdAt');
        }
      },
    });
  }
  return dbPromise;
}

export async function getLocalTranscripts(): Promise<TranscriptDoc[]> {
  const db = await getDb();
  const items = await db.getAllFromIndex('localTranscripts', 'by-updated');
  return items.sort((a, b) => b.clientUpdatedAt - a.clientUpdatedAt);
}

export async function saveLocalTranscript(doc: TranscriptDoc): Promise<void> {
  const db = await getDb();
  await db.put('localTranscripts', doc);
}

export async function deleteLocalTranscript(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('localTranscripts', id);
}

export async function clearLocalTranscripts(): Promise<void> {
  const db = await getDb();
  await db.clear('localTranscripts');
}

export async function getAudioQueue(): Promise<OfflineAudioQueueItem[]> {
  const db = await getDb();
  const items = await db.getAllFromIndex('audioQueue', 'by-created');
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function enqueueAudioClip(item: OfflineAudioQueueItem): Promise<void> {
  const db = await getDb();
  await db.put('audioQueue', item);
}

export async function updateAudioQueueItem(item: OfflineAudioQueueItem): Promise<void> {
  const db = await getDb();
  await db.put('audioQueue', item);
}

export async function deleteAudioQueueItem(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('audioQueue', id);
}
