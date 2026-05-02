import { NextResponse } from "next/server";
import {
  buildGithubAuthUrl,
  createGithubState,
  getGithubIntentPath,
  getGithubOAuthConfig,
  normalizeGithubIntent,
  setGithubOauthCookies
} from "@/lib/github-auth";
import { resolveSiteUrl } from "@/lib/site-url";

function redirectWithError(request, intent, errorCode) {
  const baseUrl = resolveSiteUrl(request.url);
  const redirectUrl = new URL(getGithubIntentPath(intent), baseUrl);
  redirectUrl.searchParams.set("oauth_error", errorCode);
  return NextResponse.redirect(redirectUrl);
}

export async function GET(request) {
  const requestUrl = new URL(request.url);
  const intent = normalizeGithubIntent(requestUrl.searchParams.get("intent"));
  const config = getGithubOAuthConfig(request.url);

  if (!config) {
    return redirectWithError(request, intent, "github_config");
  }

  const state = createGithubState();
  const authUrl = buildGithubAuthUrl({
    clientId: config.clientId,
    redirectUri: config.redirectUri,
    state
  });

  const response = NextResponse.redirect(authUrl);
  setGithubOauthCookies(response, { state, intent });
  return response;
}
