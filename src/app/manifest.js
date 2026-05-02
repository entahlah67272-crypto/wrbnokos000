import { readDbReadonly } from "@/lib/db";
import { getDefaultSiteAssets, getSiteSettingsFromDb } from "@/lib/site-settings";

export const revalidate = 3600;

export default async function manifest() {
  const db = await readDbReadonly();
  const settings = getSiteSettingsFromDb(db);
  const defaultAssets = getDefaultSiteAssets();
  const iconAsset = settings.faviconUrl || defaultAssets.favicon;

  return {
    name: settings.siteName,
    short_name: settings.siteName,
    description: settings.ogDescription || settings.metaDescription,
    start_url: "/",
    display: "standalone",
    background_color: "#070f1f",
    theme_color: settings.themeColor,
    icons: [
      {
        src: iconAsset,
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: defaultAssets.manifest192,
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: defaultAssets.manifest512,
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
