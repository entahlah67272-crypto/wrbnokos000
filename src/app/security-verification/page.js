import GlobalTurnstileOverlay from "@/components/GlobalTurnstileOverlay";
import { TURNSTILE_ACTION, getTurnstileSiteKey, isTurnstileEnabled, normalizeTurnstileNextPath } from "@/lib/turnstile";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Verifikasi Keamanan",
  description: "Halaman verifikasi keamanan Cloudflare Turnstile",
  robots: {
    index: false,
    follow: false,
    nocache: true
  }
};

export default async function SecurityVerificationPage({ searchParams }) {
  const resolvedSearchParams = typeof searchParams?.then === "function" ? await searchParams : searchParams;
  const nextPath = normalizeTurnstileNextPath(resolvedSearchParams?.next);
  const isConfigured = isTurnstileEnabled();
  const siteKey = isConfigured ? getTurnstileSiteKey() : "";

  return (
    <GlobalTurnstileOverlay
      action={TURNSTILE_ACTION}
      isConfigured={isConfigured}
      siteKey={siteKey}
      nextPath={nextPath}
    />
  );
}
