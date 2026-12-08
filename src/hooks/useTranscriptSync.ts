import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  sanitizeId,
  sanitizeTranscriptPayload,
  sanitizeUserProfilePayload,
} from '../lib/firebase';
import {
  clearLocalTranscripts,
  deleteLocalTranscript,
  getLocalTranscripts,
  saveLocalTranscript,
} from '../lib/offlineStore';
import { countWords } from '../lib/languages';
import type { TranscriptDoc, TranscriptionEngine, UserPreferences } from '../types/transcript';

export function useTranscriptSync() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [transcripts, setTranscripts] = useState<TranscriptDoc[]>([]);
  const transcriptsRef = useRef<TranscriptDoc[]>([]);
  transcriptsRef.current = transcripts;
  const [loading, setLoading] = useState(true);
  const [hasPendingCloudWrites, setHasPendingCloudWrites] = useState(false);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);

  const commitFirestoreWrite = useCallback(
    async (op: Promise<void>, opType: OperationType, path: string): Promise<void> => {
      const guarded = op.catch((error) => {
        handleFirestoreError(error, opType, path);
      });
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        void guarded;
        return;
      }
      await guarded;
    },
    []
  );

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Load/migrate local transcripts and attach Firestore listener when authenticated
  useEffect(() => {
    if (!authReady) return;

    if (!user) {
      setLoading(true);
      setPreferences(null);
      setHasPendingCloudWrites(false);
      getLocalTranscripts()
        .then((localDocs) => {
          setTranscripts(localDocs.map((d) => ({ ...d, isLocalOnly: true })));
        })
        .catch((err) => console.error('Failed loading local transcripts:', err))
        .finally(() => setLoading(false));
      return;
    }

    let cancelled = false;
    setLoading(true);

    // Sync user profile preferences
    const userRef = doc(db, 'users', sanitizeId(user.uid));
    (async () => {
      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const initialPrefs = sanitizeUserProfilePayload({
            uid: user.uid,
            displayName: user.displayName || user.email?.split('@')[0] || 'Studio User',
            email: user.email || 'user@example.com',
            preferredLanguage: 'auto',
            preferredEngine: 'gemini-live',
          });
          await setDoc(userRef, {
            ...initialPrefs,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          if (!cancelled) setPreferences(initialPrefs);
        } else {
          const data = snap.data();
          if (!cancelled) {
            setPreferences({
              uid: String(data.uid || user.uid),
              displayName: String(data.displayName || 'Studio User'),
              email: String(data.email || user.email || ''),
              preferredLanguage: String(data.preferredLanguage || 'auto'),
              preferredEngine:
                data.preferredEngine === 'browser-speech' ? 'browser-speech' : 'gemini-live',
            });
          }
        }
      } catch (err) {
        console.error('Error initializing user profile:', err);
      }

      // Migrate any offline local drafts created before sign-in into cloud
      try {
        const localDrafts = await getLocalTranscripts();
        if (localDrafts.length > 0) {
          for (const draft of localDrafts) {
            const safePayload = sanitizeTranscriptPayload(draft, user.uid);
            const docPath = `transcripts/${safePayload.id}`;
            try {
              await setDoc(doc(db, 'transcripts', safePayload.id), {
                ...safePayload,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } catch (err) {
              handleFirestoreError(err, OperationType.CREATE, docPath);
            }
          }
          await clearLocalTranscripts();
        }
      } catch (err) {
        console.error('Local transcript migration error:', err);
      }
    })();

    const q = query(
      collection(db, 'transcripts'),
      where('ownerId', '==', sanitizeId(user.uid))
    );

    const unsubscribe = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        if (cancelled) return;
        const docs: TranscriptDoc[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: String(data.id || d.id),
            ownerId: String(data.ownerId || user.uid),
            title: String(data.title || 'Untitled Dictation'),
            content: String(data.content || ''),
            summary: String(data.summary || ''),
            translatedContent: String(data.translatedContent || ''),
            translatedLanguage: String(data.translatedLanguage || ''),
            language: String(data.language || 'auto'),
            engine: (data.engine as TranscriptionEngine) || 'manual',
            folder: String(data.folder || 'General'),
            wordCount: Number(data.wordCount || 0),
            durationSeconds: Number(data.durationSeconds || 0),
            isPinned: Boolean(data.isPinned),
            clientUpdatedAt: Number(data.clientUpdatedAt || 0),
            pendingSync: d.metadata.hasPendingWrites,
            fromCache: d.metadata.fromCache,
            isLocalOnly: false,
          };
        });

        docs.sort((a, b) => {
          if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
          return b.clientUpdatedAt - a.clientUpdatedAt;
        });

        setHasPendingCloudWrites(snapshot.metadata.hasPendingWrites);
        setTranscripts(docs);
        setLoading(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'transcripts');
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [authReady, user]);

  const createTranscript = useCallback(
    async (partial?: Partial<TranscriptDoc>): Promise<TranscriptDoc> => {
      const id = sanitizeId(
        partial?.id || `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
      );
      const now = Date.now();
      const content = partial?.content ?? '';
      const baseDoc: TranscriptDoc = {
        id,
        ownerId: user?.uid || 'local',
        title: partial?.title || 'Untitled Dictation',
        content,
        summary: partial?.summary || '',
        translatedContent: partial?.translatedContent || '',
        translatedLanguage: partial?.translatedLanguage || '',
        language: partial?.language || preferences?.preferredLanguage || 'auto',
        engine: partial?.engine || 'manual',
        folder: partial?.folder || 'General',
        wordCount: countWords(content),
        durationSeconds: partial?.durationSeconds || 0,
        isPinned: partial?.isPinned || false,
        clientUpdatedAt: now,
        isLocalOnly: !user,
      };

      if (!user) {
        await saveLocalTranscript(baseDoc);
        transcriptsRef.current = [baseDoc, ...transcriptsRef.current];
        setTranscripts((prev) => [baseDoc, ...prev]);
        return baseDoc;
      }

      const payload = sanitizeTranscriptPayload(baseDoc, user.uid);
      const createdDoc: TranscriptDoc = { ...payload, pendingSync: true, isLocalOnly: false };
      transcriptsRef.current = [createdDoc, ...transcriptsRef.current];
      const docPath = `transcripts/${payload.id}`;
      await commitFirestoreWrite(
        setDoc(doc(db, 'transcripts', payload.id), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        OperationType.CREATE,
        docPath
      );

      return createdDoc;
    },
    [user, preferences, commitFirestoreWrite]
  );

  const updateTranscript = useCallback(
    async (id: string, patch: Partial<TranscriptDoc>): Promise<void> => {
      const existing = transcriptsRef.current.find((t) => t.id === id);
      if (!existing) return;

      const merged: TranscriptDoc = {
        ...existing,
        ...patch,
        wordCount:
          patch.content !== undefined ? countWords(patch.content) : existing.wordCount,
        clientUpdatedAt: Date.now(),
      };

      if (!user) {
        const localDoc = { ...merged, isLocalOnly: true };
        await saveLocalTranscript(localDoc);
        transcriptsRef.current = transcriptsRef.current
          .map((t) => (t.id === id ? localDoc : t))
          .sort((a, b) => {
            if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
            return b.clientUpdatedAt - a.clientUpdatedAt;
          });
        setTranscripts((prev) =>
          prev
            .map((t) => (t.id === id ? localDoc : t))
            .sort((a, b) => {
              if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
              return b.clientUpdatedAt - a.clientUpdatedAt;
            })
        );
        return;
      }

      const payload = sanitizeTranscriptPayload(merged, user.uid);
      transcriptsRef.current = transcriptsRef.current.map((t) =>
        t.id === id ? { ...t, ...payload, pendingSync: true } : t
      );
      const docPath = `transcripts/${payload.id}`;
      await commitFirestoreWrite(
        updateDoc(doc(db, 'transcripts', payload.id), {
          title: payload.title,
          content: payload.content,
          summary: payload.summary,
          translatedContent: payload.translatedContent,
          translatedLanguage: payload.translatedLanguage,
          language: payload.language,
          engine: payload.engine,
          folder: payload.folder,
          wordCount: payload.wordCount,
          durationSeconds: payload.durationSeconds,
          isPinned: payload.isPinned,
          clientUpdatedAt: payload.clientUpdatedAt,
          updatedAt: serverTimestamp(),
        }),
        OperationType.UPDATE,
        docPath
      );
    },
    [user, commitFirestoreWrite]
  );

  const removeTranscript = useCallback(
    async (id: string): Promise<void> => {
      if (!user) {
        await deleteLocalTranscript(id);
        setTranscripts((prev) => prev.filter((t) => t.id !== id));
        return;
      }

      const safeId = sanitizeId(id);
      const docPath = `transcripts/${safeId}`;
      await commitFirestoreWrite(
        deleteDoc(doc(db, 'transcripts', safeId)),
        OperationType.DELETE,
        docPath
      );
    },
    [user, commitFirestoreWrite]
  );

  const updatePreferences = useCallback(
    async (patch: Partial<Pick<UserPreferences, 'preferredLanguage' | 'preferredEngine'>>) => {
      if (!user || !preferences) return;
      const merged = sanitizeUserProfilePayload({
        ...preferences,
        ...patch,
      });
      const userPath = `users/${merged.uid}`;
      setPreferences(merged);
      await commitFirestoreWrite(
        updateDoc(doc(db, 'users', merged.uid), {
          displayName: merged.displayName,
          preferredLanguage: merged.preferredLanguage,
          preferredEngine: merged.preferredEngine,
          updatedAt: serverTimestamp(),
        }),
        OperationType.UPDATE,
        userPath
      );
    },
    [user, preferences, commitFirestoreWrite]
  );

  return {
    user,
    authReady,
    transcripts,
    loading,
    hasPendingCloudWrites,
    preferences,
    createTranscript,
    updateTranscript,
    removeTranscript,
    updatePreferences,
  };
}
