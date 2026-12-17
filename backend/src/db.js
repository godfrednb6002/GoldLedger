import pg from 'pg';

const { Pool } = pg;

export const createPool = (connectionString) =>
  new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });
