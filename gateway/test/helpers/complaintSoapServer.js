// The real complaint-soap service (services/complaint-soap, K3-05) started in
// the test process on a free port, with its in-memory repository: the gateway
// tests talk to it over real HTTP with the client generated from the WSDL.
// Its log lines are kept, so that a test can see the X-Request-Id it received.
import { Writable } from 'node:stream';
import pino from 'pino';
import { createApp } from '../../../services/complaint-soap/src/app.js';
import { createMemoryRepository } from '../../../services/complaint-soap/test/helpers/memory-repository.js';

/** Starts complaint-soap: { endpoint, port, repository, logLines, stop(), start() }. */
export async function startComplaintSoap({ port = 0 } = {}) {
  const logLines = [];
  const destination = new Writable({
    write(chunk, encoding, done) {
      for (const line of chunk.toString().split('\n')) if (line.trim()) logLines.push(JSON.parse(line));
      done();
    },
  });
  const repository = createMemoryRepository();
  const { app } = createApp({ logger: pino({ level: 'info' }, destination), repository });

  let server = null;
  const listen = (onPort) =>
    new Promise((resolve, reject) => {
      server = app.listen(onPort, '127.0.0.1');
      server.once('listening', resolve);
      server.once('error', reject);
    });
  await listen(port);
  const boundPort = server.address().port;

  return {
    port: boundPort,
    endpoint: `http://127.0.0.1:${boundPort}/complaint`,
    repository,
    logLines,
    /** Stops listening (the service is "down"); start() brings it back on the same port. */
    async stop() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
    async start() {
      await listen(boundPort);
    },
  };
}
