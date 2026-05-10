import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getFunctions } from 'firebase/functions';
import { getAuth, signInAnonymously } from 'firebase/auth';

const firebaseConfig = {
  apiKey: "AIzaSyCssC3lsz_BXIOQ5KY9IG8bruiCuRuAXGs",
  authDomain: "delfina-trend-curator.firebaseapp.com",
  projectId: "delfina-trend-curator",
  storageBucket: "delfina-trend-curator.firebasestorage.app",
  messagingSenderId: "553279527186",
  appId: "1:553279527186:web:1074fba76bf1a57fc33bcb",
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const functions = getFunctions(app, 'us-central1');
export const auth = getAuth(app);

// Auto sign-in anonymously for Firestore rules that require auth
export async function ensureAuth() {
  if (!auth.currentUser) {
    try {
      await signInAnonymously(auth);
    } catch (err) {
      console.warn('Anonymous auth failed:', err.message);
    }
  }
  return auth.currentUser;
}
