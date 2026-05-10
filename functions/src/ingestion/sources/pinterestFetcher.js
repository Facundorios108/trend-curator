/**
 * Pinterest Fetcher — Data Ingestion Source Module.
 *
 * Connects to Pinterest data via RapidAPI to capture trending fashion
 * pins under specific keywords. Uses the "Pinterest API" endpoint
 * available on RapidAPI marketplace.
 *
 * For MVP: Configured to work with any RapidAPI Pinterest endpoint.
 * The RAPIDAPI_KEY is stored as a Firebase environment param.
 *
 * @module ingestion/sources/pinterestFetcher
 */
const axios = require("axios");
const { defineString } = require("firebase-functions/params");
const { logger } = require("firebase-functions/v2");

// --- Environment Params ---
const RAPIDAPI_KEY = defineString("RAPIDAPI_KEY", {
  description: "RapidAPI key for Pinterest and social media APIs",
  default: "",
});

// ============================================================
// CONFIGURATION
// ============================================================

/**
 * Fashion keywords to search on Pinterest.
 * Rotated daily to get diverse results.
 */
const PINTEREST_KEYWORDS = [
  "Fashion Trends 2026",
  "Embroidery techniques fashion",
  "New textiles innovation",
  "Sustainable fashion design",
  "Avant garde fashion",
  "Streetwear trends 2026",
  "Fashion color palettes",
  "Couture techniques",
  "Fashion silhouettes trending",
  "Independent fashion designer",
];

/**
 * Gets today's keyword rotation (2 keywords per day, rotating daily).
 * @returns {string[]} Array of 2-3 keywords to search today.
 */
function getTodayKeywords() {
  const dayOfYear = Math.floor(
    (Date.now() - new Date(new Date().getFullYear(), 0, 0)) / (1000 * 60 * 60 * 24)
  );
  const startIdx = (dayOfYear * 2) % PINTEREST_KEYWORDS.length;

  const keywords = [];
  for (let i = 0; i < 2; i++) {
    keywords.push(PINTEREST_KEYWORDS[(startIdx + i) % PINTEREST_KEYWORDS.length]);
  }
  return keywords;
}

/**
 * Fetches trending pins from Pinterest via RapidAPI.
 *
 * @param {string} keyword - Search keyword.
 * @param {number} limit - Max pins to return.
 * @returns {Promise<Array<Object>>} Array of raw trend objects.
 */
async function searchPinterestPins(keyword, limit = 5) {
  const apiKey = RAPIDAPI_KEY.value();

  if (!apiKey) {
    logger.warn("[pinterestFetcher] RAPIDAPI_KEY not configured, returning empty");
    return [];
  }

  try {
    logger.info(`[pinterestFetcher] Searching Pinterest for: "${keyword}"`);

    const response = await axios.get("https://pinterest-scraper5.p.rapidapi.com/search", {
      params: {
        query: keyword,
        limit: limit.toString(),
      },
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": "pinterest-scraper5.p.rapidapi.com",
      },
      timeout: 20000, // 20s timeout
    });

    const data = response.data;

    // Handle different API response shapes
    const pins = Array.isArray(data) ? data : data?.pins || data?.results || data?.data || [];

    if (!pins || pins.length === 0) {
      logger.warn(`[pinterestFetcher] No pins found for: "${keyword}"`);
      return [];
    }

    logger.info(`[pinterestFetcher] Found ${pins.length} pins for: "${keyword}"`);

    return pins.slice(0, limit).map((pin) => ({
      title: pin.title || pin.grid_title || pin.description?.substring(0, 80) || `Pinterest: ${keyword}`,
      rawDescription: pin.description || pin.grid_description || "",
      fullContent: pin.description || pin.rich_summary?.display_description || "",
      imageUrl: pin.images?.orig?.url ||
                pin.image_large_url ||
                pin.media?.images?.["736x"]?.url ||
                pin.image_medium_url ||
                "",
      sourceUrl: pin.link || `https://www.pinterest.com/pin/${pin.id || ""}`,
      sourceName: "Pinterest",
      sourceId: "pinterest",
      publishedAt: pin.created_at || new Date().toISOString(),
      defaultCategory: "Inspiración",
      searchKeyword: keyword,
      engagementScore: (pin.repin_count || 0) + (pin.like_count || 0) + (pin.comment_count || 0),
      _needsAiProcessing: true,
    }));
  } catch (error) {
    if (error.response) {
      logger.error(`[pinterestFetcher] API error for "${keyword}"`, {
        status: error.response.status,
        statusText: error.response.statusText,
        message: error.response.data?.message || "Unknown API error",
      });
    } else {
      logger.error(`[pinterestFetcher] Network error for "${keyword}"`, {
        message: error.message,
        code: error.code,
      });
    }
    return []; // Don't kill the pipeline
  }
}

/**
 * Fetches Pinterest trends across all today's keywords.
 * Each keyword is independent — failures don't block others.
 *
 * @param {number} pinsPerKeyword - Max pins per keyword.
 * @returns {Promise<Array<Object>>} Combined array of raw trend objects.
 */
async function fetchPinterestTrends(pinsPerKeyword = 3) {
  const apiKey = RAPIDAPI_KEY.value();
  if (!apiKey) {
    logger.info("[pinterestFetcher] Skipping Pinterest — RAPIDAPI_KEY not configured");
    return [];
  }

  const keywords = getTodayKeywords();
  logger.info(`[pinterestFetcher] Today's keywords: ${keywords.join(", ")}`);

  const results = await Promise.allSettled(
    keywords.map((kw) => searchPinterestPins(kw, pinsPerKeyword))
  );

  const allPins = [];
  results.forEach((result, idx) => {
    if (result.status === "fulfilled") {
      allPins.push(...result.value);
    } else {
      logger.warn(`[pinterestFetcher] Failed for keyword: "${keywords[idx]}"`, {
        error: result.reason?.message,
      });
    }
  });

  logger.info(`[pinterestFetcher] Total pins collected: ${allPins.length}`);
  return allPins;
}

module.exports = {
  fetchPinterestTrends,
  searchPinterestPins,
  PINTEREST_KEYWORDS,
  _getTodayKeywords: getTodayKeywords,
};
