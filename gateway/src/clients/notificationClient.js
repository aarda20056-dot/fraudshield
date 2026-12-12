export function createRiskNotifier(baseUrl, fetchImpl = fetch) {
  const endpoint = new URL('/internal/notifications', baseUrl);
  return async function notify(userId, payload, req) {
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Request-Id': req.id },
        body: JSON.stringify({ eventType: 'HIGH_RISK_DETECTED', userId, payload }),
        signal: AbortSignal.timeout(2_000),
        redirect: 'error',
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error('notification request failed');
      }
      const { recipientCount } = await response.json();
      if (!Number.isSafeInteger(recipientCount) || recipientCount < 0) throw new Error('invalid recipient count');
      req.log.info({ recipientCount, path: endpoint.pathname }, 'risk notification completed');
      return recipientCount > 0;
    } catch {
      req.log.warn({ path: endpoint.pathname }, 'risk notification unavailable');
      return false;
    }
  };
}
