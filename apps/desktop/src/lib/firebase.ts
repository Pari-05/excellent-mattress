import { getFirebaseServices } from '@mms/shared-firebase';

const services = getFirebaseServices({
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || '',
  useEmulators: import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true',
});

export const isFirebaseConfigured = Boolean(services?.isConfigured);
export const app = services?.app ?? null;
export const auth = services?.auth ?? null;
export const db = services?.db ?? null;
export const firebaseConfig = services?.config ?? null;
