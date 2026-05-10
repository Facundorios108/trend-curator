/**
 * Delfina Trend Curator — Cloud Functions Entry Point.
 *
 * Exports all callable and scheduled Cloud Functions.
 * Each module is responsible for its own function definition.
 *
 * Functions:
 *   - toggleBookmark            (callable)  Toggle trend saved state
 *   - shareTrendByEmail          (callable)  Send trend to Delfina's email
 *   - createCollection           (callable)  Create a new collection
 *   - addTrendToCollection       (callable)  Add trend to a collection
 *   - removeTrendFromCollection  (callable)  Remove trend from collection
 *
 * Data Ingestion:
 *   - dailyTrendIngestion        (scheduled) Daily 06:00 AM ART — full pipeline
 *   - triggerIngestion           (callable)  Manual pipeline trigger
 */

// --- Bookmarks ---
const { toggleBookmark } = require("./bookmarks/toggleBookmark");

// --- Email ---
const { shareTrendByEmail } = require("./email/shareTrend");

// --- Collections ---
const {
  createCollection,
  addTrendToCollection,
  removeTrendFromCollection,
} = require("./collections/manageCollection");

// --- Data Ingestion Pipeline (replaces old cron/fetchTrends) ---
const {
  dailyTrendIngestion,
  triggerIngestion,
} = require("./ingestion/pipeline");

// --- Exports ---
module.exports = {
  // Bookmarks
  toggleBookmark,

  // Email
  shareTrendByEmail,

  // Collections
  createCollection,
  addTrendToCollection,
  removeTrendFromCollection,

  // Data Ingestion
  dailyTrendIngestion,
  triggerIngestion,
};
