import { startApiServer } from '../src/server/apiServer.js';

startApiServer({ port: 3088 }).then((server) => {
  console.log(`API server running at ${server.url}`);
}).catch((err) => {
  console.error('Failed to start API server:', err);
  process.exit(1);
});
