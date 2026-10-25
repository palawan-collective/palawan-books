import { APP_URL } from "@/config/brand";

/**
 * Fallback base URL, used when the deployment sets neither NEXT_PUBLIC_APP_URL
 * nor NEXT_PUBLIC_SITE_URL. It comes from the brand config so a white-label
 * install cannot silently point its emails and absolute links at another
 * product's domain.
 */
const DEFAULT_APP_URL = APP_URL;

function trimTrailingSlash(url: string) {
  return url.replace(/\/+$/, "");
}

function joinUrl(baseUrl: string, path = "") {
  const normalizedPath = path ? `/${path.replace(/^\/+/, "")}` : "";
  return `${trimTrailingSlash(baseUrl)}${normalizedPath}`;
}

export function getPublicAppUrl() {
  return trimTrailingSlash(process.env.NEXT_PUBLIC_APP_URL || DEFAULT_APP_URL);
}

export function getPublicSiteUrl() {
  if (process.env.NEXT_PUBLIC_SITE_URL) {
    return trimTrailingSlash(process.env.NEXT_PUBLIC_SITE_URL);
  }

  const appUrl = getPublicAppUrl();
  if (appUrl.endsWith("/app")) {
    return appUrl.slice(0, -4);
  }

  return appUrl;
}

export function toAppUrl(path = "") {
  return joinUrl(getPublicAppUrl(), path);
}

export function toSiteUrl(path = "") {
  return joinUrl(getPublicSiteUrl(), path);
}
