/**
 * AI Processor — Trend Analysis via Google Gemini.
 *
 * Takes raw trend items and sends them to Gemini for analysis.
 * Returns structured JSON with actionable insights for a fashion designer.
 *
 * The prompt is specifically engineered for Delfina (independent fashion designer)
 * to extract:
 *   - 3 bullet points on how to apply the trend
 *   - Category classification (Técnica, Inspiración, Negocio, Silueta)
 *   - Viral score estimate (1-100)
 *
 * Rate limiting: Processes items sequentially with a configurable delay
 * to respect API quotas.
 *
 * @module ingestion/processing/aiProcessor
 */
const { GoogleGenerativeAI } = require("@google/generative-ai");
const { defineString } = require("firebase-functions/params");
const { logger } = require("firebase-functions/v2");

// --- Environment Params ---
const GEMINI_API_KEY = defineString("GEMINI_API_KEY", {
  description: "Google Gemini API key for trend analysis",
  default: "",
});

// ============================================================
// PROMPT ENGINEERING
// ============================================================

/**
 * The system prompt that shapes Gemini's persona and output format.
 * Focused on actionable insights for independent fashion designers.
 */
const SYSTEM_PROMPT = `Sos un analista de moda senior especializado en tendencias globales y su aplicación práctica para diseñadoras independientes de indumentaria.

Tu trabajo es analizar artículos, tendencias y contenido visual de moda y traducirlos en insights accionables.

REGLAS DE SALIDA:
- Respondé SIEMPRE en español.
- Devolvé ÚNICAMENTE un objeto JSON válido, sin texto adicional.
- No uses markdown, ni code blocks, ni explicaciones fuera del JSON.
- Los bullet points deben ser concisos (máximo 25 palabras cada uno).
- El viralScore debe reflejar qué tan relevante y actual es la tendencia.

FORMATO DE SALIDA (JSON):
{
  "summary": [
    "Bullet point 1: cómo aplicar esta tendencia en una marca independiente",
    "Bullet point 2: aspecto técnico o de diseño relevante",
    "Bullet point 3: oportunidad comercial o de diferenciación"
  ],
  "category": "Técnica|Inspiración|Negocio|Silueta",
  "viralScore": 75,
  "seasonTag": "SS26|AW26|Resort26|Pre-Fall26|Atemporal",
  "suggestedTags": ["tag1", "tag2", "tag3"]
}`;

/**
 * Builds the user prompt for a specific trend item.
 * @param {Object} item - Raw trend item with title, description, source.
 * @returns {string} User prompt string.
 */
function buildUserPrompt(item) {
  const contentText = item.fullContent || item.rawDescription || item.title;
  const truncatedContent = contentText.substring(0, 2000); // Limit token usage

  return `Analizá el siguiente artículo/tendencia de moda:

FUENTE: ${item.sourceName}
TÍTULO: ${item.title}
CONTENIDO:
${truncatedContent}

Devolvé el análisis como un objeto JSON siguiendo el formato especificado.`;
}

// ============================================================
// GEMINI CLIENT
// ============================================================

let _genAI = null;
let _model = null;

/**
 * Lazy-initializes the Gemini client.
 * @returns {{ model: GenerativeModel }} The Gemini model instance.
 */
function getGeminiModel() {
  if (!_model) {
    const apiKey = GEMINI_API_KEY.value();
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY not configured");
    }
    _genAI = new GoogleGenerativeAI(apiKey);
    _model = _genAI.getGenerativeModel({
      model: "gemini-2.0-flash",
      generationConfig: {
        temperature: 0.4,     // Low creativity for consistent structure
        topP: 0.8,
        maxOutputTokens: 512, // JSON output is compact
        responseMimeType: "application/json",
      },
    });
  }
  return _model;
}

/**
 * Parses the AI response, handling edge cases in JSON extraction.
 * @param {string} responseText - Raw text from Gemini.
 * @returns {Object|null} Parsed JSON or null if parsing fails.
 */
function parseAIResponse(responseText) {
  try {
    // Direct JSON parse first
    return JSON.parse(responseText);
  } catch {
    // Try to extract JSON from markdown code blocks
    const jsonMatch = responseText.match(/```(?:json)?\s*\n?([\s\S]*?)\n?\s*```/);
    if (jsonMatch) {
      try {
        return JSON.parse(jsonMatch[1]);
      } catch {
        // Fall through
      }
    }

    // Try to find raw JSON object
    const objectMatch = responseText.match(/\{[\s\S]*\}/);
    if (objectMatch) {
      try {
        return JSON.parse(objectMatch[0]);
      } catch {
        // Fall through
      }
    }

    logger.warn("[aiProcessor] Could not parse AI response as JSON", {
      responseSnippet: responseText.substring(0, 200),
    });
    return null;
  }
}

// ============================================================
// MAIN PROCESSING
// ============================================================

/**
 * Processes a single trend item through Gemini.
 * Returns the original item enriched with AI analysis.
 *
 * @param {Object} item - Raw trend item.
 * @returns {Promise<Object>} Enriched trend item with AI fields.
 */
async function processItemWithAI(item) {
  try {
    const model = getGeminiModel();

    const result = await model.generateContent({
      contents: [
        { role: "user", parts: [{ text: SYSTEM_PROMPT }] },
        { role: "model", parts: [{ text: '{"ready": true}' }] },
        { role: "user", parts: [{ text: buildUserPrompt(item) }] },
      ],
    });

    const responseText = result.response.text();
    const analysis = parseAIResponse(responseText);

    if (!analysis) {
      logger.warn(`[aiProcessor] Failed to parse AI response for: "${item.title}"`);
      return enrichWithFallback(item);
    }

    // Validate the required fields
    const validCategories = ["Técnica", "Inspiración", "Negocio", "Silueta"];
    const category = validCategories.includes(analysis.category)
      ? analysis.category
      : item.defaultCategory || "Inspiración";

    const viralScore = typeof analysis.viralScore === "number"
      ? Math.min(100, Math.max(1, Math.round(analysis.viralScore)))
      : 50;

    return {
      ...item,
      bulletPoints: Array.isArray(analysis.summary) ? analysis.summary.slice(0, 3) : [],
      category,
      trendScore: viralScore,
      season: analysis.seasonTag || null,
      tags: Array.isArray(analysis.suggestedTags) ? analysis.suggestedTags : [],
      _needsAiProcessing: false,
      _aiProcessed: true,
    };
  } catch (error) {
    logger.error(`[aiProcessor] Gemini error for: "${item.title}"`, {
      error: error.message,
      code: error.code || "UNKNOWN",
    });
    return enrichWithFallback(item);
  }
}

/**
 * Fallback enrichment when AI processing fails.
 * Uses default values so the trend can still be saved.
 *
 * @param {Object} item - Raw trend item.
 * @returns {Object} Item with fallback values.
 */
function enrichWithFallback(item) {
  return {
    ...item,
    bulletPoints: [item.rawDescription?.substring(0, 120) || "Ver artículo original para más detalles"],
    category: item.defaultCategory || "Inspiración",
    trendScore: item.engagementScore
      ? Math.min(100, Math.round(item.engagementScore / 100))
      : 50,
    season: null,
    tags: [],
    _needsAiProcessing: false,
    _aiProcessed: false,
    _aiFallback: true,
  };
}

/**
 * Processes an array of trend items through Gemini.
 * Sequential processing with delay to respect rate limits.
 *
 * @param {Array<Object>} items - Array of raw trend items.
 * @param {number} delayMs - Delay between API calls (rate limiting).
 * @returns {Promise<Array<Object>>} Array of AI-enriched trend items.
 */
async function processAllWithAI(items, delayMs = 1500) {
  const apiKey = GEMINI_API_KEY.value();

  if (!apiKey) {
    logger.warn("[aiProcessor] GEMINI_API_KEY not configured — using fallback for all items");
    return items.map(enrichWithFallback);
  }

  logger.info(`[aiProcessor] Processing ${items.length} items with Gemini (delay: ${delayMs}ms)`);

  const processed = [];
  let aiSuccess = 0;
  let aiFallback = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    logger.info(`[aiProcessor] Processing ${i + 1}/${items.length}: "${item.title}"`);

    const result = await processItemWithAI(item);
    processed.push(result);

    if (result._aiProcessed) {
      aiSuccess++;
    } else {
      aiFallback++;
    }

    // Rate limiting delay (skip after last item)
    if (i < items.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  logger.info("[aiProcessor] Processing complete", {
    total: items.length,
    aiSuccess,
    aiFallback,
  });

  return processed;
}

module.exports = {
  processAllWithAI,
  processItemWithAI,
  // Exported for testing
  _buildUserPrompt: buildUserPrompt,
  _parseAIResponse: parseAIResponse,
  _enrichWithFallback: enrichWithFallback,
  SYSTEM_PROMPT,
};
