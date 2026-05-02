/**
 * reCAPTCHA v3 Utilities
 * Handles verification of reCAPTCHA tokens
 */

export async function verifyRecaptchaToken(token) {
  const secretKey = process.env.RECAPTCHA_SECRET_KEY;
  const scoreThreshold = parseFloat(process.env.RECAPTCHA_SCORE_THRESHOLD || "0.5");

  if (!secretKey || !token) {
    return {
      success: false,
      message: "reCAPTCHA configuration or token missing"
    };
  }

  try {
    const response = await fetch("https://www.google.com/recaptcha/api/siteverify", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: `secret=${secretKey}&response=${token}`,
      signal: AbortSignal.timeout(5000)
    });

    const data = await response.json();

    if (!data.success) {
      return {
        success: false,
        message: "reCAPTCHA verification failed",
        errors: data["error-codes"] || []
      };
    }

    // Check score threshold for reCAPTCHA v3
    if (data.score < scoreThreshold) {
      return {
        success: false,
        message: "reCAPTCHA score too low (suspected bot activity)",
        score: data.score
      };
    }

    return {
      success: true,
      score: data.score,
      action: data.action,
      challengeTs: data.challenge_ts,
      hostname: data.hostname
    };
  } catch (error) {
    return {
      success: false,
      message: "reCAPTCHA verification error: " + error.message
    };
  }
}

export function getRecaptchaSiteKey() {
  return process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY || "";
}

export function isRecaptchaEnabled() {
  return !!(process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY && process.env.RECAPTCHA_SECRET_KEY);
}
