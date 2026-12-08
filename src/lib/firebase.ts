import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDocFromServer,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { TranscriptDoc, UserPreferences } from '../types/transcript';

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);

let dbInstance: Firestore;
try {
  dbInstance = initializeFirestore(
    app,
    {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  dbInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}

export const db = dbInstance;
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export async function signInWithGoogle(): Promise<User> {
  const credential = await signInWithPopup(auth, googleProvider);
  return credential.user;
}

export async function signOutUser(): Promise<void> {
  await firebaseSignOut(auth);
}

// Enforce firebase-blueprint.json schema & volumetric limits prior to writes
export function sanitizeId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned.length > 0 ? cleaned : `doc_${Date.now()}`;
}

export function sanitizeTranscriptPayload(input: TranscriptDoc, ownerId: string) {
  const safeId = sanitizeId(input.id);
  const safeOwnerId = sanitizeId(ownerId);
  const safeTitle = (input.title || 'Untitled Dictation').trim().slice(0, 200) || 'Untitled Dictation';
  const safeContent = (input.content || '').slice(0, 200000);
  const safeSummary = (input.summary || '').slice(0, 15000);
  const safeTranslatedContent = (input.translatedContent || '').slice(0, 200000);
  const safeTranslatedLanguage = (input.translatedLanguage || '').slice(0, 20);
  const safeLanguage = (input.language || 'auto').slice(0, 20);
  const validEngines = ['whisper-local', 'gemini-live', 'gemini-file', 'browser-speech', 'manual'] as const;
  const safeEngine = validEngines.includes(input.engine) ? input.engine : 'manual';
  const safeFolder = (input.folder || 'General').trim().slice(0, 60) || 'General';
  const safeWordCount = Math.max(0, Math.min(500000, Math.floor(input.wordCount || 0)));
  const safeDurationSeconds = Math.max(0, Math.min(86400, Math.floor(input.durationSeconds || 0)));
  const safeClientUpdatedAt = Math.max(0, Math.floor(input.clientUpdatedAt || Date.now()));

  return {
    id: safeId,
    ownerId: safeOwnerId,
    title: safeTitle,
    content: safeContent,
    summary: safeSummary,
    translatedContent: safeTranslatedContent,
    translatedLanguage: safeTranslatedLanguage,
    language: safeLanguage.length >= 2 ? safeLanguage : 'auto',
    engine: safeEngine,
    folder: safeFolder,
    wordCount: safeWordCount,
    durationSeconds: safeDurationSeconds,
    isPinned: Boolean(input.isPinned),
    clientUpdatedAt: safeClientUpdatedAt,
  };
}

export function sanitizeUserProfilePayload(prefs: UserPreferences): UserPreferences {
  const safeUid = sanitizeId(prefs.uid);
  const safeName = (prefs.displayName || 'Studio User').trim().slice(0, 100) || 'Studio User';
  const safeEmail = (prefs.email || 'user@example.com').trim().slice(0, 256);
  const safeLang = (prefs.preferredLanguage || 'auto').slice(0, 20);
  const safeEngine: 'gemini-live' | 'browser-speech' =
    prefs.preferredEngine === 'browser-speech' ? 'browser-speech' : 'gemini-live';

  return {
    uid: safeUid,
    displayName: safeName,
    email: safeEmail.length >= 3 ? safeEmail : 'user@example.com',
    preferredLanguage: safeLang.length >= 2 ? safeLang : 'auto',
    preferredEngine: safeEngine,
  };
}
