import bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import jwt from 'jsonwebtoken';

const WORKSPACE_ID = '00000000-0000-4000-8000-000000000001';
const SESSION_COOKIE = 'goldledger_session';
const SESSION_TTL_SECONDS = 60 * 60 * 12;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const WORKER_STATUSES = new Set(['active', 'on_leave', 'stopped_working', 'not_active']);
const RECORD_AMOUNT_TYPES = new Set([
  'chops_given',
  'chops_repaid',
  'amount_paid',
  'amount_allowed',
  'chop_paid_back',
]);
const CATEGORY_AMOUNT_TYPES = {
  chops: new Set(['chops_given']),
  'chops-paid': new Set(['chops_repaid']),
  payout: new Set(['amount_paid', 'amount_allowed', 'chop_paid_back']),
};

const sendError = (response, status, code, message) =>
  response.status(status).json({ error: { code, message } });

const publicUser = (user) => ({
  id: user.user_id,
  email: user.email,
  name: user.full_name,
  role: user.role,
});

const validateCredentials = ({ email, password }) => {
  if (typeof email !== 'string' || !EMAIL_PATTERN.test(email.trim())) {
    return 'Enter a valid email address.';
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    return 'Password must be between 8 and 128 characters.';
  }
  return null;
};

const validateAmount = (value) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

const csvCell = (value) => {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const sendCsv = (response, filename, headers, rows) => {
  const contents = [headers, ...rows]
    .map((row) => row.map(csvCell).join(','))
    .join('\r\n');
  response
    .type('text/csv')
    .attachment(filename)
    .send(contents);
};

export const createApp = (pool, config) => {
  const app = express();
  const authRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({
    origin: config.frontendOrigin,
    credentials: true,
  }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  const authenticate = async (request, response, next) => {
    const token = request.cookies[SESSION_COOKIE];
    if (!token) return sendError(response, 401, 'UNAUTHENTICATED', 'Sign in is required.');

    let claims;
    try {
      claims = jwt.verify(token, config.jwtSecret);
    } catch {
      return sendError(response, 401, 'UNAUTHENTICATED', 'Your session has expired. Sign in again.');
    }

    try {
      const result = await pool.query(
        `SELECT u.user_id, u.email, u.full_name, aa.status_code,
          EXISTS (
            SELECT 1 FROM user_roles ur
            WHERE ur.workspace_id = wm.workspace_id
              AND ur.user_id = u.user_id
              AND ur.role_code = 'admin'
          ) AS is_admin
         FROM users u
         JOIN workspace_memberships wm ON wm.user_id = u.user_id
         JOIN account_approvals aa
           ON aa.workspace_id = wm.workspace_id AND aa.user_id = u.user_id
         WHERE u.user_id = $1 AND wm.workspace_id = $2`,
        [claims.sub, WORKSPACE_ID]
      );
      const user = result.rows[0];
      if (!user || user.status_code !== 'approved') {
        return sendError(response, 403, 'ACCOUNT_NOT_APPROVED', 'This account is not approved.');
      }

      request.user = {
        ...user,
        role: user.is_admin ? 'admin' : 'member',
        workspace_id: WORKSPACE_ID,
      };
      return next();
    } catch (error) {
      return next(error);
    }
  };

  const requireAdmin = (request, response, next) => {
    if (request.user.role !== 'admin') {
      return sendError(response, 403, 'FORBIDDEN', 'Administrator access is required.');
    }
    return next();
  };

  const setSessionCookie = (response, userId) => {
    const token = jwt.sign(
      { sub: userId },
      config.jwtSecret,
      { expiresIn: SESSION_TTL_SECONDS }
    );
    response.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: config.isProduction,
      sameSite: 'lax',
      maxAge: SESSION_TTL_SECONDS * 1000,
      path: '/',
    });
  };

  const clearSessionCookie = (response) => {
    response.clearCookie(SESSION_COOKIE, {
      httpOnly: true,
      secure: config.isProduction,
      sameSite: 'lax',
      path: '/',
    });
  };

  app.get('/api/health', async (request, response, next) => {
    try {
      await pool.query('SELECT 1');
      response.json({ status: 'ok' });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/signup', authRateLimit, async (request, response, next) => {
    const { name, email, password } = request.body || {};
    const credentialError = validateCredentials({ email, password });
    if (credentialError) {
      return sendError(response, 400, 'INVALID_INPUT', credentialError);
    }
    if (email.trim().toLowerCase() === config.adminEmail) {
      return sendError(response, 409, 'RESERVED_EMAIL', 'This email is reserved for the provisioned administrator.');
    }
    if (typeof name !== 'string' || name.trim().length < 1 || name.trim().length > 120) {
      return sendError(response, 400, 'INVALID_INPUT', 'Name must be between 1 and 120 characters.');
    }

    const client = await pool.connect();
    try {
      const passwordHash = await bcrypt.hash(password, 12);
      await client.query('BEGIN');
      const insertedUser = await client.query(
        'INSERT INTO users (email, full_name, password_hash) VALUES ($1, $2, $3) RETURNING user_id, email, full_name',
        [email.trim().toLowerCase(), name.trim(), passwordHash]
      );
      const user = insertedUser.rows[0];
      await client.query(
        'INSERT INTO workspace_memberships (workspace_id, user_id) VALUES ($1, $2)',
        [WORKSPACE_ID, user.user_id]
      );
      await client.query(
        "INSERT INTO user_roles (workspace_id, user_id, role_code) VALUES ($1, $2, 'member')",
        [WORKSPACE_ID, user.user_id]
      );
      await client.query(
        "INSERT INTO account_approvals (workspace_id, user_id, status_code) VALUES ($1, $2, 'pending')",
        [WORKSPACE_ID, user.user_id]
      );
      await client.query('COMMIT');
      return response.status(201).json({
        account: { ...publicUser({ ...user, role: 'member' }), status: 'pending' },
      });
    } catch (error) {
      await client.query('ROLLBACK');
      if (error.code === '23505') {
        return sendError(response, 409, 'EMAIL_EXISTS', 'An account with this email already exists.');
      }
      return next(error);
    } finally {
      client.release();
    }
  });

  app.post('/api/auth/login', authRateLimit, async (request, response, next) => {
    const { email, password } = request.body || {};
    const credentialError = validateCredentials({ email, password });
    if (credentialError) {
      return sendError(response, 400, 'INVALID_INPUT', credentialError);
    }

    try {
      const result = await pool.query(
        `SELECT u.user_id, u.email, u.full_name, u.password_hash, aa.status_code,
          EXISTS (
            SELECT 1 FROM user_roles ur
            WHERE ur.workspace_id = wm.workspace_id
              AND ur.user_id = u.user_id
              AND ur.role_code = 'admin'
          ) AS is_admin
         FROM users u
         JOIN workspace_memberships wm ON wm.user_id = u.user_id
         JOIN account_approvals aa
           ON aa.workspace_id = wm.workspace_id AND aa.user_id = u.user_id
         WHERE lower(u.email) = lower($1) AND wm.workspace_id = $2`,
        [email.trim(), WORKSPACE_ID]
      );
      const user = result.rows[0];
      if (!user || !(await bcrypt.compare(password, user.password_hash))) {
        return sendError(response, 401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
      }
      if (user.status_code !== 'approved') {
        return sendError(
          response,
          403,
          user.status_code === 'pending' ? 'ACCOUNT_PENDING' : 'ACCOUNT_REJECTED',
          user.status_code === 'pending'
            ? 'Your account is pending approval. Please contact the administrator.'
            : 'This account was not approved. Please contact the administrator.'
        );
      }

      setSessionCookie(response, user.user_id);
      return response.json({
        user: publicUser({ ...user, role: user.is_admin ? 'admin' : 'member' }),
      });
    } catch (error) {
      return next(error);
    }
  });

  app.post('/api/auth/logout', (request, response) => {
    clearSessionCookie(response);
    response.status(204).end();
  });

  app.get('/api/auth/me', authenticate, (request, response) => {
    response.json({ user: publicUser(request.user) });
  });

  app.get('/api/accounts/pending', authenticate, requireAdmin, async (request, response, next) => {
    try {
      const result = await pool.query(
        `SELECT u.user_id, u.email, u.full_name, aa.requested_at
         FROM account_approvals aa
         JOIN users u ON u.user_id = aa.user_id
         WHERE aa.workspace_id = $1 AND aa.status_code = 'pending'
         ORDER BY aa.requested_at`,
        [WORKSPACE_ID]
      );
      response.json({
        accounts: result.rows.map((row) => ({
          id: row.user_id,
          email: row.email,
          name: row.full_name,
          requestedAt: row.requested_at,
          status: 'pending',
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  app.patch('/api/accounts/:userId/approval', authenticate, requireAdmin, async (request, response, next) => {
    const { userId } = request.params;
    const { status } = request.body || {};
    if (!UUID_PATTERN.test(userId) || !['approved', 'rejected'].includes(status)) {
      return sendError(response, 400, 'INVALID_INPUT', 'Provide a valid account ID and approval status.');
    }

    try {
      const result = await pool.query(
        `UPDATE account_approvals
         SET status_code = $1, reviewed_at = now(), reviewed_by_user_id = $2
         WHERE workspace_id = $3 AND user_id = $4
         RETURNING user_id, status_code`,
        [status, request.user.user_id, WORKSPACE_ID, userId]
      );
      if (!result.rowCount) {
        return sendError(response, 404, 'ACCOUNT_NOT_FOUND', 'Account approval request was not found.');
      }
      response.json({
        account: { id: result.rows[0].user_id, status: result.rows[0].status_code },
      });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/settings', authenticate, async (request, response, next) => {
    try {
      const result = await pool.query(
        `SELECT w.name AS shop_name, s.currency_code, s.default_weight_unit,
          s.default_price_per_pound
         FROM workspaces w
         JOIN workspace_settings s ON s.workspace_id = w.workspace_id
         WHERE w.workspace_id = $1`,
        [WORKSPACE_ID]
      );
      response.json({ settings: result.rows[0] || null });
    } catch (error) {
      next(error);
    }
  });

  app.put('/api/settings', authenticate, requireAdmin, async (request, response, next) => {
    const {
      shopName,
      currencyCode,
      defaultWeightUnit,
      defaultPricePerPound,
    } = request.body || {};
    if (
      typeof shopName !== 'string' ||
      shopName.trim().length < 1 ||
      shopName.trim().length > 120 ||
      !['GHS', 'USD'].includes(currencyCode) ||
      !['lbs', 'g'].includes(defaultWeightUnit) ||
      !validateAmount(defaultPricePerPound)
    ) {
      return sendError(response, 400, 'INVALID_INPUT', 'One or more settings values are invalid.');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'UPDATE workspaces SET name = $1 WHERE workspace_id = $2',
        [shopName.trim(), WORKSPACE_ID]
      );
      const result = await client.query(
        `UPDATE workspace_settings
         SET currency_code = $1, default_weight_unit = $2,
             default_price_per_pound = $3, updated_at = now()
         WHERE workspace_id = $4
         RETURNING currency_code, default_weight_unit, default_price_per_pound`,
        [currencyCode, defaultWeightUnit, defaultPricePerPound, WORKSPACE_ID]
      );
      await client.query('COMMIT');
      response.json({
        settings: {
          shop_name: shopName.trim(),
          ...result.rows[0],
        },
      });
    } catch (error) {
      await client.query('ROLLBACK');
      next(error);
    } finally {
      client.release();
    }
  });

  app.get('/api/workers', authenticate, async (request, response, next) => {
    try {
      const result = await pool.query(
        `SELECT w.worker_id, w.name, w.created_at,
          count(DISTINCT r.record_id)::int AS records_count,
          COALESCE(sum(rw.weight_lbs), 0)::numeric(14, 4) AS weight_lbs,
          (
            COALESCE(
              (SELECT sum(ra.amount)
               FROM records r2
               JOIN record_amounts ra ON ra.record_id = r2.record_id
               WHERE r2.worker_id = w.worker_id
                 AND ra.amount_type_code = 'chops_given'),
              0
            )
            -
            COALESCE(
              (SELECT sum(ra.amount)
               FROM records r2
               JOIN record_amounts ra ON ra.record_id = r2.record_id
               WHERE r2.worker_id = w.worker_id
                 AND ra.amount_type_code = 'chops_repaid'),
              0
            )
          )::numeric(14, 2) AS chop_balance,
          COALESCE(
            (SELECT wso.status_code
             FROM worker_status_overrides wso
             WHERE wso.worker_id = w.worker_id),
            CASE
              WHEN max(r.happened_at) IS NULL THEN 'active'
              WHEN max(r.happened_at) < now() - interval '7 days' THEN 'not_active'
              ELSE 'active'
            END
          ) AS status
         FROM workers w
         LEFT JOIN records r ON r.worker_id = w.worker_id
         LEFT JOIN record_weights rw ON rw.record_id = r.record_id
         WHERE w.workspace_id = $1
         GROUP BY w.worker_id
         ORDER BY w.created_at DESC`,
        [WORKSPACE_ID]
      );
      response.json({
        workers: result.rows.map((row) => ({
          id: row.worker_id,
          name: row.name,
          createdAt: row.created_at,
          recordsCount: row.records_count,
          weightLbs: Number(row.weight_lbs),
          chopBalance: Number(row.chop_balance),
          status: row.status,
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/workers', authenticate, async (request, response, next) => {
    const { name } = request.body || {};
    if (typeof name !== 'string' || name.trim().length < 1 || name.trim().length > 120) {
      return sendError(response, 400, 'INVALID_INPUT', 'Worker name must be between 1 and 120 characters.');
    }

    try {
      const result = await pool.query(
        `INSERT INTO workers (workspace_id, name, created_by_user_id)
         VALUES ($1, $2, $3)
         RETURNING worker_id, name, created_at`,
        [WORKSPACE_ID, name.trim(), request.user.user_id]
      );
      const worker = result.rows[0];
      response.status(201).json({
        worker: {
          id: worker.worker_id,
          name: worker.name,
          createdAt: worker.created_at,
          recordsCount: 0,
          weightLbs: 0,
          chopBalance: 0,
          status: 'active',
        },
      });
    } catch (error) {
      next(error);
    }
  });

  app.patch('/api/workers/:workerId/status', authenticate, async (request, response, next) => {
    const { workerId } = request.params;
    const { status } = request.body || {};
    if (!UUID_PATTERN.test(workerId) || !WORKER_STATUSES.has(status)) {
      return sendError(response, 400, 'INVALID_INPUT', 'Provide a valid worker ID and status.');
    }

    try {
      const result = await pool.query(
        `INSERT INTO worker_status_overrides (worker_id, status_code, updated_by_user_id)
         SELECT worker_id, $1, $2 FROM workers
         WHERE worker_id = $3 AND workspace_id = $4
         ON CONFLICT (worker_id) DO UPDATE
           SET status_code = EXCLUDED.status_code,
               updated_by_user_id = EXCLUDED.updated_by_user_id,
               updated_at = now()
         RETURNING worker_id, status_code`,
        [status, request.user.user_id, workerId, WORKSPACE_ID]
      );
      if (!result.rowCount) {
        return sendError(response, 404, 'WORKER_NOT_FOUND', 'Worker was not found.');
      }
      response.json({
        worker: { id: workerId, status: result.rows[0].status_code },
      });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/records', authenticate, async (request, response, next) => {
    try {
      const result = await pool.query(
        `SELECT r.record_id, r.category_code, r.happened_at,
          w.worker_id, w.name AS worker_name, rw.weight_lbs, rp.price_per_pound,
          COALESCE(
            (SELECT jsonb_object_agg(ra.amount_type_code, ra.amount)
             FROM record_amounts ra WHERE ra.record_id = r.record_id),
            '{}'::jsonb
          ) AS amounts
         FROM records r
         JOIN workers w ON w.worker_id = r.worker_id
         LEFT JOIN record_weights rw ON rw.record_id = r.record_id
         LEFT JOIN record_prices rp ON rp.record_id = r.record_id
         WHERE r.workspace_id = $1
         ORDER BY r.happened_at DESC
         LIMIT 1000`,
        [WORKSPACE_ID]
      );
      response.json({
        records: result.rows.map((row) => ({
          id: row.record_id,
          category: row.category_code,
          happenedAt: row.happened_at,
          worker: { id: row.worker_id, name: row.worker_name },
          weightLbs: row.weight_lbs === null ? null : Number(row.weight_lbs),
          pricePerPound: row.price_per_pound === null ? null : Number(row.price_per_pound),
          amounts: row.amounts,
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/records', authenticate, async (request, response, next) => {
    const {
      workerId,
      category,
      happenedAt,
      weightLbs,
      pricePerPound,
      amounts = {},
    } = request.body || {};
    if (
      !UUID_PATTERN.test(workerId || '') ||
      !Object.hasOwn(CATEGORY_AMOUNT_TYPES, category) ||
      !amounts ||
      typeof amounts !== 'object' ||
      Array.isArray(amounts) ||
      Object.keys(amounts).some((type) =>
        !RECORD_AMOUNT_TYPES.has(type) || !CATEGORY_AMOUNT_TYPES[category].has(type)
      ) ||
      Object.values(amounts).some((amount) => !validateAmount(amount))
    ) {
      return sendError(response, 400, 'INVALID_INPUT', 'Record details are invalid.');
    }
    if (category === 'payout' && (
      typeof weightLbs !== 'number' || !Number.isFinite(weightLbs) || weightLbs <= 0 ||
      !validateAmount(pricePerPound) ||
      !Object.hasOwn(amounts, 'amount_paid')
    )) {
      return sendError(response, 400, 'INVALID_INPUT', 'Gold purchases need a weight, price, and amount paid.');
    }
    if (category !== 'payout' && Object.keys(amounts).length !== 1) {
      return sendError(response, 400, 'INVALID_INPUT', 'Chop records need their corresponding amount.');
    }

    const occurredAt = happenedAt === undefined ? new Date() : new Date(happenedAt);
    if (Number.isNaN(occurredAt.getTime())) {
      return sendError(response, 400, 'INVALID_INPUT', 'Record date is invalid.');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const inserted = await client.query(
        `INSERT INTO records (workspace_id, worker_id, category_code, happened_at, created_by_user_id)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING record_id, happened_at`,
        [WORKSPACE_ID, workerId, category, occurredAt, request.user.user_id]
      );
      const record = inserted.rows[0];

      if (category === 'payout') {
        await client.query(
          'INSERT INTO record_weights (record_id, weight_lbs) VALUES ($1, $2)',
          [record.record_id, weightLbs]
        );
        await client.query(
          "INSERT INTO record_prices (record_id, currency_code, price_per_pound) VALUES ($1, 'GHS', $2)",
          [record.record_id, pricePerPound]
        );
      }
      for (const [amountType, amount] of Object.entries(amounts)) {
        await client.query(
          `INSERT INTO record_amounts (record_id, amount_type_code, currency_code, amount)
           VALUES ($1, $2, 'GHS', $3)`,
          [record.record_id, amountType, amount]
        );
      }
      await client.query('COMMIT');
      response.status(201).json({
        record: {
          id: record.record_id,
          workerId,
          category,
          happenedAt: record.happened_at,
          weightLbs: category === 'payout' ? weightLbs : null,
          pricePerPound: category === 'payout' ? pricePerPound : null,
          amounts,
        },
      });
    } catch (error) {
      await client.query('ROLLBACK');
      if (error.code === '23503') {
        return sendError(response, 404, 'WORKER_NOT_FOUND', 'Worker was not found.');
      }
      return next(error);
    } finally {
      client.release();
    }
  });

  app.get('/api/exports/workers.csv', authenticate, requireAdmin, async (request, response, next) => {
    try {
      const result = await pool.query(
        `SELECT w.name,
          COALESCE(sum(rw.weight_lbs), 0)::numeric(14, 4) AS weight_lbs
         FROM workers w
         LEFT JOIN records r ON r.worker_id = w.worker_id
         LEFT JOIN record_weights rw ON rw.record_id = r.record_id
         WHERE w.workspace_id = $1
         GROUP BY w.worker_id
         ORDER BY w.name`,
        [WORKSPACE_ID]
      );
      sendCsv(
        response,
        'goldledger-workers.csv',
        ['Name', 'Total Weight (lbs)'],
        result.rows.map((row) => [row.name, row.weight_lbs])
      );
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/exports/records.csv', authenticate, requireAdmin, async (request, response, next) => {
    try {
      const result = await pool.query(
        `SELECT r.record_id, w.name AS worker_name, r.category_code, r.happened_at,
          rw.weight_lbs, rp.price_per_pound,
          COALESCE(
            (SELECT jsonb_object_agg(ra.amount_type_code, ra.amount)
             FROM record_amounts ra WHERE ra.record_id = r.record_id),
            '{}'::jsonb
          ) AS amounts
         FROM records r
         JOIN workers w ON w.worker_id = r.worker_id
         LEFT JOIN record_weights rw ON rw.record_id = r.record_id
         LEFT JOIN record_prices rp ON rp.record_id = r.record_id
         WHERE r.workspace_id = $1
         ORDER BY r.happened_at DESC`,
        [WORKSPACE_ID]
      );
      sendCsv(
        response,
        'goldledger-records.csv',
        ['Record ID', 'Worker', 'Category', 'Weight (lbs)', 'Price per pound (GHS)', 'Amounts (GHS)', 'Date & Time'],
        result.rows.map((row) => [
          row.record_id,
          row.worker_name,
          row.category_code,
          row.weight_lbs ?? '',
          row.price_per_pound ?? '',
          JSON.stringify(row.amounts),
          row.happened_at.toISOString(),
        ])
      );
    } catch (error) {
      next(error);
    }
  });

  app.use((request, response) =>
    sendError(response, 404, 'NOT_FOUND', 'API endpoint was not found.')
  );

  app.use((error, request, response, next) => {
    console.error('API request failed:', error);
    if (response.headersSent) return next(error);
    return sendError(response, 500, 'INTERNAL_ERROR', 'The request could not be completed.');
  });

  return app;
};

export const provisionBootstrapAdmin = async (pool, { email, password }) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const passwordHash = await bcrypt.hash(password, 12);
    let userResult = await client.query(
      'SELECT user_id, email, full_name FROM users WHERE lower(email) = lower($1)',
      [email]
    );
    let admin = userResult.rows[0];
    if (!admin) {
      userResult = await client.query(
        `INSERT INTO users (email, full_name, password_hash)
         VALUES ($1, $2, $3)
         RETURNING user_id, email, full_name`,
        [email, 'GoldLedger Administrator', passwordHash]
      );
      admin = userResult.rows[0];
    } else {
      await client.query(
        'UPDATE users SET password_hash = $1 WHERE user_id = $2',
        [passwordHash, admin.user_id]
      );
    }

    await client.query(
      'INSERT INTO workspace_memberships (workspace_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [WORKSPACE_ID, admin.user_id]
    );
    await client.query(
      "INSERT INTO user_roles (workspace_id, user_id, role_code) VALUES ($1, $2, 'admin') ON CONFLICT DO NOTHING",
      [WORKSPACE_ID, admin.user_id]
    );
    await client.query(
      `INSERT INTO account_approvals (
         workspace_id, user_id, status_code, reviewed_at
       ) VALUES ($1, $2, 'approved', now())
       ON CONFLICT (workspace_id, user_id) DO UPDATE
         SET status_code = 'approved', reviewed_at = now(), reviewed_by_user_id = NULL`,
      [WORKSPACE_ID, admin.user_id]
    );
    await client.query('COMMIT');
    console.log(`Bootstrap administrator is ready: ${email}`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};
