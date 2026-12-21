import {
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db, getStoredSession, handleFirestoreError, OperationType, setSessionState } from '../firebase/firebaseClient';
import {
  DEMO_PERSONAS,
  normalizeUserRole,
  type DemoPersona,
  type UserDepartment,
  type UserProfile,
  type UserRole,
} from '../models/types';
import {
  SEED_CATEGORIES,
  SEED_DIRECTORY_ENTRIES,
  SEED_HISTORY,
  SEED_KB_ARTICLES,
  SEED_TICKETS,
} from './seedData';

const DEMO_UID_BY_KEY: Record<string, string> = {
  end_employee: 'demo_maya_chen',
  it_team_member: 'demo_alex_rivera',
  it_admin: 'demo_jordan_patel',
  administrator: 'demo_elena_vance',
};

function timestampToIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (
    typeof val === 'object' &&
    val !== null &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export async function emailToCredId(email: string): Promise<string> {
  const normalized = email.trim().toLowerCase();
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const bytes = new TextEncoder().encode(normalized);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 40);
    return `cred_${hex}`;
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < normalized.length; i++) {
    const c = normalized.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x85ebca6b);
  }
  return `cred_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export async function postAuthHash(password: string): Promise<string> {
  const res = await fetch('/api/auth/hash', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data?.passwordHash !== 'string') {
    throw new Error(data?.error || 'Failed to secure password.');
  }
  return data.passwordHash;
}

async function postAuthVerify(payload: {
  password: string;
  passwordHash: string;
  uid: string;
  email: string;
  role: string;
}): Promise<string> {
  const res = await fetch('/api/auth/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.valid || typeof data?.token !== 'string') {
    throw new Error(data?.error || 'Invalid email or password.');
  }
  setSessionState(data.token, {
    uid: payload.uid,
    email: payload.email,
    role: payload.role,
  });
  return data.token;
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      uid: d.uid,
      email: d.email,
      displayName: d.displayName,
      role: normalizeUserRole(d.role),
      department: d.department as UserDepartment,
      jobTitle: d.jobTitle ?? '',
      location: d.location ?? '',
      avatarUrl: d.avatarUrl ?? '',
      isActive: Boolean(d.isActive),
      createdAt: timestampToIso(d.createdAt),
      updatedAt: timestampToIso(d.updatedAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

async function ensureDemoPersonaRecord(persona: DemoPersona): Promise<{ uid: string; passwordHash: string }> {
  const uid = DEMO_UID_BY_KEY[persona.key] || `demo_${persona.key}`;
  const credId = await emailToCredId(persona.email);
  const credRef = doc(db, 'auth_credentials', credId);
  const credSnap = await getDoc(credRef);

  if (credSnap.exists()) {
    const data = credSnap.data();
    const userSnap = await getDoc(doc(db, 'users', data.uid));
    if (!userSnap.exists()) {
      const batch = writeBatch(db);
      batch.set(doc(db, 'users', data.uid), {
        uid: data.uid,
        email: persona.email.toLowerCase(),
        displayName: persona.displayName,
        role: persona.role,
        department: persona.department,
        jobTitle: persona.jobTitle,
        location: persona.location,
        avatarUrl: persona.avatarUrl,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'agent_directory', data.uid), {
        uid: data.uid,
        displayName: persona.displayName,
        role: persona.role,
        department: persona.department,
        jobTitle: persona.jobTitle,
        avatarUrl: persona.avatarUrl,
        isActive: true,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } else if (userSnap.data()?.role !== persona.role) {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', data.uid), {
        role: persona.role,
        jobTitle: persona.jobTitle,
        updatedAt: serverTimestamp(),
      });
      batch.set(
        doc(db, 'agent_directory', data.uid),
        {
          uid: data.uid,
          displayName: persona.displayName,
          role: persona.role,
          department: persona.department,
          jobTitle: persona.jobTitle,
          avatarUrl: persona.avatarUrl,
          isActive: Boolean(userSnap.data()?.isActive ?? true),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      await batch.commit();
    }
    return { uid: data.uid, passwordHash: data.passwordHash };
  }

  const passwordHash = await postAuthHash(persona.password);
  const batch = writeBatch(db);

  batch.set(credRef, {
    id: credId,
    uid,
    email: persona.email.toLowerCase(),
    passwordHash,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', uid), {
    uid,
    email: persona.email.toLowerCase(),
    displayName: persona.displayName,
    role: persona.role,
    department: persona.department,
    jobTitle: persona.jobTitle,
    location: persona.location,
    avatarUrl: persona.avatarUrl,
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'agent_directory', uid), {
    uid,
    displayName: persona.displayName,
    role: persona.role,
    department: persona.department,
    jobTitle: persona.jobTitle,
    avatarUrl: persona.avatarUrl,
    isActive: true,
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
  return { uid, passwordHash };
}

export async function seedSampleDataManually(user: UserProfile): Promise<void> {
  if (user.role !== 'Administrator') {
    throw new Error('Only Administrators can load sample starter data.');
  }
  const seedRef = doc(db, 'system', 'seedState');
  const existing = await getDoc(seedRef);
  if (existing.exists()) {
    throw new Error('Sample starter data has already been loaded for this workspace.');
  }

    const demoPasswordHash = await postAuthHash('SmartDesk#2026');
    const demoCredChecks = await Promise.all(
      DEMO_PERSONAS.map(async (p) => {
        const credId = await emailToCredId(p.email);
        const snap = await getDoc(doc(db, 'auth_credentials', credId));
        return { persona: p, credId, exists: snap.exists() };
      })
    );

    const batch = writeBatch(db);

    batch.set(seedRef, {
      seeded: true,
      seededAt: serverTimestamp(),
      seededBy: user.uid,
    });

    batch.set(doc(db, 'system', 'counters'), {
      nextTicketSeq: 1045,
    });

    for (const item of demoCredChecks) {
      const demoUid = DEMO_UID_BY_KEY[item.persona.key] || `demo_${item.persona.key}`;
      if (!item.exists) {
        batch.set(doc(db, 'auth_credentials', item.credId), {
          id: item.credId,
          uid: demoUid,
          email: item.persona.email.toLowerCase(),
          passwordHash: demoPasswordHash,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'users', demoUid), {
          uid: demoUid,
          email: item.persona.email.toLowerCase(),
          displayName: item.persona.displayName,
          role: item.persona.role,
          department: item.persona.department,
          jobTitle: item.persona.jobTitle,
          location: item.persona.location,
          avatarUrl: item.persona.avatarUrl,
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    for (const entry of SEED_DIRECTORY_ENTRIES) {
      batch.set(doc(db, 'agent_directory', entry.uid), {
        ...entry,
        updatedAt: serverTimestamp(),
      });
      if (!entry.uid.startsWith('demo_')) {
        batch.set(doc(db, 'users', entry.uid), {
          uid: entry.uid,
          email: `${entry.uid.replace('agent_', '').replace('_', '.')}@smartdesk.corp`,
          displayName: entry.displayName,
          role: entry.role,
          department: entry.department,
          jobTitle: entry.jobTitle,
          location: 'Remote',
          avatarUrl: entry.avatarUrl,
          isActive: entry.isActive,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    for (const cat of SEED_CATEGORIES) {
      batch.set(doc(db, 'support_categories', cat.id), {
        ...cat,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const kb of SEED_KB_ARTICLES) {
      batch.set(doc(db, 'kb_articles', kb.id), {
        ...kb,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const t of SEED_TICKETS) {
      batch.set(doc(db, 'tickets', t.id), {
        ...t,
        created: serverTimestamp(),
        updatedAt: serverTimestamp(),
        closedOn: t.status === 'Closed' ? serverTimestamp() : null,
        aiSummary: null,
      });
    }

    for (const h of SEED_HISTORY) {
      batch.set(doc(db, 'ticket_history', h.id), {
        ...h,
        changedOn: serverTimestamp(),
      });
    }

    await batch.commit();
}

export async function signInWithEmail(email: string, password: string): Promise<UserProfile> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !password) {
    throw new Error('Work email and password are required.');
  }

  const credId = await emailToCredId(cleanEmail);
  const credSnap = await getDoc(doc(db, 'auth_credentials', credId));

  if (!credSnap.exists()) {
    throw new Error('Invalid email or password.');
  }

  const credData = credSnap.data();
  const profile = await fetchUserProfile(credData.uid);
  if (!profile) {
    throw new Error('Invalid email or password.');
  }
  if (!profile.isActive) {
    throw new Error('This account has been deactivated. Contact your Administrator.');
  }

  await postAuthVerify({
    password,
    passwordHash: credData.passwordHash,
    uid: profile.uid,
    email: profile.email,
    role: profile.role,
  });

  return profile;
}

export async function signUpAdministrator(input: {
  email: string;
  password: string;
  displayName: string;
  department: UserDepartment;
  jobTitle: string;
}): Promise<UserProfile> {
  const cleanEmail = input.email.trim().toLowerCase();
  if (cleanEmail.endsWith('@smartdesk.demo')) {
    throw new Error('Reserved @smartdesk.demo emails cannot be used for self-registration. Please use your corporate email.');
  }
  if (input.password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  const credId = await emailToCredId(cleanEmail);
  const existingCred = await getDoc(doc(db, 'auth_credentials', credId));
  if (existingCred.exists()) {
    throw new Error('An account with this email already exists. Please sign in instead.');
  }

  const passwordHash = await postAuthHash(input.password);
  const uid = `usr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const cleanName = input.displayName.trim();
  const cleanTitle = input.jobTitle.trim() || 'Platform Administrator';

  const batch = writeBatch(db);
  batch.set(doc(db, 'auth_credentials', credId), {
    id: credId,
    uid,
    email: cleanEmail,
    passwordHash,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', uid), {
    uid,
    email: cleanEmail,
    displayName: cleanName,
    role: 'Administrator' as const,
    department: input.department,
    jobTitle: cleanTitle,
    location: 'Remote',
    avatarUrl: '',
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'agent_directory', uid), {
    uid,
    displayName: cleanName,
    role: 'Administrator',
    department: input.department,
    jobTitle: cleanTitle,
    avatarUrl: '',
    isActive: true,
    updatedAt: serverTimestamp(),
  });
  await batch.commit();

  await postAuthVerify({
    password: input.password,
    passwordHash,
    uid,
    email: cleanEmail,
    role: 'Administrator',
  });

  const created = await fetchUserProfile(uid);
  if (!created) throw new Error('Failed to load created user profile.');
  return created;
}

export async function enterDemoPersona(persona: DemoPersona): Promise<UserProfile> {
  const { uid, passwordHash } = await ensureDemoPersonaRecord(persona);
  const profile = await fetchUserProfile(uid);
  if (!profile) throw new Error('Unable to initialize demo persona profile.');
  if (!profile.isActive) {
    throw new Error('This demo account is disabled. Re-enable it in Administrator Governance.');
  }

  await postAuthVerify({
    password: persona.password,
    passwordHash,
    uid: profile.uid,
    email: profile.email,
    role: profile.role,
  });

  return profile;
}

export async function restoreSessionSmartDesk(): Promise<UserProfile | null> {
  const stored = getStoredSession();
  if (!stored) return null;

  try {
    const res = await fetch('/api/auth/session', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${stored.token}`,
      },
    });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        setSessionState(null, null);
      }
      return null;
    }
    const data = await res.json().catch(() => ({}));
    const verifiedUid = typeof data?.user?.uid === 'string' ? data.user.uid : '';
    if (!data?.valid || !verifiedUid) {
      setSessionState(null, null);
      return null;
    }

    const profile = await fetchUserProfile(verifiedUid);
    if (!profile || !profile.isActive) {
      setSessionState(null, null);
      return null;
    }

    setSessionState(stored.token, {
      uid: profile.uid,
      email: profile.email,
      role: profile.role,
    });
    return profile;
  } catch {
    return null;
  }
}

export async function signOutSmartDesk(): Promise<void> {
  setSessionState(null, null);
}
