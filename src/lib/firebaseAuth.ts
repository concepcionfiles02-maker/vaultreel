import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
];

/** Authorized admin Google account (must also have verified email) */
export const AUTHORIZED_ADMIN_EMAIL = 'concepcionfiles02@gmail.com';

export function isAuthorizedAdmin(user: User | null): boolean {
  if (!user || !user.email || !user.emailVerified) return false;
  return user.email.toLowerCase() === AUTHORIZED_ADMIN_EMAIL.toLowerCase();
}

let authInstance: ReturnType<typeof getAuth> | null = null;
let providerInstance: GoogleAuthProvider | null = null;

function getFirebaseAuth() {
  if (!authInstance) {
    const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    authInstance = getAuth(app);
  }
  return authInstance;
}

function getGoogleProvider() {
  if (!providerInstance) {
    const provider = new GoogleAuthProvider();
    for (const scope of DRIVE_SCOPES) {
      provider.addScope(scope);
    }
    // Prompt account selection so signing back in always verifies against Google
    provider.setCustomParameters({
      prompt: 'select_account',
    });
    providerInstance = provider;
  }
  return providerInstance;
}

// Flag to indicate an active popup sign-in flow
let isSigningIn = false;
// Strictly in-memory access token cache (never stored in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;

export function initAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) {
  let auth: ReturnType<typeof getAuth>;
  try {
    auth = getFirebaseAuth();
  } catch {
    if (onAuthFailure) onAuthFailure();
    return () => {};
  }

  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      if (!isAuthorizedAdmin(user)) {
        cachedAccessToken = null;
        await auth.signOut();
        if (onAuthFailure) onAuthFailure();
        return;
      }
      if (cachedAccessToken) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        if (onAuthFailure) onAuthFailure();
      }
    } else {
      cachedAccessToken = null;
      if (onAuthFailure) onAuthFailure();
    }
  });
}

export async function googleSignIn(): Promise<{ user: User; accessToken: string }> {
  const auth = getFirebaseAuth();
  const provider = getGoogleProvider();
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);

    if (!isAuthorizedAdmin(result.user)) {
      cachedAccessToken = null;
      await auth.signOut();
      throw new Error(
        `Access denied. Only the authorized admin account (${AUTHORIZED_ADMIN_EMAIL}) can sign in to this studio.`
      );
    }

    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Drive access token. Please try signing in again.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function getAccessToken(): Promise<string | null> {
  return cachedAccessToken;
}

export function clearAccessToken(): void {
  cachedAccessToken = null;
}

export async function logout(): Promise<void> {
  cachedAccessToken = null;
  try {
    await getFirebaseAuth().signOut();
  } catch {
    // Ignore sign-out errors if storage is blocked
  }
}
