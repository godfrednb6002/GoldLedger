import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';

const JWT_SECRET = 'test-secret-with-more-than-thirty-two-characters';
const ADMIN_ID = 'e4eaa7a8-4578-4337-87a2-18e9d8b33002';
const MEMBER_ID = 'e4eaa7a8-4578-4337-87a2-18e9d8b33003';

const createTestServer = async (pool) => {
  const app = createApp(pool, {
    frontendOrigin: 'http://localhost:5173',
    jwtSecret: JWT_SECRET,
    isProduction: false,
    adminEmail: 'admin@gmail.com',
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    server,
    baseUrl: `http://127.0.0.1:${server.address().port}`,
  };
};

const createFakePool = () => ({
  async query(sql, values) {
    if (sql.includes('FROM users u') && sql.includes('WHERE u.user_id = $1')) {
      const isAdmin = values[0] === ADMIN_ID;
      return {
        rows: [{
          user_id: values[0],
          email: isAdmin ? 'admin@gmail.com' : 'member@example.com',
          full_name: isAdmin ? 'Admin' : 'Member',
          status_code: 'approved',
          is_admin: isAdmin,
        }],
      };
    }
    if (sql.includes('FROM account_approvals aa')) return { rows: [] };
    if (sql.includes('SELECT 1')) return { rows: [{ '?column?': 1 }] };
    throw new Error(`Unexpected query: ${sql}`);
  },
  async connect() {
    return {
      async query(sql) {
        if (sql.includes('INSERT INTO users')) {
          return {
            rows: [{
              user_id: MEMBER_ID,
              email: 'member@example.com',
              full_name: 'Member',
            }],
            rowCount: 1,
          };
        }
        return { rows: [], rowCount: 1 };
      },
      release() {},
    };
  },
});

test('public sign-up creates a pending member and cannot claim the admin email', async (t) => {
  const { server, baseUrl } = await createTestServer(createFakePool());
  t.after(() => server.close());

  const reserved = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name: 'Pretend Admin',
      email: 'admin@gmail.com',
      password: 'a-valid-test-password',
    }),
  });
  assert.equal(reserved.status, 409);

  const signup = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name: 'Member',
      email: 'member@example.com',
      password: 'a-valid-test-password',
    }),
  });
  assert.equal(signup.status, 201);
  assert.deepEqual(await signup.json(), {
    account: {
      id: MEMBER_ID,
      email: 'member@example.com',
      name: 'Member',
      role: 'member',
      status: 'pending',
    },
  });
  assert.equal(signup.headers.get('set-cookie'), null);
});

test('account approvals are restricted to authenticated administrators', async (t) => {
  const { server, baseUrl } = await createTestServer(createFakePool());
  t.after(() => server.close());

  const unauthenticated = await fetch(`${baseUrl}/api/accounts/pending`);
  assert.equal(unauthenticated.status, 401);

  const memberToken = jwt.sign({ sub: MEMBER_ID }, JWT_SECRET);
  const memberResponse = await fetch(`${baseUrl}/api/accounts/pending`, {
    headers: { cookie: `goldledger_session=${memberToken}` },
  });
  assert.equal(memberResponse.status, 403);

  const adminToken = jwt.sign({ sub: ADMIN_ID }, JWT_SECRET);
  const adminResponse = await fetch(`${baseUrl}/api/accounts/pending`, {
    headers: { cookie: `goldledger_session=${adminToken}` },
  });
  assert.equal(adminResponse.status, 200);
  assert.deepEqual(await adminResponse.json(), { accounts: [] });
});
