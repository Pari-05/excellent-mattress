import { getFirebaseServices } from '@mms/shared-firebase';

const services = getFirebaseServices({
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || '',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || '',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || '',
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '',
  measurementId: process.env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID || '',
  useEmulators: process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATORS === 'true',
  emulatorHost: '10.0.2.2',
});

export const isFirebaseConfigured = Boolean(services?.isConfigured);
export const app = services?.app ?? null;
export const auth = services?.auth ?? null;
export const db = services?.db ?? null;
export const firebaseConfig = services?.config ?? null;
