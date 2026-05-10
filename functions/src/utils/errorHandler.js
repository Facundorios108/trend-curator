/**
 * Centralized error handling utility.
 * Wraps Cloud Function handlers with consistent try/catch and logging.
 */
const { HttpsError } = require("firebase-functions/v2/https");
const { logger } = require("firebase-functions/v2");

/**
 * Maps internal error codes to Firebase HttpsError codes.
 * @param {string} code - Internal error code.
 * @returns {string} Firebase-compatible error code.
 */
function mapErrorCode(code) {
  const codeMap = {
    "not-found": "not-found",
    "invalid-argument": "invalid-argument",
    "already-exists": "already-exists",
    "permission-denied": "permission-denied",
    "unauthenticated": "unauthenticated",
    "internal": "internal",
  };
  return codeMap[code] || "internal";
}

/**
 * Wraps an async handler with standardized error handling.
 * @param {string} functionName - Name of the function (for logging).
 * @param {Function} handler - The async handler function.
 * @returns {Function} Wrapped handler.
 */
function withErrorHandling(functionName, handler) {
  return async (request) => {
    try {
      logger.info(`[${functionName}] Invoked`, {
        data: request.data,
      });
      const result = await handler(request);
      logger.info(`[${functionName}] Success`, { result });
      return result;
    } catch (error) {
      if (error instanceof HttpsError) {
        logger.warn(`[${functionName}] Known error`, {
          code: error.code,
          message: error.message,
        });
        throw error;
      }

      logger.error(`[${functionName}] Unexpected error`, {
        error: error.message,
        stack: error.stack,
      });
      throw new HttpsError(
        "internal",
        `An unexpected error occurred in ${functionName}.`
      );
    }
  };
}

module.exports = { withErrorHandling, mapErrorCode, HttpsError };
