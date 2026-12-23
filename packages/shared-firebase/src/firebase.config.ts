import { deleteApp, getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';

export interface SharedFirebaseEnv {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
  useEmulators?: boolean;
  emulatorHost?: string;
}

export interface FirebaseServices {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  config: FirebaseOptions;
  isConfigured: boolean;
}

let cachedServices: FirebaseServices | null = null;

function readEnv(key: string): string {
  if (typeof process !== 'undefined' && process.env) {
    return (
      process.env[`EXPO_PUBLIC_${key}`] ||
      process.env[`VITE_${key}`] ||
      process.env[key] ||
      ''
    );
  }
  return '';
}

export function resolveFirebaseEnv(overrides?: Partial<SharedFirebaseEnv>): SharedFirebaseEnv {
  const apiKey = overrides?.apiKey ?? readEnv('FIREBASE_API_KEY');
  const authDomain = overrides?.authDomain ?? readEnv('FIREBASE_AUTH_DOMAIN');
  const projectId = overrides?.projectId ?? readEnv('FIREBASE_PROJECT_ID');
  const storageBucket = overrides?.storageBucket ?? readEnv('FIREBASE_STORAGE_BUCKET');
  const messagingSenderId = overrides?.messagingSenderId ?? readEnv('FIREBASE_MESSAGING_SENDER_ID');
  const appId = overrides?.appId ?? readEnv('FIREBASE_APP_ID');
  const measurementId = overrides?.measurementId ?? readEnv('FIREBASE_MEASUREMENT_ID');
  const useEmulators =
    overrides?.useEmulators ?? readEnv('USE_FIREBASE_EMULATORS') === 'true';

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket,
    messagingSenderId,
    appId,
    measurementId,
    useEmulators,
    emulatorHost: overrides?.emulatorHost ?? '127.0.0.1',
  };
}

export function isFirebaseEnvConfigured(env: SharedFirebaseEnv): boolean {
  return Boolean(
    env.apiKey &&
      env.projectId &&
      env.appId &&
      !env.apiKey.includes('your-firebase')
  );
}

export function getFirebaseServices(overrides?: Partial<SharedFirebaseEnv>): FirebaseServices | null {
  if (cachedServices) {
    return cachedServices;
  }

  const env = resolveFirebaseEnv(overrides);
  const configured = isFirebaseEnvConfigured(env);

  if (!configured && !env.useEmulators) {
    return null;
  }

  const config: FirebaseOptions = configured
    ? {
        apiKey: env.apiKey,
        authDomain: env.authDomain,
        projectId: env.projectId,
        storageBucket: env.storageBucket,
        messagingSenderId: env.messagingSenderId,
        appId: env.appId,
        measurementId: env.measurementId,
      }
    : {
        apiKey: 'demo-api-key',
        authDomain: 'demo-mattress-erp.firebaseapp.com',
        projectId: 'demo-mattress-erp',
        messagingSenderId: '000000000000',
        appId: '1:000000000000:web:demo',
      };

  const app = getApps().length === 0 ? initializeApp(config) : getApps()[0];
  const auth = getAuth(app);
  const db = getFirestore(app);

  if (env.useEmulators) {
    const host = env.emulatorHost || '127.0.0.1';
    connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(db, host, 8080);
  }

  cachedServices = { app, auth, db, config, isConfigured: configured };
  return cachedServices;
}

/**
 * Creates a temporary secondary Firebase App instance to provision a new worker
 * in Firebase Auth without signing out the currently logged-in Admin.
 * Works 100% on the Firebase Spark (free) plan without Cloud Functions.
 */
export async function withSecondaryAuth<T>(
  config: FirebaseOptions,
  fn: (secondaryAuth: Auth) => Promise<T>
): Promise<T> {
  const secondaryAppName = `worker-provisioning-${Date.now()}`;
  const secondaryApp = initializeApp(config, secondaryAppName);
  const secondaryAuth = getAuth(secondaryApp);
  try {
    return await fn(secondaryAuth);
  } finally {
    await secondaryAuth.signOut().catch(() => undefined);
    await deleteApp(secondaryApp).catch(() => undefined);
  }
}
