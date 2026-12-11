import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { createApp } from './src/app.js';

export async function createServer(overrides = {}) {
  const { handleRequest, config, store, storageBackend } = await createApp(overrides);
  const server = http.createServer(handleRequest);
  return { server, config, store, storageBackend };
}

const isMainModule =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  const { server, config, storageBackend } = await createServer();
  server.listen(config.port, config.host, () => {
    console.log(`AssignmentWala server running at http://${config.host}:${config.port} (storage: ${storageBackend})`);
    if (config.ephemeralSecret) {
      console.warn(
        '[Notice] SESSION_SECRET is not set in .env; using an ephemeral secret for this run.'
      );
    }
    if (!config.adminEmail || !config.adminPassword) {
      console.warn(
        '[Notice] ADMIN_EMAIL / ADMIN_PASSWORD not set in .env. Copy .env.example to .env to enable admin login.'
      );
    }
  });
}
