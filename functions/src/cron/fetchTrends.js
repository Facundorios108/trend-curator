/**
 * Scheduled Trend Fetcher — Cron Cloud Function.
 *
 * Runs on a schedule to fetch new fashion trends from various sources,
 * normalize them, and save to Firestore.
 *
 * Architecture: Strategy pattern — each source is a fetcher function
 * that returns an array of normalized trend objects.
 * Easy to add new sources without modifying the core logic.
 *
 * @schedule "every 6 hours"
 */
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { logger } = require("firebase-functions/v2");
const { db } = require("../config/firebase");
const { FieldValue } = require("firebase-admin/firestore");

// ============================================================
// SOURCE FETCHERS (Strategy Pattern)
// Each function returns an array of normalized trend objects.
// Add new sources by creating a new function and registering it.
// ============================================================

/**
 * Mock/simulated trend fetcher for development.
 * Replace with real API calls or RSS parsing.
 * @returns {Promise<Array>} Array of raw trend objects.
 */
async function fetchMockTrends() {
  // Simulated trends — replace with actual API/scraper calls
  const mockTrends = [
    {
      title: "Deconstructed Denim Renaissance",
      summary: "Raw edges and unfinished hems redefine luxury casualwear.",
      bulletPoints: [
        "Major houses showing deconstructed denim on SS26 runways",
        "Consumer search volume for 'raw denim' up 340% YoY",
        "Crossover between workwear heritage and high fashion",
      ],
      imageUrl: "https://images.unsplash.com/photo-1542272604-787c3835535d?w=800",
      sourceUrl: "https://www.vogue.com/article/denim-trends",
      sourceName: "Vogue",
      category: "Denim",
      season: "SS26",
      tags: ["denim", "deconstructed", "casualwear", "trending"],
      isTrending: true,
      trendScore: 92,
    },
    {
      title: "Chromatic Minimalism",
      summary: "Monochrome palettes with a single accent color dominate.",
      bulletPoints: [
        "Color-blocking evolves into tonal dressing",
        "Pantone's influence pushes designers toward intentional restraint",
        "Retail data shows 28% increase in single-color outfit purchases",
      ],
      imageUrl: "https://images.unsplash.com/photo-1558618666-fcd25c85f82e?w=800",
      sourceUrl: "https://www.elle.com/fashion/trends/chromatic",
      sourceName: "Elle",
      category: "Color Theory",
      season: "AW26",
      tags: ["minimalism", "color", "monochrome"],
      isTrending: false,
      trendScore: 78,
    },
    {
      title: "Sculptural Knitwear",
      summary: "3D knitting techniques create architectural silhouettes.",
      bulletPoints: [
        "Technology-driven fabrication meets artisanal craft",
        "Issey Miyake and Loewe leading the sculptural knitwear movement",
        "Sustainability benefits of zero-waste knitting gaining attention",
      ],
      imageUrl: "https://images.unsplash.com/photo-1434389677669-e08b4cda3a00?w=800",
      sourceUrl: "https://www.harpersbazaar.com/knitwear-trends",
      sourceName: "Harper's Bazaar",
      category: "Knitwear",
      season: "AW26",
      tags: ["knitwear", "sculptural", "3D", "sustainable"],
      isTrending: true,
      trendScore: 85,
    },
  ];

  return mockTrends;
}

// --- Register all source fetchers here ---
// Add new sources by creating a fetcher function above and adding it to this map.
const SOURCE_FETCHERS = {
  mock: fetchMockTrends,
  // vogue: fetchFromVogueRSS,
  // elle: fetchFromElleAPI,
  // wwd: fetchFromWWD,
  // businessOfFashion: fetchFromBoF,
};

/**
 * Normalizes a raw trend object into the Firestore schema.
 * @param {Object} raw - Raw trend data from a source.
 * @returns {Object} Normalized trend document.
 */
function normalizeTrend(raw) {
  return {
    title: raw.title || "Untitled Trend",
    summary: raw.summary || "",
    bulletPoints: raw.bulletPoints || [],
    imageUrl: raw.imageUrl || "",
    sourceUrl: raw.sourceUrl || "",
    sourceName: raw.sourceName || "Unknown",
    category: raw.category || "Uncategorized",
    season: raw.season || null,
    tags: raw.tags || [],
    isTrending: raw.isTrending || false,
    trendScore: raw.trendScore || 50,
    isSaved: false,
    status: "published",
    publishedAt: FieldValue.serverTimestamp(),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };
}

/**
 * Checks if a trend with the same sourceUrl already exists.
 * @param {string} sourceUrl - The source URL to check.
 * @returns {Promise<boolean>} True if a duplicate exists.
 */
async function isDuplicate(sourceUrl) {
  if (!sourceUrl) return false;

  const snapshot = await db
    .collection("trends")
    .where("sourceUrl", "==", sourceUrl)
    .limit(1)
    .get();

  return !snapshot.empty;
}

// ============================================================
// MAIN SCHEDULED FUNCTION
// ============================================================

const scheduledFetchTrends = onSchedule(
  {
    schedule: "every 6 hours",
    region: "us-central1",
    timeoutSeconds: 120,
    memory: "256MiB",
  },
  async (event) => {
    logger.info("[scheduledFetchTrends] Starting scheduled trend fetch...");

    let totalNew = 0;
    let totalSkipped = 0;
    const errors = [];

    // --- Read enabled sources from config ---
    let enabledSources = ["mock"]; // Default to mock
    try {
      const configSnap = await db.collection("config").doc("app").get();
      if (configSnap.exists && configSnap.data().enabledSources) {
        enabledSources = configSnap.data().enabledSources;
      }
    } catch (configError) {
      logger.warn("[scheduledFetchTrends] Could not read config, using defaults");
    }

    // --- Fetch from each enabled source ---
    for (const sourceName of enabledSources) {
      const fetcher = SOURCE_FETCHERS[sourceName];
      if (!fetcher) {
        logger.warn(`[scheduledFetchTrends] Unknown source: "${sourceName}", skipping`);
        continue;
      }

      try {
        logger.info(`[scheduledFetchTrends] Fetching from: ${sourceName}`);
        const rawTrends = await fetcher();

        for (const raw of rawTrends) {
          // Check for duplicates
          const duplicate = await isDuplicate(raw.sourceUrl);
          if (duplicate) {
            totalSkipped++;
            logger.info(`[scheduledFetchTrends] Skipping duplicate: "${raw.title}"`);
            continue;
          }

          // Normalize and save
          const normalized = normalizeTrend(raw);
          await db.collection("trends").add(normalized);
          totalNew++;
        }
      } catch (sourceError) {
        logger.error(`[scheduledFetchTrends] Error fetching from ${sourceName}`, {
          error: sourceError.message,
        });
        errors.push({ source: sourceName, error: sourceError.message });
      }
    }

    // --- Update last fetch timestamp ---
    try {
      await db.collection("config").doc("app").set(
        { lastFetchAt: FieldValue.serverTimestamp() },
        { merge: true }
      );
    } catch (updateError) {
      logger.warn("[scheduledFetchTrends] Could not update lastFetchAt");
    }

    // --- Summary ---
    logger.info("[scheduledFetchTrends] Completed", {
      newTrends: totalNew,
      skipped: totalSkipped,
      errors: errors.length,
      sources: enabledSources,
    });
  }
);

module.exports = { scheduledFetchTrends };
