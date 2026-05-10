/**
 * Share Trend by Email — Callable Cloud Function.
 *
 * Sends a trend's details to Delfina's email.
 * The recipient email is read from Firestore config/app document,
 * with a fallback to the DELFINA_EMAIL environment variable.
 *
 * Uses Nodemailer with Gmail App Password for sending.
 *
 * @input  { trendId: string }
 * @output { success: boolean, message: string }
 */
const { onCall } = require("firebase-functions/v2/https");
const { defineString } = require("firebase-functions/params");
const nodemailer = require("nodemailer");
const { db } = require("../config/firebase");
const { withErrorHandling, HttpsError } = require("../utils/errorHandler");
const { requireString, requireDocumentExists } = require("../utils/validators");

// --- Environment Params ---
const GMAIL_USER = defineString("GMAIL_USER", {
  description: "Gmail address used to send emails",
  default: "facundomatiasrios108@gmail.com",
});
const GMAIL_APP_PASSWORD = defineString("GMAIL_APP_PASSWORD", {
  description: "Gmail App Password (not your regular password)",
});
const DELFINA_EMAIL = defineString("DELFINA_EMAIL", {
  description: "Delfina's email (recipient)",
  default: "facundomatiasrios108@gmail.com",
});

/**
 * Builds a monochromatic editorial HTML email template.
 * Matches the Trend Curator design system aesthetic.
 */
function buildEmailTemplate(trend) {
  const { title, summary, bulletPoints, imageUrl, sourceUrl, sourceName, category, season } = trend;

  const bulletHtml = (bulletPoints || [])
    .map((bp) => `<li style="margin-bottom: 8px; color: #4a4a4a;">${bp}</li>`)
    .join("");

  const seasonTag = season ? `<span style="display:inline-block;padding:4px 12px;border:1px solid #e5e5e5;font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:#666;margin-left:8px;">${season}</span>` : "";
  const categoryTag = category ? `<span style="display:inline-block;padding:4px 12px;border:1px solid #e5e5e5;font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:#666;">${category}</span>` : "";

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin:0;padding:0;background-color:#f9f9f9;font-family:'Inter',Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f9f9f9;padding:40px 20px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background-color:#ffffff;max-width:600px;">
          
          <!-- Header -->
          <tr>
            <td style="padding:32px 40px 24px;border-bottom:1px solid #e5e5e5;">
              <p style="margin:0;font-size:11px;letter-spacing:0.15em;text-transform:uppercase;color:#999;font-weight:600;">
                Trend Curator
              </p>
            </td>
          </tr>

          <!-- Hero Image -->
          ${imageUrl ? `
          <tr>
            <td style="padding:0;">
              <img src="${imageUrl}" alt="${title}" width="600" style="display:block;width:100%;height:auto;object-fit:cover;max-height:400px;" />
            </td>
          </tr>` : ""}

          <!-- Content -->
          <tr>
            <td style="padding:32px 40px;">
              <!-- Tags -->
              <div style="margin-bottom:16px;">
                ${categoryTag}${seasonTag}
              </div>
              
              <!-- Title -->
              <h1 style="margin:0 0 16px;font-size:24px;font-weight:400;line-height:1.2;letter-spacing:-0.02em;color:#1a1c1c;">
                ${title}
              </h1>
              
              ${sourceName ? `<p style="margin:0 0 24px;font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:#999;">Source: ${sourceName}</p>` : ""}

              <!-- Summary -->
              ${summary ? `<p style="margin:0 0 24px;font-size:16px;line-height:1.6;color:#1a1c1c;">${summary}</p>` : ""}

              <!-- Bullet Points -->
              ${bulletHtml ? `
              <div style="margin-bottom:24px;">
                <p style="margin:0 0 12px;font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:#999;font-weight:600;">
                  Why It's Relevant
                </p>
                <ul style="margin:0;padding-left:20px;font-size:14px;line-height:1.6;">
                  ${bulletHtml}
                </ul>
              </div>` : ""}

              <!-- CTA -->
              ${sourceUrl ? `
              <a href="${sourceUrl}" target="_blank" style="display:inline-block;padding:14px 32px;background-color:#1a1c1c;color:#ffffff;text-decoration:none;font-size:12px;letter-spacing:0.1em;text-transform:uppercase;font-weight:600;">
                Explore →
              </a>` : ""}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:24px 40px;border-top:1px solid #e5e5e5;">
              <p style="margin:0;font-size:11px;color:#999;letter-spacing:0.02em;">
                Curated by Trend Curator · Sent automatically
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

const shareTrendByEmail = onCall(
  { region: "us-central1" },
  withErrorHandling("shareTrendByEmail", async (request) => {
    const { trendId } = request.data;

    // --- Validation ---
    requireString(trendId, "trendId");

    // --- Get trend data ---
    const trendRef = db.collection("trends").doc(trendId);
    const trendSnap = await trendRef.get();
    requireDocumentExists(trendSnap, "trends", trendId);

    const trendData = trendSnap.data();

    // --- Determine recipient email ---
    let recipientEmail = DELFINA_EMAIL.value();

    // Try to read from Firestore config (overrides env var)
    try {
      const configSnap = await db.collection("config").doc("app").get();
      if (configSnap.exists && configSnap.data().delfinaEmail) {
        recipientEmail = configSnap.data().delfinaEmail;
      }
    } catch (configError) {
      // Fallback to env var — already set above
    }

    // --- Build email ---
    const htmlContent = buildEmailTemplate(trendData);

    // --- Create transporter ---
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: GMAIL_USER.value(),
        pass: GMAIL_APP_PASSWORD.value(),
      },
    });

    // --- Send email ---
    try {
      await transporter.sendMail({
        from: `"Trend Curator" <${GMAIL_USER.value()}>`,
        to: recipientEmail,
        subject: `Trend Curator — ${trendData.title}`,
        html: htmlContent,
      });

      return {
        success: true,
        message: `Trend "${trendData.title}" sent to ${recipientEmail}`,
      };
    } catch (emailError) {
      throw new HttpsError(
        "internal",
        `Failed to send email: ${emailError.message}`
      );
    }
  })
);

module.exports = { shareTrendByEmail };
