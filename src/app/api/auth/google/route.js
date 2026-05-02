import { NextResponse } from "next/server";
import {
  buildGoogleAuthUrl,
  createGoogleState,
  getGoogleIntentPath,
  getGoogleOAuthConfig,
  normalizeGoogleIntent,
  setGoogleOauthCookies
} from "@/lib/google-auth";
import { resolveSiteUrl } from "@/lib/site-url";

function redirectWithError(request, intent, errorCode) {
  const baseUrl = resolveSiteUrl(request.url);
  const redirectUrl = new URL(getGoogleIntentPath(intent), baseUrl);
  redirectUrl.searchParams.set("oauth_error", errorCode);
  return NextResponse.redirect(redirectUrl);
}

export async function GET(request) {
  const requestUrl = new URL(request.url);
  const intent = normalizeGoogleIntent(requestUrl.searchParams.get("intent"));
  const config = getGoogleOAuthConfig(request.url);

  if (!config) {
    return redirectWithError(request, intent, "google_config");
  }

  const state = createGoogleState();
  const authUrl = buildGoogleAuthUrl({
    clientId: config.clientId,
    redirectUri: config.redirectUri,
    state
  });

  const response = NextResponse.redirect(authUrl);
  setGoogleOauthCookies(response, { state, intent });
  return response;
}
