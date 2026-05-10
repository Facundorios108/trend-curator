/**
 * Input validation utilities for Cloud Functions.
 */
const { HttpsError } = require("firebase-functions/v2/https");

/**
 * Validates that a required string field is present and non-empty.
 * @param {string} value - The value to validate.
 * @param {string} fieldName - The field name (for error messages).
 * @throws {HttpsError} If validation fails.
 */
function requireString(value, fieldName) {
  if (!value || typeof value !== "string" || value.trim().length === 0) {
    throw new HttpsError(
      "invalid-argument",
      `"${fieldName}" is required and must be a non-empty string.`
    );
  }
}

/**
 * Validates an email address format.
 * @param {string} email - The email to validate.
 * @throws {HttpsError} If the email format is invalid.
 */
function requireValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!email || !emailRegex.test(email)) {
    throw new HttpsError(
      "invalid-argument",
      `"${email}" is not a valid email address.`
    );
  }
}

/**
 * Validates that a Firestore document exists.
 * @param {FirebaseFirestore.DocumentSnapshot} docSnap - The document snapshot.
 * @param {string} collection - Collection name (for error messages).
 * @param {string} docId - Document ID (for error messages).
 * @throws {HttpsError} If the document does not exist.
 */
function requireDocumentExists(docSnap, collection, docId) {
  if (!docSnap.exists) {
    throw new HttpsError(
      "not-found",
      `Document "${docId}" not found in collection "${collection}".`
    );
  }
}

module.exports = { requireString, requireValidEmail, requireDocumentExists };
