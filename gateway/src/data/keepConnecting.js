import { setTimeout as sleep } from 'node:timers/promises';

// When its first connection attempt fails, the driver stays closed: every later
// operation answers "Topology is closed" until connect() is called again. After
// one success it reconnects by itself. So the first connection is retried here,
// in the background, and the service starts while MongoDB is still coming up.
export async function keepConnecting(client, logger, { retryMs = 1_000, stopped = () => false } = {}) {
  while (!stopped()) {
    try {
      await client.connect();
      return;
    } catch (err) {
      logger.warn({ reason: err.name }, 'MongoDB not reachable, retrying');
      await sleep(retryMs, undefined, { ref: false });
    }
  }
}
