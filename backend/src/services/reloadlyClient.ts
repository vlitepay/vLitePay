import axios from "axios";

let cachedToken: { accessToken: string; expiresAt: number } | null = null;

/**
 * Fetches (and caches) an OAuth access token from Reloadly using the
 * client-credentials grant, scoped to the sandbox topups audience.
 * See: https://developers.reloadly.com/ — "Authentication" section.
 */
async function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 30_000) {
    return cachedToken.accessToken;
  }

  const { data } = await axios.post(process.env.RELOADLY_AUTH_URL!, {
    client_id: process.env.RELOADLY_CLIENT_ID,
    client_secret: process.env.RELOADLY_CLIENT_SECRET,
    grant_type: "client_credentials",
    audience: process.env.RELOADLY_AUDIENCE,
  });

  cachedToken = {
    accessToken: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };

  return cachedToken.accessToken;
}

export async function reloadlyRequest<T = any>(method: "get" | "post", path: string, body?: any): Promise<T> {
  const token = await getAccessToken();
  const { data } = await axios.request<T>({
    method,
    url: `${process.env.RELOADLY_BASE_URL}${path}`,
    data: body,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/com.reloadly.topups-v1+json",
    },
  });
  return data;
}

let cachedUtilitiesToken: { accessToken: string; expiresAt: number } | null = null;

/**
 * Same client-credentials OAuth flow as getAccessToken() above — same
 * RELOADLY_CLIENT_ID/RELOADLY_CLIENT_SECRET — but scoped to the Utility
 * Payments API audience (TV bill payments) instead of the Topups audience.
 * Reloadly issues a distinct token per audience, so this is cached
 * separately from cachedToken above.
 */
async function getUtilitiesAccessToken(): Promise<string> {
  if (cachedUtilitiesToken && cachedUtilitiesToken.expiresAt > Date.now() + 30_000) {
    return cachedUtilitiesToken.accessToken;
  }

  const { data } = await axios.post(process.env.RELOADLY_AUTH_URL!, {
    client_id: process.env.RELOADLY_CLIENT_ID,
    client_secret: process.env.RELOADLY_CLIENT_SECRET,
    grant_type: "client_credentials",
    audience: process.env.RELOADLY_UTILITIES_AUDIENCE,
  });

  cachedUtilitiesToken = {
    accessToken: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };

  return cachedUtilitiesToken.accessToken;
}

/**
 * Same shape as reloadlyRequest() above, but against the Reloadly Utility
 * Payments API (billers/pay/transactions — TV bill payments) instead of
 * the Topups API. RELOADLY_UTILITIES_AUDIENCE doubles as both the OAuth
 * audience and the API base URL, the same way RELOADLY_AUDIENCE and
 * RELOADLY_BASE_URL are the same sandbox host for topups above. Utility
 * Payments has its own media type, same idea as topups-v1 above —
 * previously this sent plain application/json, which is why billers came
 * back empty/malformed even for countries the Reloadly dashboard actually
 * lists billers for (Mali/Canal+/StarTimes, Nigeria/Ikeja/Eko).
 */
export async function reloadlyUtilitiesRequest<T = any>(method: "get" | "post", path: string, body?: any): Promise<T> {
  const token = await getUtilitiesAccessToken();
  const { data } = await axios.request<T>({
    method,
    url: `${process.env.RELOADLY_UTILITIES_AUDIENCE}${path}`,
    data: body,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/com.reloadly.utilities-v1+json",
    },
  });
  return data;
}
