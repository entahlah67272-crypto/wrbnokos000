import sgMail from "@sendgrid/mail";
import { buildRequestMetadataEmailHtml } from "@/lib/request-metadata";
import { getConfiguredSiteUrl } from "@/lib/site-url";

if (process.env.SENDGRID_API_KEY) {
  sgMail.setApiKey(process.env.SENDGRID_API_KEY);
}

const templates = {
  id: {
    secureLabel: "Keamanan Akun",
    tagline: "Nomor virtual cepat, aman, dan siap pakai",
    supportTitle: "Butuh bantuan?",
    supportText: "Tim kami siap membantu lewat Gmail atau Telegram.",
    supportEmailLabel: "Gmail",
    supportTelegramLabel: "Telegram",
    greeting: "Halo",
    resetTitle: "Atur Ulang Kata Sandi",
    resetBody: "Kami menerima permintaan untuk membuat kata sandi baru pada akun ARYANOKOS Anda. Tekan tombol di bawah ini untuk melanjutkan proses dengan aman:",
    resetButton: "Buat Kata Sandi Baru",
    resetExpiry: "Demi keamanan akun Anda, tautan ini hanya aktif selama <strong>5 menit</strong>.",
    resetIgnore: "Bukan Anda yang meminta? Abaikan email ini. Akun Anda tetap aman selama tautan tidak digunakan.",
    
    changeEmailTitle: "Konfirmasi Email Baru",
    changeEmailBody: "Kami menerima permintaan untuk menautkan alamat email ini ke akun ARYANOKOS Anda. Konfirmasi perubahan melalui tombol berikut:",
    changeEmailButton: "Verifikasi Email Baru",
    changeEmailExpiry: "Tautan konfirmasi ini berlaku selama <strong>15 menit</strong>.",
    changeEmailIgnore: "Alamat email akun Anda belum berubah sampai proses konfirmasi selesai.",
    team: "Tim ARYANOKOS",

    verifyAccountTitle: "Aktivasi Akun ARYANOKOS",
    verifyAccountBody: "Selamat datang di ARYANOKOS. Tinggal satu langkah lagi untuk mengaktifkan akun Anda dan mulai menggunakan layanan nomor virtual kami:",
    verifyAccountButton: "Aktifkan Akun Saya",
    verifyAccountHelp: "Jika tombol tidak terbuka, salin dan tempel tautan ini di browser Anda:",
    verifyAccountIgnore: "Jika Anda tidak merasa mendaftar di ARYANOKOS, Anda dapat mengabaikan email ini.",
    requestInfoTitle: "Informasi Request",
    requestIpLabel: "IP",
    requestUserAgentLabel: "User-Agent",
    footerText: "ARYANOKOS menjaga proses akun Anda tetap praktis, aman, dan nyaman digunakan."
  },
  en: {
    secureLabel: "Account Security",
    tagline: "Fast, secure virtual numbers ready when you need them",
    supportTitle: "Need help?",
    supportText: "Our team is ready to help through Gmail or Telegram.",
    supportEmailLabel: "Gmail",
    supportTelegramLabel: "Telegram",
    greeting: "Hello",
    resetTitle: "Reset Your Password",
    resetBody: "We received a request to create a new password for your ARYANOKOS account. Use the button below to continue securely:",
    resetButton: "Create New Password",
    resetExpiry: "For your account security, this link is only active for <strong>5 minutes</strong>.",
    resetIgnore: "Didn't request this? You can ignore this email. Your account remains secure as long as the link is not used.",

    changeEmailTitle: "Confirm Your New Email",
    changeEmailBody: "We received a request to link this email address to your ARYANOKOS account. Confirm the change using the button below:",
    changeEmailButton: "Verify New Email",
    changeEmailExpiry: "This confirmation link is valid for <strong>15 minutes</strong>.",
    changeEmailIgnore: "Your account email will not change until the confirmation is complete.",
    team: "ARYANOKOS Team",

    verifyAccountTitle: "Activate Your ARYANOKOS Account",
    verifyAccountBody: "Welcome to ARYANOKOS. You are one step away from activating your account and using our virtual number services:",
    verifyAccountButton: "Activate My Account",
    verifyAccountHelp: "If the button does not open, copy and paste this link into your browser:",
    verifyAccountIgnore: "If you did not sign up for ARYANOKOS, you can safely ignore this email.",
    requestInfoTitle: "Request Info",
    requestIpLabel: "IP",
    requestUserAgentLabel: "User-Agent",
    footerText: "ARYANOKOS keeps your account experience practical, secure, and easy to use."
  }
};

const SUPPORT_EMAIL = "support@aryanokos.com";
const SUPPORT_TELEGRAM_URL = "https://t.me/siapta";
const LANGUAGE_COOKIE_NAME = "aryashop_ui_language";

export function normalizeEmailLanguage(value = "id") {
  const normalized = String(value || "").trim().toLowerCase();
  return normalized.startsWith("en") ? "en" : "id";
}

export function resolveEmailLanguage(...candidates) {
  for (const value of candidates) {
    const normalized = String(value || "").trim();
    if (normalized) {
      return normalizeEmailLanguage(normalized);
    }
  }

  return "id";
}

export function getEmailLanguageFromRequest(request) {
  const cookieValue = request?.cookies?.get?.(LANGUAGE_COOKIE_NAME)?.value;
  if (cookieValue) {
    return cookieValue;
  }

  const cookieHeader = String(request?.headers?.get?.("cookie") || "");
  const cookie = cookieHeader
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${LANGUAGE_COOKIE_NAME}=`));

  if (!cookie) {
    return "";
  }

  try {
    return decodeURIComponent(cookie.split("=").slice(1).join("="));
  } catch {
    return cookie.split("=").slice(1).join("=");
  }
}

function getTemplate(lang = "id") {
  return templates[normalizeEmailLanguage(lang)];
}

const EMAIL_STYLE = `
  background: #ecfdf5;
  padding: 40px 14px;
  font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
  color: #0f172a;
`;

const CARD_STYLE = `
  width: 100%;
  max-width: 580px;
  background-color: #ffffff;
  border: 1px solid #bbf7d0;
  border-radius: 18px;
  overflow: hidden;
  box-shadow: 0 20px 50px rgba(6, 78, 59, 0.14);
`;

const HEADER_STYLE = `
  background-color: #047857;
  background-image: linear-gradient(135deg, #064e3b 0%, #047857 52%, #22c55e 100%);
  padding: 38px 28px;
  text-align: center;
  color: #ffffff;
`;

const CONTENT_STYLE = `
  padding: 38px 32px;
  line-height: 1.75;
  font-size: 16px;
  color: #334155;
`;

export const BUTTON_STYLE = `
  display: inline-block;
  background-color: #16a34a;
  background-image: linear-gradient(135deg, #16a34a 0%, #059669 100%);
  color: #ffffff;
  padding: 16px 32px;
  text-decoration: none;
  border-radius: 999px;
  font-weight: bold;
  margin: 25px 0;
  box-shadow: 0 12px 24px rgba(22, 163, 74, 0.28);
`;

const FOOTER_STYLE = `
  text-align: center;
  padding: 20px;
  font-size: 12px;
  color: #64748b;
  line-height: 1.7;
`;

export const NOTICE_STYLE = `
  font-size: 14px;
  color: #166534;
  background: #f0fdf4;
  padding: 16px;
  border-radius: 12px;
  border: 1px solid #bbf7d0;
  border-left: 4px solid #16a34a;
`;

export const MUTED_TEXT_STYLE = `
  margin-bottom: 0;
  font-size: 14px;
  color: #64748b;
`;

export const LINK_BOX_STYLE = `
  font-size: 13px;
  color: #475569;
  background: #f0fdf4;
  padding: 18px;
  border-radius: 12px;
  border: 1px solid #bbf7d0;
  word-break: break-all;
`;

export const LINK_STYLE = `
  color: #047857;
  font-weight: 700;
  text-decoration: none;
`;

export function buildEmailWrapper(title, contentHtml, lang = "id") {
  const t = getTemplate(lang);
  const year = new Date().getFullYear();

  return `
    <div style="${EMAIL_STYLE}">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse: collapse; margin: 0; padding: 0;">
        <tr>
          <td align="center">
            <table role="presentation" cellpadding="0" cellspacing="0" style="${CARD_STYLE}">
              <tr>
                <td style="${HEADER_STYLE}">
                  <div style="display: inline-block; padding: 8px 14px; border: 1px solid rgba(255,255,255,0.35); border-radius: 999px; background: rgba(255,255,255,0.14); font-size: 11px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase;">
                    ${t.secureLabel}
                  </div>
                  <h1 style="margin: 18px 0 0; font-size: 28px; line-height: 1.2; letter-spacing: 0; color: #ffffff;">ARYANOKOS</h1>
                  <p style="margin: 10px 0 0; color: #dcfce7; font-size: 15px; font-weight: 600;">${title}</p>
                </td>
              </tr>
              <tr>
                <td style="${CONTENT_STYLE}">
                  ${contentHtml}
                </td>
              </tr>
              <tr>
                <td style="padding: 26px 32px 34px; text-align: center; border-top: 1px solid #dcfce7; background: #fbfefc;">
                  <p style="margin: 0; color: #475569; font-size: 13px; line-height: 1.7;">${t.footerText}</p>
                  <div style="margin-top: 22px; padding-top: 20px; border-top: 1px solid #dcfce7;">
                    <p style="margin: 0 0 6px; color: #064e3b; font-size: 14px; font-weight: 800;">${t.supportTitle}</p>
                    <p style="margin: 0 0 16px; color: #64748b; font-size: 13px; line-height: 1.6;">${t.supportText}</p>
                    <table role="presentation" cellpadding="0" cellspacing="0" align="center" style="border-collapse: collapse; margin: 0 auto;">
                      <tr>
                        <td style="padding: 0 5px 8px;">
                          <a href="mailto:${SUPPORT_EMAIL}" style="display: inline-block; color: #064e3b; background: #ffffff; border: 1px solid #bbf7d0; border-radius: 999px; padding: 10px 14px; font-size: 13px; font-weight: 800; text-decoration: none;">
                            <span style="display: inline-block; width: 22px; height: 22px; line-height: 22px; margin-right: 8px; border-radius: 50%; background: #dcfce7; color: #16a34a; text-align: center; font-size: 13px; font-weight: 900;">&#9993;</span>${t.supportEmailLabel}
                          </a>
                        </td>
                        <td style="padding: 0 5px 8px;">
                          <a href="${SUPPORT_TELEGRAM_URL}" style="display: inline-block; color: #064e3b; background: #ffffff; border: 1px solid #bbf7d0; border-radius: 999px; padding: 10px 14px; font-size: 13px; font-weight: 800; text-decoration: none;">
                            <span style="display: inline-block; width: 22px; height: 22px; line-height: 22px; margin-right: 8px; border-radius: 50%; background: #dcfce7; color: #16a34a; text-align: center; font-size: 13px; font-weight: 900;">&#10148;</span>${t.supportTelegramLabel}
                          </a>
                        </td>
                      </tr>
                    </table>
                  </div>
                </td>
              </tr>
            </table>
            <div style="${FOOTER_STYLE}">
              &copy; ${year} ARYANOKOS. All rights reserved.<br>
              ${t.tagline}
            </div>
          </td>
        </tr>
      </table>
    </div>
  `;
}

export function buildEmailRequestMetadataHtml(metadata, lang = "id") {
  const t = getTemplate(lang);
  return buildRequestMetadataEmailHtml(metadata, {
    title: t.requestInfoTitle,
    ipLabel: t.requestIpLabel,
    userAgentLabel: t.requestUserAgentLabel
  });
}

export async function sendResetPasswordEmail(to, name, resetLink, lang = "id", requestMetadata = null) {
  if (!process.env.SENDGRID_API_KEY) {
    console.warn("[Email] SENDGRID_API_KEY tidak dikonfigurasi.");
    return;
  }

  const t = getTemplate(lang);
  const content = `
    <h2 style="margin-top: 0; margin-bottom: 14px; color: #064e3b; font-size: 24px; line-height: 1.3;">${t.greeting} ${name},</h2>
    <p style="margin: 0 0 16px;">${t.resetBody}</p>
    <div style="text-align: center;">
      <a href="${resetLink}" style="${BUTTON_STYLE}">${t.resetButton}</a>
    </div>
    <p style="${NOTICE_STYLE}">
      ${t.resetExpiry}
    </p>
    ${buildEmailRequestMetadataHtml(requestMetadata, lang)}
    <p style="${MUTED_TEXT_STYLE}">${t.resetIgnore}</p>
  `;

  const msg = {
    to,
    from: process.env.SENDGRID_FROM_EMAIL || "noreply@aryanokos.com",
    subject: `[ARYANOKOS] ${t.resetTitle}`,
    html: buildEmailWrapper(t.resetTitle, content, lang),
  };

  try {
    await sgMail.send(msg);
    console.log(`[Email] Success: Reset Link to ${to}`);
  } catch (error) {
    console.error("[Email] Failed:", error);
    throw new Error("Gagal mengirim email reset password.");
  }
}

export async function sendEmailChangeVerification(to, name, verificationLink, lang = "id", requestMetadata = null) {
  if (!process.env.SENDGRID_API_KEY) {
    console.warn("[Email] SENDGRID_API_KEY tidak dikonfigurasi.");
    return;
  }

  const t = getTemplate(lang);
  const content = `
    <h2 style="margin-top: 0; margin-bottom: 14px; color: #064e3b; font-size: 24px; line-height: 1.3;">${t.greeting} ${name},</h2>
    <p style="margin: 0 0 16px;">${t.changeEmailBody}</p>
    <div style="text-align: center;">
      <a href="${verificationLink}" style="${BUTTON_STYLE}">${t.changeEmailButton}</a>
    </div>
    <p style="${NOTICE_STYLE}">
      ${t.changeEmailExpiry}
    </p>
    ${buildEmailRequestMetadataHtml(requestMetadata, lang)}
    <p style="${MUTED_TEXT_STYLE}">${t.changeEmailIgnore}</p>
    <p style="margin-top: 22px; margin-bottom: 0; font-weight: 700; color: #064e3b;">${t.team}</p>
  `;

  const msg = {
    to,
    from: process.env.SENDGRID_FROM_EMAIL || "noreply@aryanokos.com",
    subject: `[ARYANOKOS] ${t.changeEmailTitle}`,
    html: buildEmailWrapper(t.changeEmailTitle, content, lang),
  };

  try {
    await sgMail.send(msg);
    console.log(`[Email] Success: Change Verification to ${to}`);
  } catch (error) {
    console.error("[Email] Failed:", error);
    throw new Error("Gagal mengirim email verifikasi perubahan email.");
  }
}

export async function sendAccountVerificationEmail(to, name, verificationLink, lang = "id", requestMetadata = null) {
  if (!process.env.SENDGRID_API_KEY) {
    console.warn("[Email] SENDGRID_API_KEY tidak dikonfigurasi.");
    return;
  }

  const t = getTemplate(lang);
  const content = `
    <h2 style="margin-top: 0; margin-bottom: 14px; color: #064e3b; font-size: 24px; line-height: 1.3;">${t.greeting} ${name},</h2>
    <p style="margin: 0 0 16px;">${t.verifyAccountBody}</p>
    <div style="text-align: center;">
      <a href="${verificationLink}" style="${BUTTON_STYLE}">${t.verifyAccountButton}</a>
    </div>
    <div style="${LINK_BOX_STYLE}">
      <strong>${t.verifyAccountHelp}</strong><br>
      <a href="${verificationLink}" style="${LINK_STYLE}">${verificationLink}</a>
    </div>
    ${buildEmailRequestMetadataHtml(requestMetadata, lang)}
    <p style="margin-top: 25px; ${MUTED_TEXT_STYLE}">${t.verifyAccountIgnore}</p>
  `;

  const msg = {
    to,
    from: process.env.SENDGRID_FROM_EMAIL || "noreply@aryanokos.com",
    subject: `[ARYANOKOS] ${t.verifyAccountTitle}`,
    html: buildEmailWrapper(t.verifyAccountTitle, content, lang),
  };

  try {
    await sgMail.send(msg);
    console.log(`[Email] Success: Account Verification to ${to}`);
  } catch (error) {
    console.error("[Email] Failed:", error);
    throw new Error("Gagal mengirim email verifikasi akun.");
  }
}

export async function sendWhatsAppVerificationEmail(to, name, code, lang = "id") {
  if (!process.env.SENDGRID_API_KEY) {
    console.warn("[Email] SENDGRID_API_KEY tidak dikonfigurasi.");
    return false;
  }

  const normalizedLang = normalizeEmailLanguage(lang);
  const siteUrl = getConfiguredSiteUrl();
  
  const content = `
    <h2 style="margin-top: 0; margin-bottom: 14px; color: #064e3b; font-size: 24px; line-height: 1.3;">Halo ${name},</h2>
    <p style="margin: 0 0 16px; color: #334155; line-height: 1.75;">Kami menerima permintaan untuk menautkan nomor WhatsApp Anda ke akun ARYANOKOS.</p>

    <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 16px; text-align: center; margin: 30px 0; padding: 24px 18px;">
      <p style="color: #047857; font-size: 12px; font-weight: 700; letter-spacing: 1px; margin: 0 0 12px 0; text-transform: uppercase;">Kode Verifikasi Penautan WhatsApp Anda</p>
      <div style="font-size: 36px; line-height: 1.2; font-weight: 800; color: #065f46; letter-spacing: 6px; font-family: 'Courier New', Courier, monospace;">
        ${code}
      </div>
    </div>

    <p style="${NOTICE_STYLE}">
      Kode ini berlaku selama <strong>10 menit</strong>. Silakan kirimkan kode verifikasi ini kembali di chat WhatsApp bot kami untuk menyelesaikan proses penautan akun Anda. Jangan bagikan kode ini kepada siapa pun demi keamanan akun Anda.
    </p>

    <div style="${LINK_BOX_STYLE}; text-align: center; margin-top: 20px;">
      <strong>Ingin membuka situs ARYANOKOS?</strong><br>
      <a href="${siteUrl}" style="${LINK_STYLE}">${siteUrl}</a>
    </div>

    <p style="margin: 20px 0 0; color: #64748b; line-height: 1.7; font-size: 14px;">Bukan Anda yang meminta penautan ini? Anda dapat mengabaikan email ini dan akun Anda akan tetap aman.</p>
    <p style="margin: 24px 0 0; font-weight: 700; color: #064e3b;">Tim ARYANOKOS</p>
  `;

  const msg = {
    to,
    from: process.env.SENDGRID_FROM_EMAIL || "noreply@aryanokos.com",
    subject: `[ARYANOKOS] Kode Verifikasi Penautan WhatsApp`,
    html: buildEmailWrapper("Verifikasi Tautan WhatsApp", content, normalizedLang),
    replyTo: process.env.SENDGRID_REPLY_TO || "support@aryanokos.com"
  };

  try {
    await sgMail.send(msg);
    console.log(`[Email] Success: WhatsApp Link Verification to ${to}`);
    return true;
  } catch (error) {
    console.error("[Email] Failed to send WhatsApp verification email:", error);
    return false;
  }
}
