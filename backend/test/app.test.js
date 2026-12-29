import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { createAdminPasswordProofToken } from '../src/auth.js';

const ADMIN_ID = 'e4eaa7a8-4578-4337-87a2-18e9d8b33002';
const MEMBER_ID = 'e4eaa7a8-4578-4337-87a2-18e9d8b33003';
const ADMIN_PASSWORD = 'TestAdminPassword!234';
const ADMIN_SESSION_SECRET = 'test-admin-session-secret-with-more-than-32-bytes';
const ADMIN_PASSWORD_SALT = randomBytes(16);
const ADMIN_PASSWORD_HASH = scryptSync(ADMIN_PASSWORD, ADMIN_PASSWORD_SALT, 64);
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
    email: 'admin@gmail.com',
    name: 'Admin',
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
  const config = {
    frontendOrigin: 'http://localhost:5173',
    adminEmail: 'admin@gmail.com',
    adminPasswordSalt: ADMIN_PASSWORD_SALT,
    adminPasswordHash: ADMIN_PASSWORD_HASH,
    adminSessionSecret: ADMIN_SESSION_SECRET,
  };
  const adminProof = await createAdminPasswordProofToken(config);
  const adminToken = 'admin-token';
  const app = createApp(pool, config, verifyToken);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    server,
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    adminToken,
    adminCookie: `goldledger_admin_password_verified=${adminProof}`,
  };
};

const adminHeaders = (adminToken, adminCookie) => ({
  authorization: `Bearer ${adminToken}`,
  cookie: adminCookie,
});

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
          capital: '0.00',
        }],
      };
    }
    if (sql.includes('SELECT 1')) return { rows: [{ '?column?': 1 }] };
    throw new Error(`Unexpected query: ${sql}`);
  },
});

const createAccountWorkerManagementPool = () => {
  const pool = createFakePool();
  const baseQuery = pool.query.bind(pool);
  pool.query = async (sql, values) => {
    if (sql.includes('WHERE u.auth_subject = $1')) {
      const result = await baseQuery(sql, values);
      return {
        rows: result.rows.map((row) => row.user_id === MEMBER_ID
          ? { ...row, status_code: 'approved' }
          : row),
      };
    }
    if (sql.includes('UPDATE users u') && sql.includes('SET full_name = $1')) {
      return {
        rowCount: 1,
        rows: [{ user_id: values[1], full_name: values[0] }],
      };
    }
    if (sql.includes('UPDATE workers') && sql.includes('SET name = $1')) {
      return {
        rowCount: 1,
        rows: [{ worker_id: values[1], name: values[0] }],
      };
    }
    if (sql.includes('UPDATE workers') && sql.includes('SET deleted_at = now()')) {
      return { rowCount: 1, rows: [{ worker_id: values[1] }] };
    }
    return baseQuery(sql, values);
  };
  return pool;
};

const createRecordMutationPool = () => {
  const pool = createFakePool();
  const baseQuery = pool.query.bind(pool);
  const writes = { records: 0, weights: 0, prices: 0, amounts: 0 };
  let insertedRecord;

  pool.query = async (sql, values) => {
    if (sql.includes('DELETE FROM records')) return { rowCount: 1 };
    if (sql.includes('DELETE FROM users u')) return { rowCount: 0 };
    return baseQuery(sql, values);
  };
  pool.connect = async () => ({
    async query(sql, values = []) {
      if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql)) return { rows: [] };
      if (sql.includes('INSERT INTO records (') && sql.includes('record_id, workspace_id')) {
        if (insertedRecord) return { rows: [], rowCount: 0 };
        insertedRecord = { record_id: values[0], happened_at: values[4] };
        writes.records += 1;
        return { rows: [insertedRecord], rowCount: 1 };
      }
      if (sql.includes('SELECT record_id, happened_at FROM records')) {
        return { rows: insertedRecord ? [insertedRecord] : [] };
      }
      if (sql.includes('INSERT INTO record_weights')) writes.weights += 1;
      if (sql.includes('INSERT INTO record_prices')) writes.prices += 1;
      if (sql.includes('INSERT INTO record_amounts')) writes.amounts += 1;
      return { rows: [], rowCount: 1 };
    },
    release() {},
  });
  return { pool, writes };
};

const createProvisioningPool = (existingAdmin = null) => {
  const profiles = new Map();
  let nextId = 1;
  if (existingAdmin) profiles.set(existingAdmin.auth_subject, existingAdmin);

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
      if (sql.includes('lower(email) = $1')) {
        const user = [...profiles.values()].find(
          (profile) => profile.email.toLowerCase() === values[0]
        );
        return { rows: user ? [{
          user_id: user.user_id,
          auth_subject: user.auth_subject,
          email: user.email,
          full_name: user.full_name,
        }] : [] };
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
          if (sql.includes('lower(email) = $1')) {
            const user = [...profiles.values()].find(
              (profile) => profile.email.toLowerCase() === values[0]
            );
            currentUser = user;
            return { rows: user ? [{
              user_id: user.user_id,
              auth_subject: user.auth_subject,
              email: user.email,
              full_name: user.full_name,
            }] : [] };
          }
          if (sql.includes('SELECT user_id FROM users WHERE auth_subject = $1')) {
            return { rows: [], rowCount: 0 };
          }
          if (sql.includes('INSERT INTO users')) {
            const isEnvAdmin = sql.includes("'Administrator'");
            currentUser = {
              user_id: `managed-user-${nextId++}`,
              email: values[0],
              full_name: isEnvAdmin ? 'Administrator' : values[1],
              auth_subject: isEnvAdmin ? values[1] : values[2],
            };
            profiles.set(currentUser.auth_subject, currentUser);
            return { rows: [{
              user_id: currentUser.user_id,
              auth_subject: currentUser.auth_subject,
              email: currentUser.email,
              full_name: currentUser.full_name,
            }], rowCount: 1 };
          }
          if (sql.includes('UPDATE users SET auth_subject = $1')) {
            const oldSubject = currentUser.auth_subject;
            currentUser.auth_subject = values[0];
            profiles.delete(oldSubject);
            profiles.set(currentUser.auth_subject, currentUser);
          }
          if (sql.includes('INSERT INTO user_roles')) {
            currentUser.role_code = sql.includes("'admin'") ? 'admin' : values[2] || 'member';
          }
          if (sql.includes('INSERT INTO account_approvals')) {
            currentUser.status_code = sql.includes("'approved'") ? 'approved' : values[2] || 'pending';
          }
          if (sql.includes('UPDATE account_approvals')) {
            currentUser.status_code = 'approved';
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

test('verified Neon identities are provisioned as members, while the configured admin is approved', async (t) => {
  const { server, baseUrl, adminCookie } = await createTestServer(createProvisioningPool());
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
    headers: {
      authorization: 'Bearer fresh-admin-token',
      cookie: adminCookie,
    },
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

test('verified Neon admin identity replaces a legacy environment subject', async (t) => {
  const pool = createProvisioningPool({
    user_id: 'legacy-admin',
    auth_subject: 'env-admin:admin@gmail.com',
    email: 'admin@gmail.com',
    full_name: 'Administrator',
    role_code: 'admin',
    status_code: 'approved',
  });
  const { server, baseUrl, adminCookie } = await createTestServer(pool);
  t.after(() => server.close());

  const adminResponse = await fetch(`${baseUrl}/api/auth/me`, {
    headers: {
      authorization: 'Bearer fresh-admin-token',
      cookie: adminCookie,
    },
  });
  assert.equal(adminResponse.status, 200);
  assert.equal((await adminResponse.json()).user.role, 'admin');
});

test('admin access requires both password verification and a Neon session', async (t) => {
  const { server, baseUrl } = await createTestServer(createProvisioningPool());
  t.after(() => server.close());

  const otpOnly = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { authorization: 'Bearer fresh-admin-token' },
  });
  assert.equal(otpOnly.status, 403);
  assert.equal((await otpOnly.json()).error.code, 'ADMIN_PASSWORD_REQUIRED');

  const wrongPassword = await fetch(`${baseUrl}/api/auth/admin/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'admin@gmail.com', password: 'wrong-password' }),
  });
  assert.equal(wrongPassword.status, 401);

  const passwordVerified = await fetch(`${baseUrl}/api/auth/admin/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'admin@gmail.com', password: ADMIN_PASSWORD }),
  });
  assert.equal(passwordVerified.status, 200);
  assert.deepEqual(await passwordVerified.json(), { ok: true });
  const proofCookie = passwordVerified.headers.get('set-cookie');
  assert.match(proofCookie, /HttpOnly/);

  const passwordOnly = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { cookie: proofCookie.split(';')[0] },
  });
  assert.equal(passwordOnly.status, 401);

  const adminAccess = await fetch(`${baseUrl}/api/auth/me`, {
    headers: {
      authorization: 'Bearer fresh-admin-token',
      cookie: proofCookie.split(';')[0],
    },
  });
  assert.equal(adminAccess.status, 200);
  assert.equal((await adminAccess.json()).user.role, 'admin');
});

test('pending users are gated and account approvals require an administrator', async (t) => {
  const { server, baseUrl, adminToken, adminCookie } = await createTestServer(createFakePool());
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
    headers: adminHeaders(adminToken, adminCookie),
  });
  assert.equal(adminResponse.status, 200);

  const approvalResponse = await fetch(`${baseUrl}/api/accounts/pending`, {
    headers: adminHeaders(adminToken, adminCookie),
  });
  assert.equal(approvalResponse.status, 200);
  assert.deepEqual(await approvalResponse.json(), { accounts: [] });
});

test('record deletion is admin-only', async (t) => {
  const pool = createFakePool();
  const baseQuery = pool.query.bind(pool);
  let deletionCount = 0;
  pool.query = async (sql, values) => {
    if (sql.includes('DELETE FROM records')) {
      deletionCount += 1;
      return { rowCount: 1 };
    }
    return baseQuery(sql, values);
  };
  const { server, baseUrl, adminToken, adminCookie } = await createTestServer(pool);
  t.after(() => server.close());

  const memberResponse = await fetch(`${baseUrl}/api/records/00000000-0000-4000-8000-000000000010`, {
    method: 'DELETE',
    headers: { authorization: 'Bearer member-token' },
  });
  assert.equal(memberResponse.status, 403);
  assert.equal(deletionCount, 0);

  const adminResponse = await fetch(`${baseUrl}/api/records/00000000-0000-4000-8000-000000000010`, {
    method: 'DELETE',
    headers: adminHeaders(adminToken, adminCookie),
  });
  assert.equal(adminResponse.status, 204);
  assert.equal(deletionCount, 1);
});

test('record create retries are idempotent and do not duplicate amounts', async (t) => {
  const { pool, writes } = createRecordMutationPool();
  const { server, baseUrl, adminToken, adminCookie } = await createTestServer(pool);
  t.after(() => server.close());
  const recordId = '00000000-0000-4000-8000-000000000011';

  const createRequest = () => fetch(`${baseUrl}/api/records`, {
    method: 'POST',
    headers: {
      ...adminHeaders(adminToken, adminCookie),
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      id: recordId,
      workerId: '00000000-0000-4000-8000-000000000012',
      category: 'payout',
      happenedAt: '2026-01-01T10:00:00.000Z',
      weightLbs: 2,
      pricePerPound: 100,
      amounts: { amount_paid: 200 },
    }),
  });

  assert.equal((await createRequest()).status, 201);
  assert.equal((await createRequest()).status, 200);
  assert.deepEqual(writes, { records: 1, weights: 1, prices: 1, amounts: 1 });
});

test('other records can be created without a worker while worker records require one', async (t) => {
  const { pool } = createRecordMutationPool();
  const { server, baseUrl, adminToken, adminCookie } = await createTestServer(pool);
  t.after(() => server.close());

  const otherResponse = await fetch(`${baseUrl}/api/records`, {
    method: 'POST',
    headers: {
      ...adminHeaders(adminToken, adminCookie),
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      id: '00000000-0000-4000-8000-000000000020',
      category: 'other',
      happenedAt: '2026-01-01T10:00:00.000Z',
      purpose: 'Mercury purchase',
      amounts: { other_amount: 50 },
    }),
  });
  assert.equal(otherResponse.status, 201);
  assert.equal((await otherResponse.json()).record.workerId, null);

  const payoutResponse = await fetch(`${baseUrl}/api/records`, {
    method: 'POST',
    headers: {
      ...adminHeaders(adminToken, adminCookie),
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      category: 'payout',
      happenedAt: '2026-01-01T10:00:00.000Z',
      weightLbs: 2,
      pricePerPound: 100,
      amounts: { amount_paid: 200 },
    }),
  });
  assert.equal(payoutResponse.status, 400);
});

test('weekly expenses are calculated from database records and saved entries remain supported', async (t) => {
  const pool = createFakePool();
  const baseQuery = pool.query.bind(pool);
  let savedEntry = null;
  pool.query = async (sql, values) => {
    if (sql.includes('FROM workspace_settings s')) {
      return { rows: [{ capital: '500000.00', default_price_per_pound: '900.00' }] };
    }
    if (sql.includes('AS opening_chop_owed')) {
      return { rows: [{ opening_chop_owed: '40.00' }] };
    }
    if (sql.includes('AS weight_g')) {
      assert.deepEqual(values, [
        '00000000-0000-4000-8000-000000000001',
        '2026-01-07',
        '2026-01-06',
      ]);
      return { rows: [{ weight_g: '920.0000', record_count: 2 }] };
    }
    if (sql.includes('FROM weekly_expense_daily_totals')) {
      assert.deepEqual(values, ['00000000-0000-4000-8000-000000000001', '2026-01-05']);
      return {
        rows: [
          {
            day_index: 0,
            weight_g: '465.6667',
            amount_paid: '99999.00',
            chop_owed: '100.00',
            tips: '23.00',
            others: '5.00',
          },
          {
            day_index: 1,
            weight_g: '440.0000',
            amount_paid: '49500.00',
            chop_owed: '-20.00',
            tips: '10.00',
            others: '0.00',
          },
        ],
      };
    }
    if (sql.includes('INSERT INTO weekly_expense_weeks')) {
      return { rows: [{ capital: String(values[2]) }] };
    }
    if (sql.includes('INSERT INTO weekly_expense_entries')) {
      savedEntry = {
        day_index: values[2],
        weight_g: values[3],
        chop_owed: values[4],
        tips: values[5],
        others: values[6],
      };
      return { rows: [savedEntry] };
    }
    return baseQuery(sql, values);
  };
  const { server, baseUrl, adminToken, adminCookie } = await createTestServer(pool);
  t.after(() => server.close());

  const getResponse = await fetch(`${baseUrl}/api/weekly-expenses/2026-01-05?throughDay=6`, {
    headers: adminHeaders(adminToken, adminCookie),
  });
  assert.equal(getResponse.status, 200);
  const loaded = await getResponse.json();
  assert.equal(loaded.capital, 500000);
  assert.equal(loaded.pricePerGram, 900);
  assert.equal(loaded.throughDay, 6);
  assert.equal(loaded.openingChopOwed, 40);
  assert.equal(loaded.entries.length, 7);
  assert.equal(loaded.entries[0].weight, 465.6667);
  assert.equal(loaded.entries[0].pricePerGram, 900);
  assert.equal(loaded.entries[0].amountPaid, 52387);
  assert.equal(loaded.entries[0].chopOwed, 100);
  assert.equal(loaded.entries[0].tips, 23);
  assert.equal(loaded.entries[0].others, 5);
  assert.equal(loaded.entries[0].overallTotal, 52392);
  assert.equal(loaded.entries[1].weight, 440);
  assert.equal(loaded.entries[1].amountPaid, 49500);
  assert.equal(loaded.entries[1].chopOwed, -20);
  assert.equal(loaded.entries[1].overallTotal, 49500);
  assert.equal(loaded.entries[2].weight, null);
  assert.equal(loaded.entries[2].pricePerGram, 900);
  assert.equal(loaded.entries[2].amountPaid, null);
  assert.equal(loaded.entries[2].overallTotal, null);
  assert.equal(loaded.entries[6].weight, null);

  const invalidDayResponse = await fetch(
    `${baseUrl}/api/weekly-expenses/2026-01-05?throughDay=9`,
    { headers: adminHeaders(adminToken, adminCookie) }
  );
  assert.equal(invalidDayResponse.status, 400);

  const putResponse = await fetch(`${baseUrl}/api/weekly-expenses/2026-01-05/1`, {
    method: 'PUT',
    headers: {
      ...adminHeaders(adminToken, adminCookie),
      'content-type': 'application/json',
    },
    body: JSON.stringify({ weight: 412, chopOwed: 80, tips: 20, others: 0 }),
  });
  assert.equal(putResponse.status, 200);
  assert.deepEqual(savedEntry, {
    day_index: 1,
    weight_g: 412,
    chop_owed: 80,
    tips: 20,
    others: 0,
  });

  const weightResponse = await fetch(
    `${baseUrl}/api/weekly-expenses/refinery-weight?after=2026-01-05&through=2026-01-06`,
    {
      headers: adminHeaders(adminToken, adminCookie),
    }
  );
  assert.equal(weightResponse.status, 200);
  const weightData = await weightResponse.json();
  assert.equal(weightData.weightGrams, 920);
  assert.equal(weightData.recordCount, 2);
});

test('permanent account removal is blocked before the retention period', async (t) => {
  const { pool } = createRecordMutationPool();
  const { server, baseUrl, adminToken, adminCookie } = await createTestServer(pool);
  t.after(() => server.close());

  const response = await fetch(`${baseUrl}/api/accounts/00000000-0000-4000-8000-000000000013`, {
    method: 'DELETE',
    headers: adminHeaders(adminToken, adminCookie),
  });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error.code, 'ACCOUNT_RETENTION');
});

test('members can rename their own account and administrators can rename other accounts', async (t) => {
  const { server, baseUrl, adminToken, adminCookie } = await createTestServer(createAccountWorkerManagementPool());
  t.after(() => server.close());

  const memberRename = await fetch(`${baseUrl}/api/accounts/${MEMBER_ID}/name`, {
    method: 'PATCH',
    headers: {
      authorization: 'Bearer member-token',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ name: 'Updated Member' }),
  });
  assert.equal(memberRename.status, 200);
  assert.deepEqual(await memberRename.json(), {
    account: { id: MEMBER_ID, name: 'Updated Member' },
  });

  const forbiddenRename = await fetch(`${baseUrl}/api/accounts/${ADMIN_ID}/name`, {
    method: 'PATCH',
    headers: {
      authorization: 'Bearer member-token',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ name: 'Changed by member' }),
  });
  assert.equal(forbiddenRename.status, 403);

  const adminRename = await fetch(`${baseUrl}/api/accounts/${MEMBER_ID}/name`, {
    method: 'PATCH',
    headers: {
      ...adminHeaders(adminToken, adminCookie),
      'content-type': 'application/json',
    },
    body: JSON.stringify({ name: 'Admin Updated Member' }),
  });
  assert.equal(adminRename.status, 200);
  assert.deepEqual(await adminRename.json(), {
    account: { id: MEMBER_ID, name: 'Admin Updated Member' },
  });
});

test('approved members can rename workers, but only admins can delete them', async (t) => {
  const pool = createAccountWorkerManagementPool();
  const { server, baseUrl, adminToken, adminCookie } = await createTestServer(pool);
  t.after(() => server.close());
  const workerId = '00000000-0000-4000-8000-000000000014';

  const rename = await fetch(`${baseUrl}/api/workers/${workerId}/name`, {
    method: 'PATCH',
    headers: {
      authorization: 'Bearer member-token',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ name: 'Renamed Worker' }),
  });
  assert.equal(rename.status, 200);
  assert.deepEqual(await rename.json(), {
    worker: { id: workerId, name: 'Renamed Worker' },
  });

  const memberDelete = await fetch(`${baseUrl}/api/workers/${workerId}`, {
    method: 'DELETE',
    headers: { authorization: 'Bearer member-token' },
  });
  assert.equal(memberDelete.status, 403);

  const adminDelete = await fetch(`${baseUrl}/api/workers/${workerId}`, {
    method: 'DELETE',
    headers: adminHeaders(adminToken, adminCookie),
  });
  assert.equal(adminDelete.status, 204);
});
