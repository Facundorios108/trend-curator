/**
 * Ingestion Pipeline — Main Orchestrator.
 *
 * This is the core Cloud Function that runs daily at 06:00 AM (UTC-3).
 * It orchestrates the full data ingestion cycle:
 *
 *   1. FETCH  → RSS feeds + Pinterest + Social (parallel)
 *   2. DEDUP  → Filter out already-seen sourceUrls
 *   3. AI     → Process each new item through Gemini
 *   4. STORE  → Write enriched trends to Firestore
 *   5. REPORT → Log summary and update config
 *
 * Architecture:
 *   - Each source is fully isolated (Promise.allSettled)
 *   - AI processing has its own fallback path
 *   - Firestore writes use batches for efficiency
 *   - Every step has independent error handling
 *
 * @module ingestion/pipeline
 */
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { onCall } = require("firebase-functions/v2/https");
const { logger } = require("firebase-functions/v2");
const { db } = require("../config/firebase");
const { FieldValue } = require("firebase-admin/firestore");

// --- Source Modules ---
const { fetchAllRSSFeeds } = require("./sources/rssFetcher");
const { fetchPinterestTrends } = require("./sources/pinterestFetcher");
const { fetchSocialTrends } = require("./sources/socialFetcher");

// --- Processing ---
const { processAllWithAI } = require("./processing/aiProcessor");

// ============================================================
// DEDUPLICATION
// ============================================================

/**
 * Loads existing sourceUrls from Firestore for deduplication.
 * Uses a Set for O(1) lookups.
 *
 * @returns {Promise<Set<string>>} Set of existing source URLs.
 */
async function loadExistingUrls() {
  try {
    const snapshot = await db
      .collection("trends")
      .select("sourceUrl") // Only fetch the field we need
      .get();

    const urls = new Set();
    snapshot.forEach((doc) => {
      const url = doc.data().sourceUrl;
      if (url) urls.add(url);
    });

    logger.info(`[pipeline:dedup] Loaded ${urls.size} existing URLs for dedup`);
    return urls;
  } catch (error) {
    logger.error("[pipeline:dedup] Failed to load existing URLs", { error: error.message });
    return new Set(); // Continue without dedup rather than fail
  }
}

/**
 * Filters out items that already exist in Firestore.
 * Also filters items without a sourceUrl (can't dedup without one).
 *
 * @param {Array<Object>} items - Raw trend items.
 * @param {Set<string>} existingUrls - Set of known source URLs.
 * @returns {Array<Object>} Deduplicated items.
 */
function deduplicateItems(items, existingUrls) {
  const seen = new Set();
  const unique = [];

  for (const item of items) {
    // Skip items without sourceUrl
    if (!item.sourceUrl) {
      unique.push(item); // Include but can't dedup
      continue;
    }

    // Skip if already in Firestore
    if (existingUrls.has(item.sourceUrl)) {
      logger.info(`[pipeline:dedup] Skipping duplicate: "${item.title}" (${item.sourceName})`);
      continue;
    }

    // Skip if duplicate within this batch
    if (seen.has(item.sourceUrl)) {
      continue;
    }

    seen.add(item.sourceUrl);
    unique.push(item);
  }

  return unique;
}

// ============================================================
// FIRESTORE STORAGE
// ============================================================

/**
 * Normalizes an AI-processed item into the final Firestore document shape.
 *
 * @param {Object} item - AI-enriched trend item.
 * @returns {Object} Firestore document fields.
 */
function toFirestoreDocument(item) {
  return {
    title: item.title || "Untitled Trend",
    summary: item.rawDescription?.substring(0, 300) || "",
    bulletPoints: item.bulletPoints || [],
    imageUrl: item.imageUrl || "",
    sourceUrl: item.sourceUrl || "",
    sourceName: item.sourceName || "Unknown",
    category: item.category || "Inspiración",
    season: item.season || null,
    tags: item.tags || [],
    trendScore: item.trendScore || 50,
    isTrending: (item.trendScore || 0) >= 75,
    isSaved: false,
    status: "published",
    publishedAt: item.publishedAt
      ? FieldValue.serverTimestamp()
      : FieldValue.serverTimestamp(),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    _metadata: {
      sourceId: item.sourceId || "unknown",
      searchKeyword: item.searchKeyword || null,
      engagementScore: item.engagementScore || null,
      aiProcessed: item._aiProcessed || false,
      aiFallback: item._aiFallback || false,
      ingestedAt: new Date().toISOString(),
    },
  };
}

/**
 * Writes an array of processed trends to Firestore using batched writes.
 * Firestore batches support max 500 operations each.
 *
 * @param {Array<Object>} items - AI-processed trend items.
 * @returns {Promise<{written: number, errors: number}>} Write results.
 */
async function writeToFirestore(items) {
  if (items.length === 0) {
    logger.info("[pipeline:store] No items to write");
    return { written: 0, errors: 0 };
  }

  const BATCH_SIZE = 400; // Leave room under 500 limit
  let totalWritten = 0;
  let totalErrors = 0;

  // Process in batches
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const chunk = items.slice(i, i + BATCH_SIZE);
    const batch = db.batch();

    for (const item of chunk) {
      try {
        const docRef = db.collection("trends").doc();
        const document = toFirestoreDocument(item);
        batch.set(docRef, document);
      } catch (error) {
        logger.error(`[pipeline:store] Error preparing document: "${item.title}"`, {
          error: error.message,
        });
        totalErrors++;
      }
    }

    try {
      await batch.commit();
      totalWritten += chunk.length;
      logger.info(`[pipeline:store] Batch committed: ${chunk.length} documents`);
    } catch (error) {
      logger.error("[pipeline:store] Batch commit failed", { error: error.message });
      totalErrors += chunk.length;
    }
  }

  return { written: totalWritten, errors: totalErrors };
}

// ============================================================
// PIPELINE ORCHESTRATOR
// ============================================================

/**
 * Executes the full ingestion pipeline.
 * Called by both the scheduled function and the manual trigger.
 *
 * @param {Object} options - Pipeline configuration.
 * @param {number} options.hoursAgo - How many hours back to look for RSS items.
 * @param {string[]} options.enabledRSSFeeds - Which RSS feeds to fetch.
 * @param {boolean} options.enablePinterest - Whether to fetch Pinterest trends.
 * @param {boolean} options.enableSocial - Whether to fetch social media trends.
 * @returns {Promise<Object>} Pipeline execution report.
 */
async function runPipeline(options = {}) {
  const {
    hoursAgo = 24,
    enabledRSSFeeds = null, // null = all feeds
    enablePinterest = true,
    enableSocial = true,
  } = options;

  const startTime = Date.now();
  const report = {
    startedAt: new Date().toISOString(),
    sources: {},
    dedup: {},
    ai: {},
    storage: {},
    errors: [],
    duration: 0,
  };

  logger.info("═══════════════════════════════════════════════════");
  logger.info("[pipeline] ▶ STARTING INGESTION PIPELINE");
  logger.info("═══════════════════════════════════════════════════");

  // ──────────────────────────────────────────────
  // STEP 1: FETCH from all sources (parallel)
  // ──────────────────────────────────────────────
  logger.info("[pipeline] STEP 1/4 — FETCHING from sources...");

  const fetchPromises = [
    fetchAllRSSFeeds(hoursAgo, enabledRSSFeeds)
      .then((items) => ({ source: "rss", items }))
      .catch((err) => {
        report.errors.push({ step: "fetch", source: "rss", error: err.message });
        return { source: "rss", items: [] };
      }),
  ];

  if (enablePinterest) {
    fetchPromises.push(
      fetchPinterestTrends()
        .then((items) => ({ source: "pinterest", items }))
        .catch((err) => {
          report.errors.push({ step: "fetch", source: "pinterest", error: err.message });
          return { source: "pinterest", items: [] };
        })
    );
  }

  if (enableSocial) {
    fetchPromises.push(
      fetchSocialTrends()
        .then((items) => ({ source: "social", items }))
        .catch((err) => {
          report.errors.push({ step: "fetch", source: "social", error: err.message });
          return { source: "social", items: [] };
        })
    );
  }

  const fetchResults = await Promise.all(fetchPromises);

  // Combine all fetched items
  let allItems = [];
  for (const result of fetchResults) {
    report.sources[result.source] = result.items.length;
    allItems.push(...result.items);
  }

  logger.info(`[pipeline] STEP 1 DONE — ${allItems.length} total raw items`, report.sources);

  if (allItems.length === 0) {
    logger.info("[pipeline] No items fetched from any source. Pipeline done.");
    report.duration = Date.now() - startTime;
    return report;
  }

  // ──────────────────────────────────────────────
  // STEP 2: DEDUPLICATE against Firestore
  // ──────────────────────────────────────────────
  logger.info("[pipeline] STEP 2/4 — DEDUPLICATING...");

  const existingUrls = await loadExistingUrls();
  const uniqueItems = deduplicateItems(allItems, existingUrls);

  report.dedup = {
    before: allItems.length,
    after: uniqueItems.length,
    removed: allItems.length - uniqueItems.length,
  };

  logger.info(`[pipeline] STEP 2 DONE — ${uniqueItems.length} new items (${report.dedup.removed} duplicates removed)`);

  if (uniqueItems.length === 0) {
    logger.info("[pipeline] All items were duplicates. Pipeline done.");
    report.duration = Date.now() - startTime;
    await updateConfigTimestamp(report);
    return report;
  }

  // ──────────────────────────────────────────────
  // STEP 3: AI PROCESSING with Gemini
  // ──────────────────────────────────────────────
  logger.info("[pipeline] STEP 3/4 — AI PROCESSING with Gemini...");

  let processedItems;
  try {
    processedItems = await processAllWithAI(uniqueItems);
    report.ai = {
      total: processedItems.length,
      aiProcessed: processedItems.filter((i) => i._aiProcessed).length,
      fallback: processedItems.filter((i) => i._aiFallback).length,
    };
  } catch (error) {
    logger.error("[pipeline] AI processing failed completely", { error: error.message });
    report.errors.push({ step: "ai", error: error.message });
    // Use fallback for all items
    processedItems = uniqueItems.map((item) => ({
      ...item,
      bulletPoints: [item.rawDescription?.substring(0, 120) || "Ver artículo original"],
      category: item.defaultCategory || "Inspiración",
      trendScore: 50,
      _aiProcessed: false,
      _aiFallback: true,
    }));
    report.ai = { total: processedItems.length, aiProcessed: 0, fallback: processedItems.length };
  }

  logger.info(`[pipeline] STEP 3 DONE — ${report.ai.aiProcessed} AI-processed, ${report.ai.fallback} fallback`);

  // ──────────────────────────────────────────────
  // STEP 4: STORE to Firestore
  // ──────────────────────────────────────────────
  logger.info("[pipeline] STEP 4/4 — WRITING TO FIRESTORE...");

  const storeResult = await writeToFirestore(processedItems);
  report.storage = storeResult;

  logger.info(`[pipeline] STEP 4 DONE — ${storeResult.written} written, ${storeResult.errors} errors`);

  // ──────────────────────────────────────────────
  // UPDATE CONFIG
  // ──────────────────────────────────────────────
  await updateConfigTimestamp(report);

  report.duration = Date.now() - startTime;

  logger.info("═══════════════════════════════════════════════════");
  logger.info("[pipeline] ✓ PIPELINE COMPLETE", {
    duration: `${(report.duration / 1000).toFixed(1)}s`,
    newTrends: storeResult.written,
    sources: report.sources,
    errors: report.errors.length,
  });
  logger.info("═══════════════════════════════════════════════════");

  return report;
}

/**
 * Updates the config document with last fetch timestamp and report.
 * @param {Object} report - Pipeline execution report.
 */
async function updateConfigTimestamp(report) {
  try {
    await db.collection("config").doc("app").set(
      {
        lastFetchAt: FieldValue.serverTimestamp(),
        lastFetchReport: {
          ...report,
          completedAt: new Date().toISOString(),
        },
      },
      { merge: true }
    );
  } catch (error) {
    logger.warn("[pipeline] Could not update config timestamp", { error: error.message });
  }
}

// ============================================================
// CLOUD FUNCTIONS
// ============================================================

/**
 * Scheduled daily ingestion — runs at 06:00 AM Argentina (UTC-3).
 * Cron expression: "0 9 * * *" = 09:00 UTC = 06:00 ART
 */
const dailyTrendIngestion = onSchedule(
  {
    schedule: "0 9 * * *", // 06:00 AM Argentina (UTC-3)
    region: "us-central1",
    timeoutSeconds: 540,   // 9 minutes (max for v2 scheduled)
    memory: "512MiB",
    timeZone: "America/Argentina/Buenos_Aires",
  },
  async () => {
    logger.info("[dailyTrendIngestion] Scheduled run triggered");
    const report = await runPipeline({
      hoursAgo: 26, // 24h + 2h buffer for timezone edge cases
    });
    logger.info("[dailyTrendIngestion] Report:", report);
  }
);

/**
 * Manual trigger — callable function to run the pipeline on demand.
 * Useful for testing and initial data population.
 */
const triggerIngestion = onCall(
  {
    region: "us-central1",
    timeoutSeconds: 540,
    memory: "512MiB",
  },
  async (request) => {
    logger.info("[triggerIngestion] Manual run triggered", {
      auth: request.auth?.uid || "anonymous",
    });

    const options = request.data || {};
    const report = await runPipeline({
      hoursAgo: options.hoursAgo || 48, // Wider window for manual runs
      enablePinterest: options.enablePinterest !== false,
      enableSocial: options.enableSocial !== false,
    });

    return report;
  }
);

module.exports = {
  dailyTrendIngestion,
  triggerIngestion,
  // Exported for testing
  _runPipeline: runPipeline,
  _loadExistingUrls: loadExistingUrls,
  _deduplicateItems: deduplicateItems,
  _toFirestoreDocument: toFirestoreDocument,
  _writeToFirestore: writeToFirestore,
};
