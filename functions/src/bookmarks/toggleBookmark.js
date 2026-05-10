/**
 * Toggle Bookmark — Callable Cloud Function.
 *
 * Toggles the `isSaved` state of a trend for Delfina.
 * Optionally adds/removes the trend from a collection.
 *
 * @input  { trendId: string, collectionId?: string }
 * @output { action: "saved" | "removed", trendId: string }
 */
const { onCall } = require("firebase-functions/v2/https");
const { db } = require("../config/firebase");
const { withErrorHandling, HttpsError } = require("../utils/errorHandler");
const { requireString, requireDocumentExists } = require("../utils/validators");
const { FieldValue } = require("firebase-admin/firestore");

const toggleBookmark = onCall(
  { region: "us-central1" },
  withErrorHandling("toggleBookmark", async (request) => {
    const { trendId, collectionId } = request.data;

    // --- Validation ---
    requireString(trendId, "trendId");

    // --- Read the trend ---
    const trendRef = db.collection("trends").doc(trendId);
    const trendSnap = await trendRef.get();
    requireDocumentExists(trendSnap, "trends", trendId);

    const trendData = trendSnap.data();
    const currentlySaved = trendData.isSaved || false;
    const newSavedState = !currentlySaved;

    // --- Use a batch for atomicity ---
    const batch = db.batch();

    // 1. Toggle isSaved on the trend
    batch.update(trendRef, {
      isSaved: newSavedState,
      updatedAt: FieldValue.serverTimestamp(),
    });

    // 2. If a collectionId was provided, update the collection's trendIds array
    if (collectionId && typeof collectionId === "string") {
      const collectionRef = db.collection("collections").doc(collectionId);
      const collectionSnap = await collectionRef.get();

      if (collectionSnap.exists) {
        if (newSavedState) {
          // Add trendId to the collection
          batch.update(collectionRef, {
            trendIds: FieldValue.arrayUnion(trendId),
            updatedAt: FieldValue.serverTimestamp(),
          });
        } else {
          // Remove trendId from the collection
          batch.update(collectionRef, {
            trendIds: FieldValue.arrayRemove(trendId),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }
    }

    // --- Commit ---
    await batch.commit();

    const action = newSavedState ? "saved" : "removed";
    return { action, trendId };
  })
);

module.exports = { toggleBookmark };
