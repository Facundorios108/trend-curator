/**
 * Firebase Admin SDK initialization.
 * Provides shared Firestore instance for all Cloud Functions.
 */
const admin = require("firebase-admin");

admin.initializeApp();

const db = admin.firestore();

module.exports = { admin, db };
