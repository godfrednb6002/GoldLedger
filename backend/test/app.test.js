import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../src/app.js';

const ADMIN_ID = 'e4eaa7a8-4578-4337-87a2-18e9d8b33002';
const MEMBER_ID = 'e4eaa7a8-4578-4337-87a2-18e9d8b33003';
const IDENTITIES = {
  'admin-token': {
    sub: ADMIN_ID,
    email: 'admin@gmail.com',
    name: 'Admin',
    emailVerified: true,
  },
  'member-token': {
    sub: MEMBER_ID,
    email: 'member@example.com',
    name: 'Member',
    emailVerified: true,
  },
  'unverified-token': {
    sub: 'e4eaa7a8-4578-4337-87a2-18e9d8b33004',
    email: 'unverified@example.com',
    name: 'Unverified',
    emailVerified: false,
  },
  'fresh-member-token': {
    sub: 'e4eaa7a8-4578-4337-87a2-18e9d8b33005',
    email: 'fresh@example.com',
    name: 'Fresh Member',
    emailVerified: true,
  },
  'fresh-admin-token': {
    sub: 'e4eaa7a8-4578-4337-87a2-18e9d8b33006',
    email: 'admin@gmail.com',
    name: 'Fresh Admin',
    emailVerified: true,
  },
};

const verifyToken = async (token) => {
  if (!IDENTITIES[token]) throw new Error('Invalid test token.');
  return IDENTITIES[token];
};

const createTestServer = async (pool) => {
  const app = createApp(pool, {
    frontendOrigin: 'http://localhost:5173',
    isProduction: false,
    adminEmail: 'admin@gmail.com',
  }, verifyToken);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    server,
    baseUrl: `http://127.0.0.1:${server.address().port}`,
  };
};

const createFakePool = () => ({
  async query(sql, values) {
    if (sql.includes('FROM users u') && sql.includes('WHERE u.auth_subject = $1')) {
      const isAdmin = values[0] === ADMIN_ID;
      return {
        rows: [{
          user_id: values[0],
          email: isAdmin ? 'admin@gmail.com' : 'member@example.com',
          full_name: isAdmin ? 'Admin' : 'Member',
          status_code: isAdmin ? 'approved' : 'pending',
          is_admin: isAdmin,
        }],
      };
    }
    if (sql.includes('FROM account_approvals aa')) return { rows: [] };
    if (sql.includes('FROM workspaces w')) {
      return {
        rows: [{
          shop_name: 'GoldLedger',
          currency_code: 'GHS',
          default_weight_unit: 'lbs',
          default_price_per_pound: '1030.00',
        }],
      };
    }
    if (sql.includes('SELECT 1')) return { rows: [{ '?column?': 1 }] };
    throw new Error(`Unexpected query: ${sql}`);
  },
});

const createProvisioningPool = () => {
  const profiles = new Map();
  let nextId = 1;

  const userBySubject = (subject) => {
    const user = profiles.get(subject);
    if (!user) return { rows: [] };
    return {
      rows: [{
        user_id: user.user_id,
        email: user.email,
        full_name: user.full_name,
        status_code: user.status_code,
        is_admin: user.role_code === 'admin',
      }],
    };
  };

  return {
    async query(sql, values) {
      if (sql.includes('WHERE u.auth_subject = $1')) {
        return userBySubject(values[0]);
      }
      if (sql.includes('SELECT 1 FROM users WHERE auth_subject = $1')) {
        return { rows: profiles.has(values[0]) ? [{ '?column?': 1 }] : [] };
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
    async connect() {
      let currentUser;
      return {
        async query(sql, values) {
          if (sql.includes('SELECT user_id FROM users WHERE auth_subject = $1')) {
            return { rows: [], rowCount: 0 };
          }
          if (sql.includes('INSERT INTO users')) {
            currentUser = {
              user_id: `managed-user-${nextId++}`,
              email: values[0],
              full_name: values[1],
              auth_subject: values[2],
            };
            profiles.set(values[2], currentUser);
            return { rows: [{ user_id: currentUser.user_id }], rowCount: 1 };
          }
          if (sql.includes('INSERT INTO user_roles')) {
            currentUser.role_code = values[2];
          }
          if (sql.includes('INSERT INTO account_approvals')) {
            currentUser.status_code = values[2];
          }
          return { rows: [], rowCount: 1 };
        },
        release() {},
      };
    },
  };
};

test('Neon identities require verified email and expose the approval state', async (t) => {
  const { server, baseUrl } = await createTestServer(createFakePool());
  t.after(() => server.close());

  const unauthenticated = await fetch(`${baseUrl}/api/auth/me`);
  assert.equal(unauthenticated.status, 401);

  const unverified = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { authorization: 'Bearer unverified-token' },
  });
  assert.equal(unverified.status, 403);

  const pending = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { authorization: 'Bearer member-token' },
  });
  assert.equal(pending.status, 200);
  assert.deepEqual(await pending.json(), {
    user: {
      id: MEMBER_ID,
      email: 'member@example.com',
      name: 'Member',
      role: 'member',
      status: 'pending',
    },
  });
});

test('verified Neon identities are provisioned as pending members or the admin', async (t) => {
  const { server, baseUrl } = await createTestServer(createProvisioningPool());
  t.after(() => server.close());

  const memberResponse = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { authorization: 'Bearer fresh-member-token' },
  });
  assert.equal(memberResponse.status, 200);
  assert.deepEqual((await memberResponse.json()).user, {
    id: 'managed-user-1',
    email: 'fresh@example.com',
    name: 'Fresh Member',
    role: 'member',
    status: 'pending',
  });

  const adminResponse = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { authorization: 'Bearer fresh-admin-token' },
  });
  assert.equal(adminResponse.status, 200);
  assert.deepEqual((await adminResponse.json()).user, {
    id: 'managed-user-2',
    email: 'admin@gmail.com',
    name: 'Fresh Admin',
    role: 'admin',
    status: 'approved',
  });
});

test('pending users are gated and account approvals require an administrator', async (t) => {
  const { server, baseUrl } = await createTestServer(createFakePool());
  t.after(() => server.close());

  const pendingAccess = await fetch(`${baseUrl}/api/settings`, {
    headers: { authorization: 'Bearer member-token' },
  });
  assert.equal(pendingAccess.status, 403);
  assert.equal((await pendingAccess.json()).error.code, 'ACCOUNT_PENDING');

  const memberResponse = await fetch(`${baseUrl}/api/accounts/pending`, {
    headers: { authorization: 'Bearer member-token' },
  });
  assert.equal(memberResponse.status, 403);

  const adminResponse = await fetch(`${baseUrl}/api/settings`, {
    headers: { authorization: 'Bearer admin-token' },
  });
  assert.equal(adminResponse.status, 200);

  const approvalResponse = await fetch(`${baseUrl}/api/accounts/pending`, {
    headers: { authorization: 'Bearer admin-token' },
  });
  assert.equal(approvalResponse.status, 200);
  assert.deepEqual(await approvalResponse.json(), { accounts: [] });
});
