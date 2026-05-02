import { getConfiguredSiteUrl } from '@/lib/site-url';

/**
 * Generate canonical URL for a specific page pathname
 * @param {string} pathname - The page pathname (e.g., '/dashboard', '/orders')
 * @returns {string} The full canonical URL
 */
export function generateCanonicalUrl(pathname) {
  const baseUrl = getConfiguredSiteUrl();
  if (!baseUrl) return undefined;
  
  // Ensure pathname starts with /
  const normalizedPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  
  // Remove trailing slash for root path only
  if (normalizedPath === '/') {
    return baseUrl;
  }
  
  return `${baseUrl}${normalizedPath}`;
}
