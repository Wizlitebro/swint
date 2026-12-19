import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getMessaging, isSupported } from 'firebase/messaging';
const e = import.meta.env;
export const firebaseApp = initializeApp({
  apiKey: e.VITE_FIREBASE_API_KEY || 'missing-key',
  authDomain: e.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: e.VITE_FIREBASE_PROJECT_ID,
  messagingSenderId: e.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: e.VITE_FIREBASE_APP_ID,
});
export const auth = getAuth(firebaseApp);
export const googleProvider = new GoogleAuthProvider();
export const messagingReady = isSupported().then((supported) => supported ? getMessaging(firebaseApp) : null).catch(() => null);
