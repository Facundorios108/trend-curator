/**
 * Trend Service — Firestore queries and Cloud Function calls.
 * Single source of truth for all data operations.
 */
import {
  collection,
  query,
  orderBy,
  where,
  getDocs,
  doc,
  updateDoc,
  serverTimestamp,
  onSnapshot,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions, ensureAuth } from '../firebase';

// ============================================================
// TRENDS
// ============================================================

/**
 * Subscribe to all published trends in real-time.
 * @param {Function} callback - Called with array of trend objects.
 * @returns {Function} Unsubscribe function.
 */
export function subscribeTrends(callback) {
  const q = query(
    collection(db, 'trends'),
    where('status', '==', 'published'),
    orderBy('trendScore', 'desc')
  );

  return onSnapshot(q, (snapshot) => {
    const trends = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));
    callback(trends);
  }, (error) => {
    console.error('Error subscribing to trends:', error);
    callback([]);
  });
}

/**
 * Subscribe to saved trends only (isSaved === true).
 * @param {Function} callback - Called with array of saved trend objects.
 * @returns {Function} Unsubscribe function.
 */
export function subscribeSavedTrends(callback) {
  const q = query(
    collection(db, 'trends'),
    where('isSaved', '==', true),
    orderBy('trendScore', 'desc')
  );

  return onSnapshot(q, (snapshot) => {
    const trends = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));
    callback(trends);
  }, (error) => {
    console.error('Error subscribing to saved trends:', error);
    callback([]);
  });
}

// ============================================================
// BOOKMARKS — Optimistic updates
// ============================================================

/**
 * Toggle the isSaved state of a trend.
 * Uses optimistic Firestore update for instant UI, with fallback Cloud Function.
 * @param {string} trendId - The trend document ID.
 * @param {boolean} currentlySaved - Current isSaved state.
 * @returns {Promise<{action: string}>}
 */
export async function toggleBookmark(trendId, currentlySaved) {
  // Optimistic local Firestore update (instant)
  const trendRef = doc(db, 'trends', trendId);
  const newSavedState = !currentlySaved;

  try {
    await updateDoc(trendRef, {
      isSaved: newSavedState,
      updatedAt: serverTimestamp(),
    });

    return { action: newSavedState ? 'saved' : 'removed' };
  } catch (error) {
    console.error('Optimistic toggle failed, reverting:', error);
    // Revert on failure
    await updateDoc(trendRef, {
      isSaved: currentlySaved,
      updatedAt: serverTimestamp(),
    });
    throw error;
  }
}

// ============================================================
// EMAIL
// ============================================================

/**
 * Share a trend by email to Delfina.
 * Calls the shareTrendByEmail Cloud Function.
 * @param {string} trendId - The trend document ID.
 * @returns {Promise<{success: boolean, message: string}>}
 */
export async function shareTrendByEmail(trendId) {
  await ensureAuth();
  const callable = httpsCallable(functions, 'shareTrendByEmail');
  const result = await callable({ trendId });
  return result.data;
}

// ============================================================
// COLLECTIONS
// ============================================================

/**
 * Subscribe to all collections in real-time.
 * @param {Function} callback - Called with array of collection objects.
 * @returns {Function} Unsubscribe function.
 */
export function subscribeCollections(callback) {
  const q = query(
    collection(db, 'collections'),
    orderBy('order', 'asc')
  );

  return onSnapshot(q, (snapshot) => {
    const collections = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));
    callback(collections);
  }, (error) => {
    console.error('Error subscribing to collections:', error);
    callback([]);
  });
}
