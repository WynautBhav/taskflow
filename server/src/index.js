import http from 'node:http';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';
import { initSockets } from './sockets/index.js';
import { ensureAdmin } from './bootstrap/admin.js';
import { startCron } from './jobs/cron.js';

async function main() {
  await connectDB();
  const admin = await ensureAdmin();
  if (admin.status !== 'skipped') console.log(`[bootstrap] admin account: ${admin.status}`);
  const app = createApp();
  const server = http.createServer(app);
  initSockets(server);
  if (env.enableCron) startCron();
  server.listen(env.port, () => console.log(`[server] http://localhost:${env.port}`));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
