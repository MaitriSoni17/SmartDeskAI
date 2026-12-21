import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;

export interface ActiveSessionUser {
  uid: string;
  email: string;
  role: string;
}

const SESSION_STORAGE_KEY = 'smartdesk_auth_session';

export interface StoredSessionState {
  token: string;
  user: ActiveSessionUser;
}

function readStoredSession(): StoredSessionState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSessionState>;
    if (
      typeof parsed?.token === 'string' &&
      parsed.token.length > 0 &&
      typeof parsed?.user?.uid === 'string' &&
      parsed.user.uid.length > 0
    ) {
      return {
        token: parsed.token,
        user: {
          uid: parsed.user.uid,
          email: String(parsed.user.email || ''),
          role: String(parsed.user.role || ''),
        },
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeStoredSession(state: StoredSessionState | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (state) {
      window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(state));
    } else {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

const initialSession = readStoredSession();
let activeSessionToken: string | null = initialSession?.token ?? null;
let activeSessionUser: ActiveSessionUser | null = initialSession?.user ?? null;

export function setSessionState(token: string | null, user: ActiveSessionUser | null = null): void {
  activeSessionToken = token;
  activeSessionUser = token ? user : null;
  writeStoredSession(token && user ? { token, user } : null);
}

export function getStoredSession(): StoredSessionState | null {
  if (activeSessionToken && activeSessionUser) {
    return { token: activeSessionToken, user: activeSessionUser };
  }
  return readStoredSession();
}

export function getSessionToken(): string | null {
  return activeSessionToken;
}

export function getSessionUser(): ActiveSessionUser | null {
  return activeSessionUser;
}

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
    role?: string | null;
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
      userId: activeSessionUser?.uid ?? null,
      email: activeSessionUser?.email ?? null,
      role: activeSessionUser?.role ?? null,
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;
export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

testConnection();
