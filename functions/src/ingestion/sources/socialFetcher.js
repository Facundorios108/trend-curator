/**
 * Social Media Fetcher — Data Ingestion Source Module (Skeleton).
 *
 * Prepared structure for TikTok and Instagram trend ingestion
 * via RapidAPI scraping endpoints. Currently returns empty arrays
 * with full logging — ready to activate when API keys are configured.
 *
 * Endpoints are pre-configured for popular RapidAPI TikTok/Instagram
 * scraping services. Swap the host/path as needed for your subscription.
 *
 * @module ingestion/sources/socialFetcher
 */
const axios = require("axios");
const { defineString } = require("firebase-functions/params");
const { logger } = require("firebase-functions/v2");

// --- Environment Params ---
const RAPIDAPI_KEY = defineString("RAPIDAPI_KEY", {
  description: "RapidAPI key for social media APIs",
  default: "",
});

// ============================================================
// TIKTOK FETCHER (Skeleton)
// ============================================================

/**
 * Fetches trending TikTok posts for fashion hashtags.
 *
 * Uses the "TikTok Scraper" API on RapidAPI.
 * Configure RAPIDAPI_KEY and uncomment the active code to enable.
 *
 * @param {string[]} hashtags - Hashtags to search (without #).
 * @param {number} limit - Max posts per hashtag.
 * @returns {Promise<Array<Object>>} Array of raw trend objects.
 */
async function fetchTikTokTrends(
  hashtags = ["FashionInspo", "FashionTrends2026", "OOTD", "DesignerFashion"],
  limit = 3
) {
  const apiKey = RAPIDAPI_KEY.value();
  if (!apiKey) {
    logger.info("[socialFetcher:tiktok] Skipping — RAPIDAPI_KEY not configured");
    return [];
  }

  const allPosts = [];

  for (const hashtag of hashtags) {
    try {
      logger.info(`[socialFetcher:tiktok] Fetching #${hashtag}...`);

      const response = await axios.get(
        "https://tiktok-scraper2.p.rapidapi.com/hashtag/videos",
        {
          params: {
            hashtag: hashtag,
            count: limit.toString(),
          },
          headers: {
            "x-rapidapi-key": apiKey,
            "x-rapidapi-host": "tiktok-scraper2.p.rapidapi.com",
          },
          timeout: 20000,
        }
      );

      const videos = response.data?.data?.videos ||
                     response.data?.data?.items ||
                     response.data?.items ||
                     response.data?.videos ||
                     (Array.isArray(response.data) ? response.data : []);

      logger.info(`[socialFetcher:tiktok] #${hashtag}: ${videos.length} videos found`);

      const normalized = videos.slice(0, limit).map((video) => ({
        title: video.title || video.desc || `TikTok: #${hashtag}`,
        rawDescription: video.title || video.desc || "",
        fullContent: video.desc || video.title || "",
        imageUrl: video.cover || video.origin_cover || video.dynamic_cover || "",
        sourceUrl: video.play_url ||
                   `https://www.tiktok.com/@${video.author?.unique_id || "user"}/video/${video.video_id || video.id || ""}`,
        sourceName: "TikTok",
        sourceId: "tiktok",
        publishedAt: video.create_time
          ? new Date(video.create_time * 1000).toISOString()
          : new Date().toISOString(),
        defaultCategory: "Inspiración",
        searchKeyword: `#${hashtag}`,
        engagementScore:
          (video.digg_count || video.like_count || 0) +
          (video.share_count || 0) +
          (video.comment_count || 0),
        _needsAiProcessing: true,
      }));

      allPosts.push(...normalized);
    } catch (error) {
      logger.error(`[socialFetcher:tiktok] Error fetching #${hashtag}`, {
        error: error.message,
        status: error.response?.status,
      });
    }
  }

  return allPosts;
}

// ============================================================
// INSTAGRAM FETCHER (Skeleton)
// ============================================================

/**
 * Fetches trending Instagram posts for fashion hashtags.
 *
 * Uses the "Instagram Scraper" API on RapidAPI.
 * Configure RAPIDAPI_KEY and uncomment the active code to enable.
 *
 * @param {string[]} hashtags - Hashtags to search (without #).
 * @param {number} limit - Max posts per hashtag.
 * @returns {Promise<Array<Object>>} Array of raw trend objects.
 */
async function fetchInstagramTrends(
  hashtags = ["FashionInspo", "FashionDesigner", "CoutureFashion"],
  limit = 3
) {
  const apiKey = RAPIDAPI_KEY.value();
  if (!apiKey) {
    logger.info("[socialFetcher:instagram] Skipping — RAPIDAPI_KEY not configured");
    return [];
  }

  const allPosts = [];

  for (const hashtag of hashtags) {
    try {
      logger.info(`[socialFetcher:instagram] Fetching #${hashtag}...`);

      // ─── ACTIVATE WHEN READY ───────────────────────────────
      // Uncomment and adjust the endpoint/host to match your
      // RapidAPI Instagram subscription.
      //
      // const response = await axios.get(
      //   "https://instagram-scraper-api2.p.rapidapi.com/v1/hashtag",
      //   {
      //     params: {
      //       hashtag: hashtag,
      //     },
      //     headers: {
      //       "x-rapidapi-key": apiKey,
      //       "x-rapidapi-host": "instagram-scraper-api2.p.rapidapi.com",
      //     },
      //     timeout: 20000,
      //   }
      // );
      //
      // const posts = response.data?.data?.items || [];
      //
      // const normalized = posts.slice(0, limit).map((post) => ({
      //   title: (post.caption?.text || "").substring(0, 100) || `Instagram: #${hashtag}`,
      //   rawDescription: post.caption?.text || "",
      //   fullContent: post.caption?.text || "",
      //   imageUrl: post.image_versions2?.candidates?.[0]?.url || post.thumbnail_url || "",
      //   sourceUrl: `https://www.instagram.com/p/${post.code}/`,
      //   sourceName: "Instagram",
      //   sourceId: "instagram",
      //   publishedAt: new Date(post.taken_at * 1000).toISOString(),
      //   defaultCategory: "Inspiración",
      //   searchKeyword: `#${hashtag}`,
      //   engagementScore: (post.like_count || 0) + (post.comment_count || 0),
      //   _needsAiProcessing: true,
      // }));
      //
      // allPosts.push(...normalized);
      // ─── END ACTIVATE ──────────────────────────────────────

      logger.info(`[socialFetcher:instagram] #${hashtag} — skeleton mode, 0 items`);
    } catch (error) {
      logger.error(`[socialFetcher:instagram] Error fetching #${hashtag}`, {
        error: error.message,
      });
    }
  }

  return allPosts;
}

/**
 * Fetches all social media trends (TikTok + Instagram).
 * Designed to be called from the main pipeline.
 *
 * @returns {Promise<Array<Object>>} Combined array of raw trend objects.
 */
async function fetchSocialTrends() {
  const [tiktok, instagram] = await Promise.allSettled([
    fetchTikTokTrends(),
    fetchInstagramTrends(),
  ]);

  const results = [];

  if (tiktok.status === "fulfilled") results.push(...tiktok.value);
  if (instagram.status === "fulfilled") results.push(...instagram.value);

  logger.info(`[socialFetcher] Total social trends: ${results.length}`, {
    tiktok: tiktok.status === "fulfilled" ? tiktok.value.length : "failed",
    instagram: instagram.status === "fulfilled" ? instagram.value.length : "failed",
  });

  return results;
}

module.exports = {
  fetchSocialTrends,
  fetchTikTokTrends,
  fetchInstagramTrends,
};
