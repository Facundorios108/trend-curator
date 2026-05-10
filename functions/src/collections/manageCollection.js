/**
 * Manage Collections — Callable Cloud Functions.
 *
 * Provides CRUD operations for trend collections
 * (SS24, TEXTURES, etc.) shown in the Saved screen.
 *
 * @functions createCollection, deleteCollection, addTrendToCollection, removeTrendFromCollection
 */
const { onCall } = require("firebase-functions/v2/https");
const { db } = require("../config/firebase");
const { withErrorHandling, HttpsError } = require("../utils/errorHandler");
const { requireString, requireDocumentExists } = require("../utils/validators");
const { FieldValue } = require("firebase-admin/firestore");

/**
 * Creates a new collection.
 * @input { name: string, description?: string, coverImageUrl?: string }
 * @output { collectionId: string, name: string }
 */
const createCollection = onCall(
  { region: "us-central1" },
  withErrorHandling("createCollection", async (request) => {
    const { name, description, coverImageUrl } = request.data;

    requireString(name, "name");

    // Get current max order to append at the end
    const collectionsSnap = await db
      .collection("collections")
      .orderBy("order", "desc")
      .limit(1)
      .get();

    const nextOrder = collectionsSnap.empty
      ? 0
      : (collectionsSnap.docs[0].data().order || 0) + 1;

    const docRef = await db.collection("collections").add({
      name: name.trim(),
      description: description || null,
      coverImageUrl: coverImageUrl || null,
      trendIds: [],
      order: nextOrder,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return { collectionId: docRef.id, name: name.trim() };
  })
);

/**
 * Adds a trend to a collection.
 * @input { collectionId: string, trendId: string }
 * @output { success: boolean }
 */
const addTrendToCollection = onCall(
  { region: "us-central1" },
  withErrorHandling("addTrendToCollection", async (request) => {
    const { collectionId, trendId } = request.data;

    requireString(collectionId, "collectionId");
    requireString(trendId, "trendId");

    const collectionRef = db.collection("collections").doc(collectionId);
    const collectionSnap = await collectionRef.get();
    requireDocumentExists(collectionSnap, "collections", collectionId);

    // Also verify the trend exists
    const trendSnap = await db.collection("trends").doc(trendId).get();
    requireDocumentExists(trendSnap, "trends", trendId);

    await collectionRef.update({
      trendIds: FieldValue.arrayUnion(trendId),
      updatedAt: FieldValue.serverTimestamp(),
    });

    // Update the cover image if it's the first trend and collection has no cover
    const collectionData = collectionSnap.data();
    if (!collectionData.coverImageUrl && trendSnap.data().imageUrl) {
      await collectionRef.update({
        coverImageUrl: trendSnap.data().imageUrl,
      });
    }

    return { success: true };
  })
);

/**
 * Removes a trend from a collection.
 * @input { collectionId: string, trendId: string }
 * @output { success: boolean }
 */
const removeTrendFromCollection = onCall(
  { region: "us-central1" },
  withErrorHandling("removeTrendFromCollection", async (request) => {
    const { collectionId, trendId } = request.data;

    requireString(collectionId, "collectionId");
    requireString(trendId, "trendId");

    const collectionRef = db.collection("collections").doc(collectionId);
    const collectionSnap = await collectionRef.get();
    requireDocumentExists(collectionSnap, "collections", collectionId);

    await collectionRef.update({
      trendIds: FieldValue.arrayRemove(trendId),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return { success: true };
  })
);

module.exports = { createCollection, addTrendToCollection, removeTrendFromCollection };
