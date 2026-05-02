/**
 * JSON-LD Schema Generator for SEO
 * Generates structured data for Google and other search engines
 */

import { getDefaultSiteAssets } from "@/lib/site-settings";
import { getPublicSiteUrl } from "@/lib/site-url";

function buildAbsoluteAssetUrl(path) {
  const normalizedPath = String(path || "").trim();
  const siteUrl = getPublicSiteUrl();

  if (!normalizedPath) {
    return siteUrl;
  }

  if (/^https?:\/\//i.test(normalizedPath)) {
    return normalizedPath;
  }

  return `${siteUrl}${normalizedPath.startsWith("/") ? normalizedPath : `/${normalizedPath}`}`;
}

export function generateOrganizationSchema(siteSettings = {}) {
  const defaultAssets = getDefaultSiteAssets();
  const siteUrl = getPublicSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "name": siteSettings.siteName || "ARYANOKOS",
    "url": siteUrl,
    "logo": buildAbsoluteAssetUrl(siteSettings.logoUrl || defaultAssets.logo),
    "description": "Platform penyedia layanan nomor virtual OTP untuk berbagai negara",
    "sameAs": [
      "https://www.linkedin.com/company/aryanokos",
      "https://www.instagram.com/aryanokos",
      "https://twitter.com/aryanokos"
    ],
    "contactPoint": {
      "@type": "ContactPoint",
      "contactType": "Customer Support",
      "telephone": "https://t.me/ARYAPANNEL90"
    }
  };
}

export function generateServiceSchema(service = {}, siteSettings = {}) {
  const siteUrl = getPublicSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    "name": service.serviceName || "Virtual Number OTP Service",
    "provider": {
      "@type": "Organization",
      "name": siteSettings.siteName || "ARYANOKOS"
    },
    "areaServed": service.country || "Global",
    "description": `Get virtual ${service.country || "international"} phone numbers for OTP verification`,
    "URL": new URL("/dashboard", `${siteUrl}/`).toString(),
    "availableLanguage": ["id", "en"],
    "price": service.price || "Varies",
    "priceCurrency": "IDR"
  };
}

export function generateLocalBusinessSchema(siteSettings = {}) {
  const defaultAssets = getDefaultSiteAssets();
  const siteUrl = getPublicSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    "name": siteSettings.siteName || "ARYANOKOS",
    "image": buildAbsoluteAssetUrl(siteSettings.ogImageUrl || defaultAssets.ogImage),
    "description": "Platform penyedia layanan nomor virtual OTP terpercaya",
    "telephone": "https://t.me/ARYAPANNEL90",
    "email": "support@aryanokos.com",
    "url": siteUrl,
    "address": {
      "@type": "PostalAddress",
      "addressCountry": "ID",
      "addressRegion": "Indonesia"
    },
    "sameAs": [
      "https://www.linkedin.com/company/aryanokos",
      "https://www.instagram.com/aryanokos",
      "https://twitter.com/aryanokos"
    ]
  };
}

export function generateBreadcrumbSchema(breadcrumbs = []) {
  const siteUrl = getPublicSiteUrl();
  const itemListElement = breadcrumbs.map((crumb, index) => ({
    "@type": "ListItem",
    "position": index + 1,
    "name": crumb.name,
    "item": new URL(crumb.url || "/", `${siteUrl}/`).toString()
  }));

  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": itemListElement
  };
}

export function generateAggregateRatingSchema(reviews = []) {
  if (!reviews) {
    return null;
  }

  let ratingValue, ratingCount, reviewCount;

  if (Array.isArray(reviews)) {
    if (reviews.length === 0) {
      return null;
    }
    const totalRating = reviews.reduce((sum, review) => sum + (Number(review.rating) || 0), 0);
    ratingValue = (totalRating / reviews.length).toFixed(1);
    ratingCount = reviews.length;
    reviewCount = reviews.length;
  } else if (typeof reviews === "object") {
    // Handle pre-calculated rating object
    ratingValue = reviews.ratingValue || "0";
    ratingCount = reviews.ratingCount || reviews.reviewCount || "0";
    reviewCount = reviews.reviewCount || "0";
  } else {
    return null;
  }

  return {
    "@context": "https://schema.org",
    "@type": "AggregateRating",
    "ratingValue": String(ratingValue),
    "bestRating": "5",
    "worstRating": "1",
    "ratingCount": Number(ratingCount),
    "reviewCount": Number(reviewCount)
  };
}

export function generateProductSchema(purchase = {}) {
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    "name": `${purchase.country} Virtual Number - ${purchase.server || "OTP Service"}`,
    "description": `Virtual phone number for ${purchase.country} with OTP code: ${purchase.otpCode || "Pending"}`,
    "brand": {
      "@type": "Brand",
      "name": purchase.server || "ARYANOKOS"
    },
    "offers": {
      "@type": "Offer",
      "priceCurrency": "IDR",
      "price": purchase.price || "0",
      "availability": "InStock"
    },
    "aggregateRating": {
      "@type": "AggregateRating",
      "ratingValue": purchase.rating || "0",
      "ratingCount": "1"
    }
  };
}

export function generateSearchAction() {
  const siteUrl = getPublicSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "url": siteUrl,
    "potentialAction": {
      "@type": "SearchAction",
      "target": {
        "@type": "EntryPoint",
        "urlTemplate": `${siteUrl}/api/search?q={search_term_string}`
      },
      "query-input": "required name=search_term_string"
    }
  };
}

export function generateFAQSchema(faqs = []) {
  if (!faqs || faqs.length === 0) {
    return null;
  }

  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": faqs.map((faq) => ({
      "@type": "Question",
      "name": faq.question,
      "acceptedAnswer": {
        "@type": "Answer",
        "text": faq.answer
      }
    }))
  };
}

/**
 * Generate JSON-LD Script Component
 */
export function generateSchemaScript(schema) {
  return `<script type="application/ld+json">${JSON.stringify(schema)}</script>`;
}
