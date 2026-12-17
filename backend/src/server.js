import 'dotenv/config';
import { createApp, provisionBootstrapAdmin } from './app.js';
import { config } from './config.js';
import { createPool } from './db.js';

const pool = createPool(config.databaseUrl);

try {
  await pool.query('SELECT 1 FROM workspace_settings LIMIT 1');
  await provisionBootstrapAdmin(pool, {
    email: config.adminEmail,
    password: config.adminPassword,
  });
} catch (error) {
  console.error('Backend startup failed. Run database migrations and check configuration.', error);
  await pool.end();
  process.exitCode = 1;
}

if (process.exitCode !== 1) {
  const app = createApp(pool, config);
  const server = app.listen(config.port, () => {
    console.log(`GoldLedger API listening on port ${config.port}`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
