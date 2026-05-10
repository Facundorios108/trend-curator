/**
 * RSS Fetcher — Data Ingestion Source Module.
 *
 * Connects to fashion editorial RSS feeds and extracts the latest articles.
 * Each feed is isolated in its own try/catch — one failing feed doesn't
 * kill the entire ingestion cycle.
 *
 * Supported feeds:
 *   - Business of Fashion (BoF)
 *   - Vogue (Fashion News)
 *   - Highsnobiety (Streetwear)
 *   - Hypebeast (Streetwear/Culture)
 *
 * @module ingestion/sources/rssFetcher
 */
const RSSParser = require("rss-parser");
const { logger } = require("firebase-functions/v2");

const parser = new RSSParser({
  timeout: 15000, // 15s timeout per feed
  headers: {
    "User-Agent": "TrendCurator/2.0 (Fashion Research Bot)",
    Accept: "application/rss+xml, application/xml, text/xml",
  },
  customFields: {
    item: [
      ["media:content", "mediaContent", { keepArray: false }],
      ["media:thumbnail", "mediaThumbnail", { keepArray: false }],
      ["enclosure", "enclosure"],
    ],
  },
});

// ============================================================
// FEED REGISTRY
// Each entry defines a source with its URL, name, and item limit.
// Add new RSS sources here — no other code changes needed.
// ============================================================

const RSS_FEEDS = [
  {
    id: "bof",
    name: "Business of Fashion",
    url: "https://www.businessoffashion.com/rss/",
    maxItems: 5,
    defaultCategory: "Negocio",
  },
  {
    id: "vogue",
    name: "Vogue",
    url: "https://www.vogue.com/feed/rss",
    maxItems: 5,
    defaultCategory: "Inspiración",
  },
  {
    id: "highsnobiety",
    name: "Highsnobiety",
    url: "https://www.highsnobiety.com/feed/",
    maxItems: 5,
    defaultCategory: "Inspiración",
  },
  {
    id: "hypebeast",
    name: "Hypebeast",
    url: "https://hypebeast.com/feed",
    maxItems: 5,
    defaultCategory: "Inspiración",
  },
];

/**
 * Extracts the best available image URL from an RSS item.
 * RSS feeds are inconsistent — images can be in different fields.
 *
 * Priority: media:content → media:thumbnail → enclosure → og:image in content → ""
 *
 * @param {Object} item - RSS parser item.
 * @returns {string} Best image URL found, or empty string.
 */
function extractImageUrl(item) {
  // 1. media:content (most common in editorial feeds)
  if (item.mediaContent && item.mediaContent.$) {
    return item.mediaContent.$.url || "";
  }

  // 2. media:thumbnail
  if (item.mediaThumbnail && item.mediaThumbnail.$) {
    return item.mediaThumbnail.$.url || "";
  }

  // 3. enclosure (used by some Wordpress feeds)
  if (item.enclosure && item.enclosure.url) {
    return item.enclosure.url;
  }

  // 4. Try to extract from content/description HTML
  const htmlContent = item["content:encoded"] || item.content || item.contentSnippet || "";
  const imgMatch = htmlContent.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (imgMatch && imgMatch[1]) {
    return imgMatch[1];
  }

  return "";
}

/**
 * Strips HTML tags and trims whitespace from a string.
 * @param {string} html - HTML string.
 * @returns {string} Clean text.
 */
function stripHtml(html) {
  if (!html) return "";
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Checks if an RSS item was published within the last N hours.
 * @param {Object} item - RSS parser item with pubDate or isoDate.
 * @param {number} hoursAgo - Number of hours to look back.
 * @returns {boolean} True if the item is recent enough.
 */
function isRecent(item, hoursAgo = 24) {
  const pubDate = item.isoDate || item.pubDate;
  if (!pubDate) return true; // If no date, include it (conservative)

  const publishedAt = new Date(pubDate);
  const cutoff = new Date(Date.now() - hoursAgo * 60 * 60 * 1000);

  return publishedAt >= cutoff;
}

/**
 * Fetches and parses a single RSS feed.
 * Isolated error handling — a failing feed returns empty array.
 *
 * @param {Object} feedConfig - Feed configuration from RSS_FEEDS registry.
 * @param {number} hoursAgo - Only include items from the last N hours.
 * @returns {Promise<Array<Object>>} Array of raw trend objects.
 */
async function fetchSingleFeed(feedConfig, hoursAgo = 24) {
  const { id, name, url, maxItems, defaultCategory } = feedConfig;

  try {
    logger.info(`[rssFetcher] Fetching ${name} from ${url}`);
    const feed = await parser.parseURL(url);

    if (!feed || !feed.items || feed.items.length === 0) {
      logger.warn(`[rssFetcher] ${name}: No items returned`);
      return [];
    }

    logger.info(`[rssFetcher] ${name}: ${feed.items.length} total items found`);

    // Filter recent items and limit
    const recentItems = feed.items
      .filter((item) => isRecent(item, hoursAgo))
      .slice(0, maxItems);

    logger.info(`[rssFetcher] ${name}: ${recentItems.length} items after recency filter (${hoursAgo}h)`);

    // Normalize to our internal raw format
    return recentItems.map((item) => ({
      title: item.title || "Untitled",
      rawDescription: stripHtml(item.contentSnippet || item.content || item.description || ""),
      fullContent: stripHtml(item["content:encoded"] || item.content || item.description || ""),
      imageUrl: extractImageUrl(item),
      sourceUrl: item.link || "",
      sourceName: name,
      sourceId: id,
      publishedAt: item.isoDate || item.pubDate || new Date().toISOString(),
      defaultCategory,
      _needsAiProcessing: true,
    }));
  } catch (error) {
    logger.error(`[rssFetcher] FAILED to fetch ${name}`, {
      url,
      error: error.message,
      code: error.code || "UNKNOWN",
    });
    return []; // Don't kill the pipeline
  }
}

/**
 * Fetches all RSS sources in parallel.
 * Each feed is independent — failures are logged but don't block others.
 *
 * @param {number} hoursAgo - Only include items from the last N hours.
 * @param {string[]} enabledFeeds - Optional array of feed IDs to fetch.
 *                                   If empty/null, fetches all registered feeds.
 * @returns {Promise<Array<Object>>} Combined array of raw trend objects from all feeds.
 */
async function fetchAllRSSFeeds(hoursAgo = 24, enabledFeeds = null) {
  const feedsToFetch = enabledFeeds
    ? RSS_FEEDS.filter((f) => enabledFeeds.includes(f.id))
    : RSS_FEEDS;

  logger.info(`[rssFetcher] Starting parallel fetch of ${feedsToFetch.length} feeds`, {
    feeds: feedsToFetch.map((f) => f.id),
  });

  // Parallel fetch with Promise.allSettled (never rejects)
  const results = await Promise.allSettled(
    feedsToFetch.map((feed) => fetchSingleFeed(feed, hoursAgo))
  );

  // Collect results and log failures
  const allItems = [];
  const report = { succeeded: [], failed: [] };

  results.forEach((result, index) => {
    const feedConfig = feedsToFetch[index];
    if (result.status === "fulfilled") {
      allItems.push(...result.value);
      report.succeeded.push({ source: feedConfig.name, items: result.value.length });
    } else {
      report.failed.push({ source: feedConfig.name, error: result.reason?.message });
    }
  });

  logger.info("[rssFetcher] Parallel fetch completed", {
    totalItems: allItems.length,
    succeeded: report.succeeded.length,
    failed: report.failed.length,
    details: report,
  });

  return allItems;
}

module.exports = {
  fetchAllRSSFeeds,
  fetchSingleFeed,
  RSS_FEEDS,
  // Exported for testing
  _extractImageUrl: extractImageUrl,
  _stripHtml: stripHtml,
  _isRecent: isRecent,
};
