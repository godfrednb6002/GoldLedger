import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { createPool } from '../src/db.js';

// Reuse one pool across warm serverless invocations.
const pool = createPool(config.databaseUrl);
const app = createApp(pool, config);

export default function handler(request, response) {
  return app(request, response);
}
