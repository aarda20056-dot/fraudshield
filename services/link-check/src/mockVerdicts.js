// SAFE_BROWSING_MODE=mock: a fixed list stands in for Google Safe Browsing,
// so the gateway can be built and tested without an API key or a network
// call. Hosts on the list are malicious, every other URL is clean; both come
// with source "safe_browsing" because the list plays the part of that API.
// The real flow (blacklisted_domains -> link_checks cache -> Safe Browsing)
// replaces this in K2-07.
export const MOCK_MALICIOUS_HOSTS = Object.freeze([
  // The phishing example used throughout the OpenAPI contract.
  'guvenli-giris.example',
  // Google's own Safe Browsing test site.
  'testsafebrowsing.appspot.com',
]);

const MALICIOUS = new Set(MOCK_MALICIOUS_HOSTS);

/** Parse an address for comparison only. No connection is made to this URL. */
export function parseAddress(rawUrl) {
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(rawUrl) ? rawUrl : `http://${rawUrl}`;
  return URL.parse(withScheme);
}

export function hostOf(rawUrl) {
  return parseAddress(rawUrl)?.hostname.toLowerCase().replace(/\.$/, '') ?? null;
}

/**
 * Verdict of one URL in mock mode. A URL that cannot be parsed gets
 * "unknown": no list, cache or API could say anything about it either.
 */
export function mockVerdict(url) {
  const host = hostOf(url);
  if (host === null) return { url, verdict: 'unknown', source: 'safe_browsing' };
  const malicious = [...MALICIOUS].some((bad) => host === bad || host.endsWith(`.${bad}`));
  return { url, verdict: malicious ? 'malicious' : 'clean', source: 'safe_browsing' };
}
