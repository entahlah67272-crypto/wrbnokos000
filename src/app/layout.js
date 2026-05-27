import "bootstrap/dist/css/bootstrap.min.css";
import "sweetalert2/dist/sweetalert2.min.css";
import "./globals.css";
import { cache } from "react";
import AppProviders from "@/components/AppProviders";
import AiAssistant from "@/components/AiAssistant";
import CsrfClientBootstrap from "@/components/CsrfClientBootstrap";
import ExtensionErrorGuard from "@/components/ExtensionErrorGuard";
import PageProgressBar from "@/components/PageProgressBar";
import PageTransition from "@/components/PageTransition";
import PageTracker from "@/components/PageTracker";
import ThemeBootstrapClient from "@/components/ThemeBootstrapClient";
import TurnstileNavigationGuard from "@/components/TurnstileNavigationGuard";
import { readDbReadonly } from "@/lib/db";
import { buildSiteTitleTemplate, getDefaultSiteAssets, getSiteSettingsFromDb, parseMetaKeywords } from "@/lib/site-settings";
import { getConfiguredSiteUrl, toMetadataBase } from "@/lib/site-url";
import { generateOrganizationSchema, generateLocalBusinessSchema, generateSearchAction } from "@/lib/schema-generator";

import { cookies } from "next/headers";
import { getUiCopy } from "@/lib/ui-copy";

export const revalidate = 60;

const loadSiteSettings = cache(async function loadSiteSettingsCached() {
  const db = await readDbReadonly();
  return getSiteSettingsFromDb(db);
});

export async function generateMetadata() {
  const siteSettings = await loadSiteSettings();
  const cookieStore = await cookies();
  const userLanguage = cookieStore.get("aryashop_ui_language")?.value || siteSettings.language || "id";
  const copy = getUiCopy(userLanguage);

  const metadataBase = toMetadataBase();
  const configuredSiteUrl = getConfiguredSiteUrl();
  const defaultAssets = getDefaultSiteAssets();
  const iconAsset = siteSettings.faviconUrl || defaultAssets.favicon;
  const appleAsset =
    siteSettings.faviconUrl && siteSettings.faviconUrl !== defaultAssets.favicon
      ? siteSettings.faviconUrl
      : defaultAssets.apple;
  const ogImageAsset = siteSettings.ogImageUrl || defaultAssets.ogImage;
  
  // Use localized values if they exist, otherwise fallback to site settings
  const siteTitle = copy.meta_title || siteSettings.defaultTitle;
  const siteDescription = copy.meta_description || siteSettings.metaDescription;
  const openGraphTitle = siteTitle;
  const openGraphDescription = siteDescription;

  return {
    metadataBase,
    applicationName: siteSettings.siteName,
    title: {
      default: siteTitle,
      template: buildSiteTitleTemplate(siteSettings)
    },
    description: siteDescription,
    keywords: parseMetaKeywords(siteSettings.metaKeywords),
    authors: siteSettings.metaAuthor ? [{ name: siteSettings.metaAuthor }] : undefined,
    robots: siteSettings.robots,
    icons: siteSettings.faviconUrl
      ? {
          icon: iconAsset,
          shortcut: iconAsset,
          apple: appleAsset
        }
      : undefined,
    openGraph: {
      type: "website",
      locale: userLanguage === "en" ? "en_US" : "id_ID",
      siteName: siteSettings.siteName,
      url: configuredSiteUrl || undefined,
      title: openGraphTitle,
      description: openGraphDescription,
      images: ogImageAsset ? [{
        url: ogImageAsset,
        width: 1200, 
        height: 630, 
        alt: siteSettings.siteName 
      }] : undefined
    },
    twitter: {
      card: ogImageAsset ? "summary_large_image" : "summary",
      title: openGraphTitle,
      description: openGraphDescription,
      images: ogImageAsset ? [ogImageAsset] : undefined
    },
    appleWebApp: {
      title: siteSettings.siteName,
      statusBarStyle: "default",
      capable: true
    },
    alternates: {
      // Remove hardcoded canonical to allow Next.js to generate per-page canonical URLs
    },
    verification: {
      google: "XdrJxoxL2tnP_wdqFo9XFl-VQC367hxWD1vjcdXHWvk"
    }
  };
}

export async function generateViewport() {
  const siteSettings = await loadSiteSettings();
  return {
    themeColor: siteSettings.themeColor,
    width: 'device-width',
    initialScale: 1,
    minimumScale: 1,
    maximumScale: 5,
    userScalable: true
  };
}

export default async function RootLayout({ children }) {
  const siteSettings = await loadSiteSettings();
  const cookieStore = await cookies();
  const userLanguage = cookieStore.get("aryashop_ui_language")?.value || siteSettings.language || "id";

  // Generate JSON-LD schemas
  const organizationSchema = generateOrganizationSchema(siteSettings);
  const localBusinessSchema = generateLocalBusinessSchema(siteSettings);
  const searchActionSchema = generateSearchAction();

  return (
    <html lang={userLanguage} suppressHydrationWarning>
      <head>
        <link rel="dns-prefetch" href="https://fonts.googleapis.com" />
        <link rel="dns-prefetch" href="https://cdn.jsdelivr.net" />
        <link rel="dns-prefetch" href="https://flagcdn.com" />
        <link rel="dns-prefetch" href="https://challenges.cloudflare.com" />
        
        {/* Preconnect to critical origins */}
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://challenges.cloudflare.com" />
        
        <script
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `if(window.top !== window.self){ window.top.location = window.self.location; }`
          }}
        />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.13.1/font/bootstrap-icons.min.css"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/npm/animate.css@4.1.1/animate.min.css"
          crossOrigin="anonymous"
        />

      </head>
      <body suppressHydrationWarning>
        <noscript>
          <iframe
            src="https://www.googletagmanager.com/ns.html?id=GTM-5HW9XDMH"
            height="0"
            width="0"
            style={{ display: "none", visibility: "hidden" }}
            title="gtm-noscript"
          />
        </noscript>
        {/* Keep script tags in body to avoid hydration mismatch when extensions inject into <head>. */}
        {process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY && (
          <script
            src={`https://www.google.com/recaptcha/api.js?render=${process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY}`}
            async
            defer
          />
        )}
        <script
          id="ldjson-organization"
          type="application/ld+json"
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema) }}
        />
        <script
          id="ldjson-localbusiness"
          type="application/ld+json"
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: JSON.stringify(localBusinessSchema) }}
        />
        <script
          id="ldjson-searchaction"
          type="application/ld+json"
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: JSON.stringify(searchActionSchema) }}
        />
        <CsrfClientBootstrap />
        <TurnstileNavigationGuard />
        <PageTracker />
        <PageProgressBar />
        <AppProviders initialSiteSettings={siteSettings}>
          <ThemeBootstrapClient />
          <ExtensionErrorGuard />

          <PageTransition>{children}</PageTransition>
          <AiAssistant />
        </AppProviders>
      </body>
    </html>
  );
}
