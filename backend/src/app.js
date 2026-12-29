import cors from 'cors';
import { scryptSync, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import {
  createAdminPasswordProofToken,
  verifyAdminPasswordProofToken,
  verifyManagedAuthToken,
} from './auth.js';

const WORKSPACE_ID = '00000000-0000-4000-8000-000000000001';
const GRAMS_PER_POUND = 453.592;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const WORKER_STATUSES = new Set(['active', 'on_leave', 'stopped_working', 'not_active']);
const RECORD_AMOUNT_TYPES = new Set([
  'chops_given',
  'chops_repaid',
  'amount_paid',
  'amount_allowed',
  'chop_paid_back',
  'other_amount',
]);
const CATEGORY_AMOUNT_TYPES = {
  chops: new Set(['chops_given']),
  'chops-paid': new Set(['chops_repaid']),
  payout: new Set(['amount_paid', 'amount_allowed', 'chop_paid_back']),
  other: new Set(['other_amount']),
};
const ACCOUNT_RETENTION_DAYS = 30;

const sendError = (response, status, code, message) =>
  response.status(status).json({ error: { code, message } });

const parseTimestamp = (value) => {
  if (typeof value !== 'string') return null;
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.getTime()) ? null : timestamp;
};

const saveSyncConflict = async (client, {
  operationId,
  entityType,
  entityId,
  proposedValue,
  serverValue,
  baseVersion,
  serverVersion,
  userId,
}) => {
  const result = await client.query(
    `INSERT INTO sync_conflicts (
       operation_id, workspace_id, entity_type, entity_id, proposed_value,
       server_value, base_version, server_version, requested_by_user_id
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (operation_id) DO UPDATE
       SET operation_id = EXCLUDED.operation_id
     RETURNING conflict_id, resolution`,
    [
      operationId,
      WORKSPACE_ID,
      entityType,
      entityId,
      JSON.stringify(proposedValue),
      JSON.stringify(serverValue),
      baseVersion,
      serverVersion,
      userId,
    ]
  );
  return result.rows[0];
};

const publicUser = (user) => ({
  id: user.user_id,
  email: user.email,
  name: user.full_name,
  role: user.role,
  status: user.status_code,
});

const validateAmount = (value) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const isValidDateOnly = (value) =>
  typeof value === 'string' &&
  DATE_ONLY_PATTERN.test(value) &&
  !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime());

const parseDateOnlyUtc = (value) => new Date(`${value}T00:00:00Z`);

const formatDateOnlyUtc = (date) => date.toISOString().slice(0, 10);

const addUtcDays = (date, days) => {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
};

const getUtcWeekStart = (date) => {
  const next = new Date(date);
  const weekdayOffset = (next.getUTCDay() + 6) % 7;
  next.setUTCDate(next.getUTCDate() - weekdayOffset);
  return next;
};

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

const userByAuthSubject = (pool, subject) => pool.query(
  `SELECT u.user_id, u.email, u.full_name, aa.status_code, u.deactivated_at,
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
   WHERE u.auth_subject = $1 AND wm.workspace_id = $2`,
  [subject, WORKSPACE_ID]
);

const provisionManagedAdmin = async (pool, identity, config) => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    let result = await client.query(
      `SELECT user_id, auth_subject, email, full_name
       FROM users
       WHERE lower(email) = $1
       FOR UPDATE`,
      [config.adminEmail]
    );
    let profile = result.rows[0];

    if (!profile) {
      result = await client.query(
        `INSERT INTO users (email, full_name, auth_subject)
         VALUES ($1, $2, $3)
         RETURNING user_id, auth_subject, email, full_name`,
        [identity.email, identity.name || 'Administrator', identity.sub]
      );
      profile = result.rows[0];
    } else if (profile.auth_subject !== identity.sub) {
      if (profile.auth_subject && !profile.auth_subject.startsWith('env-admin:')) {
        const conflict = new Error('This email is already linked to another account.');
        conflict.code = 'EMAIL_EXISTS';
        throw conflict;
      }
      await client.query(
        'UPDATE users SET auth_subject = $1 WHERE user_id = $2',
        [identity.sub, profile.user_id]
      );
    }

    await client.query(
      `INSERT INTO workspace_memberships (workspace_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT (workspace_id, user_id) DO NOTHING`,
      [WORKSPACE_ID, profile.user_id]
    );
    await client.query(
      `INSERT INTO user_roles (workspace_id, user_id, role_code)
       VALUES ($1, $2, 'admin')
       ON CONFLICT (workspace_id, user_id, role_code) DO NOTHING`,
      [WORKSPACE_ID, profile.user_id]
    );
    await client.query(
      `INSERT INTO account_approvals (
         workspace_id, user_id, status_code, reviewed_at
       ) VALUES ($1, $2, 'approved', now())
       ON CONFLICT (workspace_id, user_id) DO UPDATE
       SET status_code = 'approved',
           reviewed_at = COALESCE(account_approvals.reviewed_at, now())`,
      [WORKSPACE_ID, profile.user_id]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

const adminPasswordProofCookieName = 'goldledger_admin_password_verified';
const adminPasswordProofCookieOptions = (config) => ({
  httpOnly: true,
  secure: config.isProduction,
  sameSite: config.isProduction ? 'none' : 'lax',
  path: '/',
  maxAge: 8 * 60 * 60 * 1000,
});

const getAdminPasswordProofCookie = (request) => {
  const cookies = request.get('cookie') || '';
  const cookie = cookies
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${adminPasswordProofCookieName}=`));
  return cookie ? cookie.slice(adminPasswordProofCookieName.length + 1) : '';
};

const adminPasswordRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many admin password attempts. Try again later.',
    },
  },
});

const createUserProfile = async (pool, identity) => {
  const email = identity.email.trim().toLowerCase();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const existing = await client.query(
      'SELECT user_id FROM users WHERE auth_subject = $1',
      [identity.sub]
    );
    if (existing.rowCount) {
      await client.query('COMMIT');
      return;
    }

    const inserted = await client.query(
      `INSERT INTO users (email, full_name, auth_subject)
       VALUES ($1, $2, $3)
       RETURNING user_id`,
      [email, identity.name.trim(), identity.sub]
    );
    const userId = inserted.rows[0].user_id;

    await client.query(
      'INSERT INTO workspace_memberships (workspace_id, user_id) VALUES ($1, $2)',
      [WORKSPACE_ID, userId]
    );
    await client.query(
      `INSERT INTO user_roles (workspace_id, user_id, role_code)
       VALUES ($1, $2, 'member')`,
      [WORKSPACE_ID, userId]
    );
    await client.query(
      `INSERT INTO account_approvals (
         workspace_id, user_id, status_code, reviewed_at
       ) VALUES ($1, $2, 'pending', NULL)`,
      [WORKSPACE_ID, userId]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23505') {
      const existing = await pool.query(
        'SELECT 1 FROM users WHERE auth_subject = $1',
        [identity.sub]
      );
      if (existing.rowCount) return;

      const conflict = new Error('An account with this email already exists.');
      conflict.code = 'EMAIL_EXISTS';
      throw conflict;
    }
    throw error;
  } finally {
    client.release();
  }
};

export const createApp = (pool, config, verifyToken = verifyManagedAuthToken) => {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({
    origin: config.frontendOrigin,
    credentials: true,
  }));
  app.use(express.json({ limit: '1mb' }));

  const authenticate = async (request, response, next) => {
    const authorization = request.get('authorization') || '';
    const [scheme, token] = authorization.split(' ');
    if (scheme !== 'Bearer' || !token) {
      return sendError(response, 401, 'UNAUTHENTICATED', 'Sign in is required.');
    }

    let identity;
    try {
      identity = await verifyToken(token, config);
    } catch {
      return sendError(response, 401, 'UNAUTHENTICATED', 'Your session is invalid or has expired. Sign in again.');
    }

    const email = typeof identity.email === 'string' ? identity.email.trim().toLowerCase() : '';
    const name = typeof identity.name === 'string' && identity.name.trim()
      ? identity.name.trim()
      : email === config.adminEmail ? 'Administrator' : '';
    if (
      typeof identity.sub !== 'string' ||
      !EMAIL_PATTERN.test(email) ||
      !name ||
      identity.emailVerified !== true
    ) {
      return sendError(response, 403, 'EMAIL_NOT_VERIFIED', 'Verify your email address before using GoldLedger.');
    }
    identity = { ...identity, email, name };

    if (identity.email === config.adminEmail) {
      try {
        await verifyAdminPasswordProofToken(
          getAdminPasswordProofCookie(request),
          config
        );
      } catch {
        return sendError(
          response,
          403,
          'ADMIN_PASSWORD_REQUIRED',
          'Verify the configured admin password before using the email code.'
        );
      }
    }

    try {
      let result = await userByAuthSubject(pool, identity.sub);
      if (
        identity.email === config.adminEmail &&
        (!result.rows[0] || !result.rows[0].is_admin || result.rows[0].status_code !== 'approved')
      ) {
        await provisionManagedAdmin(pool, identity, config);
        result = await userByAuthSubject(pool, identity.sub);
      }
      if (!result.rows[0]) {
        await createUserProfile(pool, identity);
        result = await userByAuthSubject(pool, identity.sub);
      }
      const user = result.rows[0];
      if (!user) {
        return sendError(response, 409, 'EMAIL_EXISTS', 'This email is already linked to another account.');
      }
      if (user.deactivated_at) {
        return sendError(response, 403, 'ACCOUNT_DEACTIVATED', 'This account has been deactivated. Contact an administrator.');
      }

      request.user = {
        ...user,
        role: user.is_admin ? 'admin' : 'member',
        status_code: user.status_code,
        workspace_id: WORKSPACE_ID,
      };
      return next();
    } catch (error) {
      if (error.code === 'EMAIL_EXISTS') {
        return sendError(response, 409, 'EMAIL_EXISTS', error.message);
      }
      return next(error);
    }
  };

  const requireApproved = (request, response, next) => {
    if (request.user.status_code !== 'approved') {
      return sendError(
        response,
        403,
        request.user.status_code === 'pending' ? 'ACCOUNT_PENDING' : 'ACCOUNT_REJECTED',
        request.user.status_code === 'pending'
          ? 'Your account is pending approval. Please contact the administrator.'
          : 'This account was not approved. Please contact the administrator.'
      );
    }
    return next();
  };

  const requireAdmin = (request, response, next) => {
    if (request.user.role !== 'admin') {
      return sendError(response, 403, 'FORBIDDEN', 'Administrator access is required.');
    }
    return next();
  };

  app.get('/api/health', async (request, response, next) => {
    try {
      await pool.query('SELECT 1');
      response.json({ status: 'ok' });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/admin/login', adminPasswordRateLimit, async (request, response, next) => {
    const email = typeof request.body?.email === 'string'
      ? request.body.email.trim().toLowerCase()
      : '';
    const password = typeof request.body?.password === 'string'
      ? request.body.password
      : '';

    if (!EMAIL_PATTERN.test(email) || password.length === 0 || password.length > 128) {
      return sendError(response, 400, 'INVALID_CREDENTIALS', 'Enter a valid email and password.');
    }
    if (email !== config.adminEmail) {
      return sendError(response, 401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }
    if (!config.adminPasswordHash || !config.adminPasswordSalt || !config.adminSessionSecret) {
      return sendError(response, 503, 'ADMIN_AUTH_NOT_CONFIGURED', 'Admin password authentication is not configured.');
    }

    const submittedHash = scryptSync(password, config.adminPasswordSalt, config.adminPasswordHash.length);
    if (!timingSafeEqual(submittedHash, config.adminPasswordHash)) {
      return sendError(response, 401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }

    try {
      const proofToken = await createAdminPasswordProofToken(config);
      response.cookie(
        adminPasswordProofCookieName,
        proofToken,
        adminPasswordProofCookieOptions(config)
      );
      return response.json({ ok: true });
    } catch (error) {
      return next(error);
    }
  });

  app.post('/api/auth/admin/logout', (request, response) => {
    const { maxAge, ...clearOptions } = adminPasswordProofCookieOptions(config);
    response.clearCookie(adminPasswordProofCookieName, clearOptions);
    return response.status(204).end();
  });

  app.get('/api/auth/me', authenticate, (request, response) => {
    response.json({ user: publicUser(request.user) });
  });

  app.get('/api/accounts/pending', authenticate, requireApproved, requireAdmin, async (request, response, next) => {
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

  app.patch('/api/accounts/:userId/approval', authenticate, requireApproved, requireAdmin, async (request, response, next) => {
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

  app.get('/api/accounts', authenticate, requireApproved, requireAdmin, async (request, response, next) => {
    try {
      const result = await pool.query(
        `SELECT u.user_id, u.email, u.full_name, aa.status_code, aa.requested_at,
           u.deactivated_at,
           EXISTS (
             SELECT 1 FROM user_roles ur
             WHERE ur.workspace_id = wm.workspace_id
               AND ur.user_id = u.user_id
               AND ur.role_code = 'admin'
           ) AS is_admin
         FROM users u
         JOIN workspace_memberships wm ON wm.user_id = u.user_id
         LEFT JOIN account_approvals aa
           ON aa.workspace_id = wm.workspace_id AND aa.user_id = u.user_id
         WHERE wm.workspace_id = $1
         ORDER BY u.created_at DESC`,
        [WORKSPACE_ID]
      );
      response.json({
        accounts: result.rows.map((row) => ({
          id: row.user_id,
          email: row.email,
          name: row.full_name,
          role: row.is_admin ? 'admin' : 'member',
          status: row.deactivated_at ? 'deactivated' : row.status_code,
          requestedAt: row.requested_at,
          deactivatedAt: row.deactivated_at,
          canDeletePermanently: row.deactivated_at
            ? Date.now() - new Date(row.deactivated_at).getTime() >= ACCOUNT_RETENTION_DAYS * 24 * 60 * 60 * 1000
            : false,
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  app.patch('/api/accounts/:userId/name', authenticate, requireApproved, async (request, response, next) => {
    const { userId } = request.params;
    const { name } = request.body || {};
    if (
      !UUID_PATTERN.test(userId) ||
      typeof name !== 'string' ||
      name.trim().length < 1 ||
      name.trim().length > 120
    ) {
      return sendError(response, 400, 'INVALID_INPUT', 'Provide a valid account ID and a name between 1 and 120 characters.');
    }
    if (userId !== request.user.user_id && request.user.role !== 'admin') {
      return sendError(response, 403, 'ADMIN_REQUIRED', 'Only administrators can change another account name.');
    }

    try {
      const result = await pool.query(
        `UPDATE users u
         SET full_name = $1
         FROM workspace_memberships wm
         WHERE u.user_id = $2
           AND wm.workspace_id = $3
           AND wm.user_id = u.user_id
         RETURNING u.user_id, u.full_name`,
        [name.trim(), userId, WORKSPACE_ID]
      );
      if (!result.rowCount) {
        return sendError(response, 404, 'ACCOUNT_NOT_FOUND', 'Account was not found.');
      }
      return response.json({
        account: { id: result.rows[0].user_id, name: result.rows[0].full_name },
      });
    } catch (error) {
      return next(error);
    }
  });

  app.post('/api/accounts/:userId/deactivate', authenticate, requireApproved, requireAdmin, async (request, response, next) => {
    const { userId } = request.params;
    if (!UUID_PATTERN.test(userId)) {
      return sendError(response, 400, 'INVALID_INPUT', 'Provide a valid account ID.');
    }
    if (userId === request.user.user_id) {
      return sendError(response, 400, 'SELF_DEACTIVATION', 'You cannot deactivate your own account.');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const target = await client.query(
        `SELECT u.user_id, u.email, u.deactivated_at,
           EXISTS (
             SELECT 1 FROM user_roles ur
             WHERE ur.workspace_id = wm.workspace_id
               AND ur.user_id = u.user_id
               AND ur.role_code = 'admin'
           ) AS is_admin
         FROM users u
         JOIN workspace_memberships wm ON wm.user_id = u.user_id
         WHERE wm.workspace_id = $1 AND u.user_id = $2
         FOR UPDATE OF u`,
        [WORKSPACE_ID, userId]
      );
      const account = target.rows[0];
      if (!account) {
        await client.query('ROLLBACK');
        return sendError(response, 404, 'ACCOUNT_NOT_FOUND', 'Account was not found.');
      }
      if (account.email.toLowerCase() === config.adminEmail) {
        await client.query('ROLLBACK');
        return sendError(response, 400, 'ENV_ADMIN_PROTECTED', 'The environment-configured administrator cannot be deactivated.');
      }
      if (account.is_admin) {
        const admins = await client.query(
          `SELECT count(*)::int AS count
           FROM users u
           JOIN workspace_memberships wm ON wm.user_id = u.user_id
           JOIN user_roles ur ON ur.workspace_id = wm.workspace_id AND ur.user_id = u.user_id
           WHERE wm.workspace_id = $1 AND ur.role_code = 'admin' AND u.deactivated_at IS NULL`,
          [WORKSPACE_ID]
        );
        if (admins.rows[0].count <= 1) {
          await client.query('ROLLBACK');
          return sendError(response, 409, 'LAST_ADMIN', 'The last active administrator cannot be deactivated.');
        }
      }

      const result = await client.query(
        `UPDATE users
         SET deactivated_at = COALESCE(deactivated_at, now()),
             deactivated_by_user_id = COALESCE(deactivated_by_user_id, $1)
         WHERE user_id = $2
         RETURNING deactivated_at`,
        [request.user.user_id, userId]
      );
      await client.query('COMMIT');
      return response.json({
        account: { id: userId, status: 'deactivated', deactivatedAt: result.rows[0].deactivated_at },
        retentionDays: ACCOUNT_RETENTION_DAYS,
      });
    } catch (error) {
      await client.query('ROLLBACK');
      return next(error);
    } finally {
      client.release();
    }
  });

  app.delete('/api/accounts/:userId', authenticate, requireApproved, requireAdmin, async (request, response, next) => {
    const { userId } = request.params;
    if (!UUID_PATTERN.test(userId)) {
      return sendError(response, 400, 'INVALID_INPUT', 'Provide a valid account ID.');
    }
    if (userId === request.user.user_id) {
      return sendError(response, 400, 'SELF_DELETION', 'You cannot delete your own account.');
    }

    try {
      const result = await pool.query(
        `DELETE FROM users u
         USING workspace_memberships wm
         WHERE wm.workspace_id = $1 AND wm.user_id = u.user_id
           AND u.user_id = $2
           AND lower(u.email) <> lower($3)
           AND u.deactivated_at <= now() - ($4 * interval '1 day')
         RETURNING u.user_id`,
        [WORKSPACE_ID, userId, config.adminEmail, ACCOUNT_RETENTION_DAYS]
      );
      if (!result.rowCount) {
        return sendError(response, 409, 'ACCOUNT_RETENTION', 'The account must be deactivated for 30 days before its profile can be permanently deleted.');
      }
      return response.status(204).end();
    } catch (error) {
      return next(error);
    }
  });

  app.get('/api/sync/conflicts', authenticate, requireApproved, requireAdmin, async (request, response, next) => {
    try {
      const result = await pool.query(
        `SELECT c.conflict_id, c.operation_id, c.entity_type, c.entity_id,
           c.proposed_value, c.server_value, c.base_version, c.server_version,
           c.requested_by_user_id, u.full_name AS requested_by_name,
           c.resolution, c.created_at, c.resolved_at
         FROM sync_conflicts c
         LEFT JOIN users u ON u.user_id = c.requested_by_user_id
         WHERE c.workspace_id = $1
         ORDER BY c.created_at DESC
         LIMIT 500`,
        [WORKSPACE_ID]
      );
      response.json({
        conflicts: result.rows.map((row) => ({
          id: row.conflict_id,
          operationId: row.operation_id,
          entityType: row.entity_type,
          entityId: row.entity_id,
          proposedValue: row.proposed_value,
          serverValue: row.server_value,
          baseVersion: row.base_version,
          serverVersion: row.server_version,
          requestedByUserId: row.requested_by_user_id,
          requestedByName: row.requested_by_name,
          resolution: row.resolution,
          createdAt: row.created_at,
          resolvedAt: row.resolved_at,
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/sync/conflicts/:conflictId/resolve', authenticate, requireApproved, requireAdmin, async (request, response, next) => {
    const { conflictId } = request.params;
    const { resolution } = request.body || {};
    if (!UUID_PATTERN.test(conflictId) || !['keep_server', 'apply_proposed'].includes(resolution)) {
      return sendError(response, 400, 'INVALID_INPUT', 'Choose whether to keep the server value or apply the proposed value.');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `SELECT conflict_id, entity_type, entity_id, proposed_value, resolution
         FROM sync_conflicts
         WHERE workspace_id = $1 AND conflict_id = $2
         FOR UPDATE`,
        [WORKSPACE_ID, conflictId]
      );
      const conflict = result.rows[0];
      if (!conflict) {
        await client.query('ROLLBACK');
        return sendError(response, 404, 'CONFLICT_NOT_FOUND', 'Sync conflict was not found.');
      }
      if (conflict.resolution !== 'pending') {
        await client.query('COMMIT');
        return response.json({ conflict: { id: conflictId, resolution: conflict.resolution } });
      }

      if (resolution === 'apply_proposed') {
        if (conflict.entity_type === 'settings') {
          const proposed = conflict.proposed_value;
          if (
            typeof proposed.shopName !== 'string' ||
            !['GHS', 'USD'].includes(proposed.currencyCode) ||
            !['lbs', 'g'].includes(proposed.defaultWeightUnit) ||
            !validateAmount(proposed.defaultPricePerPound) ||
            !validateAmount(proposed.capital ?? 0)
          ) {
            await client.query('ROLLBACK');
            return sendError(response, 500, 'INVALID_CONFLICT_DATA', 'The proposed settings cannot be applied.');
          }
          await client.query(
            'UPDATE workspaces SET name = $1 WHERE workspace_id = $2',
            [proposed.shopName, WORKSPACE_ID]
          );
          await client.query(
            `UPDATE workspace_settings
             SET currency_code = $1, default_weight_unit = $2,
                 default_price_per_pound = $3, capital = $4, updated_at = now()
             WHERE workspace_id = $5`,
            [
              proposed.currencyCode,
              proposed.defaultWeightUnit,
              proposed.defaultPricePerPound,
              proposed.capital ?? 0,
              WORKSPACE_ID,
            ]
          );
        } else if (conflict.entity_type === 'worker_status') {
          const { status } = conflict.proposed_value;
          if (!WORKER_STATUSES.has(status)) {
            await client.query('ROLLBACK');
            return sendError(response, 500, 'INVALID_CONFLICT_DATA', 'The proposed worker status cannot be applied.');
          }
          const updated = await client.query(
            `INSERT INTO worker_status_overrides (worker_id, status_code, updated_by_user_id)
             SELECT worker_id, $1, $2 FROM workers
             WHERE worker_id = $3 AND workspace_id = $4
             ON CONFLICT (worker_id) DO UPDATE
               SET status_code = EXCLUDED.status_code,
                   updated_by_user_id = EXCLUDED.updated_by_user_id,
                   updated_at = now()
             RETURNING worker_id`,
            [status, request.user.user_id, conflict.entity_id, WORKSPACE_ID]
          );
          if (!updated.rowCount) {
            await client.query('ROLLBACK');
            return sendError(response, 404, 'WORKER_NOT_FOUND', 'The worker for this conflict no longer exists.');
          }
        }
      }

      const finalResolution = resolution === 'apply_proposed' ? 'applied_proposed' : 'kept_server';
      await client.query(
        `UPDATE sync_conflicts
         SET resolution = $1, resolved_at = now(), resolved_by_user_id = $2
         WHERE conflict_id = $3`,
        [finalResolution, request.user.user_id, conflictId]
      );
      await client.query('COMMIT');
      return response.json({ conflict: { id: conflictId, resolution: finalResolution } });
    } catch (error) {
      await client.query('ROLLBACK');
      return next(error);
    } finally {
      client.release();
    }
  });

  app.get('/api/settings', authenticate, requireApproved, async (request, response, next) => {
    try {
      const result = await pool.query(
        `SELECT w.name AS shop_name, s.currency_code, s.default_weight_unit,
          s.default_price_per_pound, s.capital, s.updated_at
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

  app.put('/api/settings', authenticate, requireApproved, requireAdmin, async (request, response, next) => {
    const {
      shopName,
      currencyCode,
      defaultWeightUnit,
      defaultPricePerPound,
      capital,
      baseVersion,
      operationId,
    } = request.body || {};
    const parsedBaseVersion = baseVersion === undefined ? null : parseTimestamp(baseVersion);
    if (
      typeof shopName !== 'string' ||
      shopName.trim().length < 1 ||
      shopName.trim().length > 120 ||
      !['GHS', 'USD'].includes(currencyCode) ||
      !['lbs', 'g'].includes(defaultWeightUnit) ||
      !validateAmount(defaultPricePerPound) ||
      !validateAmount(capital) ||
      (baseVersion !== undefined && (!parsedBaseVersion || !UUID_PATTERN.test(operationId || '')))
    ) {
      return sendError(response, 400, 'INVALID_INPUT', 'One or more settings values are invalid.');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query(
        `SELECT w.name AS shop_name, s.currency_code, s.default_weight_unit,
           s.default_price_per_pound, s.capital, s.updated_at
         FROM workspaces w
         JOIN workspace_settings s ON s.workspace_id = w.workspace_id
         WHERE w.workspace_id = $1
         FOR UPDATE OF w, s`,
        [WORKSPACE_ID]
      );
      const currentSettings = current.rows[0];
      if (!currentSettings) {
        await client.query('ROLLBACK');
        return sendError(response, 404, 'SETTINGS_NOT_FOUND', 'Workspace settings were not found.');
      }

      const sameSettings =
        currentSettings.shop_name === shopName.trim() &&
        currentSettings.currency_code.trim() === currencyCode &&
        currentSettings.default_weight_unit === defaultWeightUnit &&
        Number(currentSettings.default_price_per_pound) === defaultPricePerPound &&
        Number(currentSettings.capital) === capital;
      if (
        parsedBaseVersion &&
        currentSettings.updated_at.getTime() !== parsedBaseVersion.getTime() &&
        !sameSettings
      ) {
        const conflict = await saveSyncConflict(client, {
          operationId,
          entityType: 'settings',
          entityId: WORKSPACE_ID,
          proposedValue: {
            shopName: shopName.trim(),
            currencyCode,
            defaultWeightUnit,
            defaultPricePerPound,
            capital,
          },
          serverValue: {
            shopName: currentSettings.shop_name,
            currencyCode: currentSettings.currency_code.trim(),
            defaultWeightUnit: currentSettings.default_weight_unit,
            defaultPricePerPound: Number(currentSettings.default_price_per_pound),
            capital: Number(currentSettings.capital),
          },
          baseVersion: parsedBaseVersion,
          serverVersion: currentSettings.updated_at,
          userId: request.user.user_id,
        });
        await client.query('COMMIT');
        return response.status(409).json({
          error: {
            code: 'SYNC_CONFLICT',
            message: 'Settings changed on another device. An administrator must resolve the conflict.',
          },
          conflict,
        });
      }

      await client.query(
        'UPDATE workspaces SET name = $1 WHERE workspace_id = $2',
        [shopName.trim(), WORKSPACE_ID]
      );
      const result = await client.query(
        `UPDATE workspace_settings
         SET currency_code = $1, default_weight_unit = $2,
             default_price_per_pound = $3, capital = $4, updated_at = now()
         WHERE workspace_id = $5
         RETURNING currency_code, default_weight_unit, default_price_per_pound, capital, updated_at`,
        [currencyCode, defaultWeightUnit, defaultPricePerPound, capital, WORKSPACE_ID]
      );
      await client.query('COMMIT');
      response.json({
        settings: {
          shop_name: shopName.trim(),
          ...result.rows[0],
          updated_at: result.rows[0].updated_at,
        },
      });
    } catch (error) {
      await client.query('ROLLBACK');
      next(error);
    } finally {
      client.release();
    }
  });

  app.get('/api/workers', authenticate, requireApproved, async (request, response, next) => {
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
            -
            COALESCE(
              (SELECT sum(ra.amount)
               FROM records r2
               JOIN record_amounts ra ON ra.record_id = r2.record_id
               WHERE r2.worker_id = w.worker_id
                 AND ra.amount_type_code = 'chop_paid_back'),
              0
            )
          )::numeric(14, 2) AS chop_balance,
          COALESCE(
            (SELECT wobal.weight_lbs FROM worker_opening_balances wobal
             WHERE wobal.worker_id = w.worker_id),
            0
          ) AS opening_weight_lbs,
          COALESCE(
            (SELECT wobal.chop_balance FROM worker_opening_balances wobal
             WHERE wobal.worker_id = w.worker_id),
            0
          ) AS opening_chop_balance,
          COALESCE(
            (SELECT wso.status_code
             FROM worker_status_overrides wso
             WHERE wso.worker_id = w.worker_id),
            CASE
               WHEN COALESCE(max(r.happened_at), w.created_at) < now() - interval '7 days'
                 THEN 'not_active'
              ELSE 'active'
            END
          ) AS status,
          COALESCE(
            (SELECT wso.updated_at
             FROM worker_status_overrides wso
             WHERE wso.worker_id = w.worker_id),
            max(r.happened_at),
            w.created_at
          ) AS status_version,
          EXISTS (
            SELECT 1 FROM worker_status_overrides wso
            WHERE wso.worker_id = w.worker_id
          ) AS status_overridden
         FROM workers w
         LEFT JOIN records r ON r.worker_id = w.worker_id
         LEFT JOIN record_weights rw ON rw.record_id = r.record_id
         WHERE w.workspace_id = $1 AND w.deleted_at IS NULL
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
          weightLbs: Number(row.weight_lbs) + Number(row.opening_weight_lbs),
          chopBalance: Number(row.chop_balance) + Number(row.opening_chop_balance),
          status: row.status,
          statusVersion: row.status_version,
          statusOverridden: row.status_overridden,
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/workers', authenticate, requireApproved, async (request, response, next) => {
    const {
      id,
      name,
      initialWeightLbs = 0,
      initialChopBalance = 0,
    } = request.body || {};
    if (
      (id !== undefined && !UUID_PATTERN.test(id)) ||
      typeof name !== 'string' ||
      name.trim().length < 1 ||
      name.trim().length > 120 ||
      !validateAmount(initialWeightLbs) ||
      !validateAmount(initialChopBalance)
    ) {
      return sendError(response, 400, 'INVALID_INPUT', 'Worker name must be between 1 and 120 characters.');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      let worker;
      let created = true;
      if (id) {
        const inserted = await client.query(
          `INSERT INTO workers (worker_id, workspace_id, name, created_by_user_id)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (worker_id) DO NOTHING
           RETURNING worker_id, name, created_at`,
          [id, WORKSPACE_ID, name.trim(), request.user.user_id]
        );
        worker = inserted.rows[0];
        if (!worker) {
          created = false;
          const existing = await client.query(
            `SELECT worker_id, name, created_at
             FROM workers WHERE workspace_id = $1 AND worker_id = $2`,
            [WORKSPACE_ID, id]
          );
          worker = existing.rows[0];
          if (!worker || worker.name !== name.trim()) {
            await client.query('ROLLBACK');
            return sendError(response, 409, 'WORKER_ID_CONFLICT', 'Worker ID is already in use.');
          }
        }
      } else {
        const inserted = await client.query(
          `INSERT INTO workers (workspace_id, name, created_by_user_id)
           VALUES ($1, $2, $3)
           RETURNING worker_id, name, created_at`,
          [WORKSPACE_ID, name.trim(), request.user.user_id]
        );
        worker = inserted.rows[0];
      }

      if (created && (initialWeightLbs > 0 || initialChopBalance > 0)) {
        await client.query(
          `INSERT INTO worker_opening_balances (worker_id, weight_lbs, chop_balance)
           VALUES ($1, $2, $3)`,
          [worker.worker_id, initialWeightLbs, initialChopBalance]
        );
      }
      await client.query('COMMIT');
      return response.status(created ? 201 : 200).json({
        worker: {
          id: worker.worker_id,
          name: worker.name,
          createdAt: worker.created_at,
          recordsCount: 0,
          weightLbs: Number(initialWeightLbs),
          chopBalance: Number(initialChopBalance),
          status: 'active',
          statusVersion: worker.created_at,
        },
      });
    } catch (error) {
      await client.query('ROLLBACK');
      next(error);
    } finally {
      client.release();
    }
  });

  app.patch('/api/workers/:workerId/name', authenticate, requireApproved, async (request, response, next) => {
    const { workerId } = request.params;
    const { name } = request.body || {};
    if (
      !UUID_PATTERN.test(workerId) ||
      typeof name !== 'string' ||
      name.trim().length < 1 ||
      name.trim().length > 120
    ) {
      return sendError(response, 400, 'INVALID_INPUT', 'Provide a valid worker ID and a name between 1 and 120 characters.');
    }

    try {
      const result = await pool.query(
        `UPDATE workers
         SET name = $1
         WHERE worker_id = $2 AND workspace_id = $3 AND deleted_at IS NULL
         RETURNING worker_id, name`,
        [name.trim(), workerId, WORKSPACE_ID]
      );
      if (!result.rowCount) {
        return sendError(response, 404, 'WORKER_NOT_FOUND', 'Worker was not found.');
      }
      return response.json({
        worker: { id: result.rows[0].worker_id, name: result.rows[0].name },
      });
    } catch (error) {
      return next(error);
    }
  });

  app.delete('/api/workers/:workerId', authenticate, requireApproved, requireAdmin, async (request, response, next) => {
    const { workerId } = request.params;
    if (!UUID_PATTERN.test(workerId)) {
      return sendError(response, 400, 'INVALID_INPUT', 'Provide a valid worker ID.');
    }

    try {
      const result = await pool.query(
        `UPDATE workers
         SET deleted_at = now(), deleted_by_user_id = $1
         WHERE worker_id = $2 AND workspace_id = $3 AND deleted_at IS NULL
         RETURNING worker_id`,
        [request.user.user_id, workerId, WORKSPACE_ID]
      );
      if (!result.rowCount) {
        return sendError(response, 404, 'WORKER_NOT_FOUND', 'Worker was not found.');
      }
      return response.status(204).end();
    } catch (error) {
      return next(error);
    }
  });

  app.patch('/api/workers/:workerId/status', authenticate, requireApproved, async (request, response, next) => {
    const { workerId } = request.params;
    const { status, baseVersion, operationId } = request.body || {};
    const parsedBaseVersion = baseVersion === undefined ? null : parseTimestamp(baseVersion);
    if (
      !UUID_PATTERN.test(workerId) ||
      !WORKER_STATUSES.has(status) ||
      (baseVersion !== undefined && (!parsedBaseVersion || !UUID_PATTERN.test(operationId || '')))
    ) {
      return sendError(response, 400, 'INVALID_INPUT', 'Provide a valid worker ID and status.');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query(
        `SELECT COALESCE(
           wso.status_code,
           CASE
             WHEN COALESCE(
               (SELECT max(r.happened_at) FROM records r WHERE r.worker_id = w.worker_id),
               w.created_at
             ) < now() - interval '7 days' THEN 'not_active'
             ELSE 'active'
           END
         ) AS status,
         COALESCE(
           wso.updated_at,
           (SELECT max(r.happened_at) FROM records r WHERE r.worker_id = w.worker_id),
           w.created_at
         ) AS status_version
         FROM workers w
         LEFT JOIN worker_status_overrides wso ON wso.worker_id = w.worker_id
         WHERE w.worker_id = $1 AND w.workspace_id = $2 AND w.deleted_at IS NULL
         FOR UPDATE OF w`,
        [workerId, WORKSPACE_ID]
      );
      if (!current.rows[0]) {
        await client.query('ROLLBACK');
        return sendError(response, 404, 'WORKER_NOT_FOUND', 'Worker was not found.');
      }

      const serverStatus = current.rows[0].status;
      const serverVersion = current.rows[0].status_version;
      if (
        parsedBaseVersion &&
        serverVersion.getTime() !== parsedBaseVersion.getTime() &&
        status !== serverStatus
      ) {
        const conflict = await saveSyncConflict(client, {
          operationId,
          entityType: 'worker_status',
          entityId: workerId,
          proposedValue: { status },
          serverValue: { status: serverStatus },
          baseVersion: parsedBaseVersion,
          serverVersion,
          userId: request.user.user_id,
        });
        await client.query('COMMIT');
        return response.status(409).json({
          error: {
            code: 'SYNC_CONFLICT',
            message: 'Worker status changed on another device. An administrator must resolve the conflict.',
          },
          conflict,
        });
      }

      if (status === serverStatus) {
        await client.query('COMMIT');
        return response.json({
          worker: { id: workerId, status: serverStatus, statusVersion: serverVersion },
        });
      }

      const result = await client.query(
        `INSERT INTO worker_status_overrides (worker_id, status_code, updated_by_user_id)
         SELECT worker_id, $1, $2 FROM workers
         WHERE worker_id = $3 AND workspace_id = $4
         ON CONFLICT (worker_id) DO UPDATE
           SET status_code = EXCLUDED.status_code,
               updated_by_user_id = EXCLUDED.updated_by_user_id,
               updated_at = now()
         RETURNING worker_id, status_code, updated_at`,
        [status, request.user.user_id, workerId, WORKSPACE_ID]
      );
      if (!result.rowCount) {
        await client.query('ROLLBACK');
        return sendError(response, 404, 'WORKER_NOT_FOUND', 'Worker was not found.');
      }
      await client.query('COMMIT');
      return response.json({
        worker: {
          id: workerId,
          status: result.rows[0].status_code,
          statusVersion: result.rows[0].updated_at,
        },
      });
    } catch (error) {
      await client.query('ROLLBACK');
      next(error);
    } finally {
      client.release();
    }
  });

  app.get('/api/records', authenticate, requireApproved, async (request, response, next) => {
    try {
      const result = await pool.query(
        `SELECT r.record_id, r.category_code, r.happened_at, r.purpose,
          w.worker_id, w.name AS worker_name, rw.weight_lbs, rp.price_per_pound,
          COALESCE(
            (SELECT jsonb_object_agg(ra.amount_type_code, ra.amount)
             FROM record_amounts ra WHERE ra.record_id = r.record_id),
            '{}'::jsonb
          ) AS amounts
         FROM records r
         LEFT JOIN workers w ON w.worker_id = r.worker_id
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
          worker: row.worker_id
            ? { id: row.worker_id, name: row.worker_name }
            : null,
          weightLbs: row.weight_lbs === null ? null : Number(row.weight_lbs),
          pricePerPound: row.price_per_pound === null ? null : Number(row.price_per_pound),
          amounts: row.amounts,
          purpose: row.purpose,
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/records', authenticate, requireApproved, async (request, response, next) => {
    const {
      id,
      workerId,
      category,
      happenedAt,
      weightLbs,
      pricePerPound,
      amounts = {},
      purpose,
    } = request.body || {};
    const normalizedPurpose = typeof purpose === 'string' ? purpose.trim() : '';
    const normalizedWorkerId = category === 'other' ? null : workerId;
    if (
      (id !== undefined && !UUID_PATTERN.test(id)) ||
      (category !== 'other' && !UUID_PATTERN.test(workerId || '')) ||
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
    if (category === 'other' && !normalizedPurpose) {
      return sendError(response, 400, 'INVALID_INPUT', 'Other records need a purpose.');
    }
    if (normalizedPurpose.length > 200) {
      return sendError(response, 400, 'INVALID_INPUT', 'Purpose is too long.');
    }

    const occurredAt = happenedAt === undefined ? new Date() : new Date(happenedAt);
    if (Number.isNaN(occurredAt.getTime())) {
      return sendError(response, 400, 'INVALID_INPUT', 'Record date is invalid.');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      let record;
      let created = true;
      const recordPurpose = category === 'other' ? normalizedPurpose : null;
      if (id) {
        const inserted = await client.query(
          `INSERT INTO records (
             record_id, workspace_id, worker_id, category_code, happened_at, created_by_user_id, purpose
           ) VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (record_id) DO NOTHING
           RETURNING record_id, happened_at`,
          [id, WORKSPACE_ID, normalizedWorkerId, category, occurredAt, request.user.user_id, recordPurpose]
        );
        record = inserted.rows[0];
        if (!record) {
          created = false;
          const existing = await client.query(
            'SELECT record_id, happened_at FROM records WHERE record_id = $1 AND workspace_id = $2',
            [id, WORKSPACE_ID]
          );
          record = existing.rows[0];
          if (!record) {
            await client.query('ROLLBACK');
            return sendError(response, 409, 'RECORD_ID_CONFLICT', 'Record ID is already in use.');
          }
        }
      } else {
        const inserted = await client.query(
          `INSERT INTO records (workspace_id, worker_id, category_code, happened_at, created_by_user_id, purpose)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING record_id, happened_at`,
          [WORKSPACE_ID, normalizedWorkerId, category, occurredAt, request.user.user_id, recordPurpose]
        );
        record = inserted.rows[0];
      }

      if (created && category === 'payout') {
        await client.query(
          'INSERT INTO record_weights (record_id, weight_lbs) VALUES ($1, $2)',
          [record.record_id, weightLbs]
        );
        await client.query(
          "INSERT INTO record_prices (record_id, currency_code, price_per_pound) VALUES ($1, 'GHS', $2)",
          [record.record_id, pricePerPound]
        );
      }
      for (const [amountType, amount] of Object.entries(created ? amounts : {})) {
        await client.query(
          `INSERT INTO record_amounts (record_id, amount_type_code, currency_code, amount)
           VALUES ($1, $2, 'GHS', $3)`,
          [record.record_id, amountType, amount]
        );
      }
      await client.query('COMMIT');
      response.status(created ? 201 : 200).json({
        record: {
          id: record.record_id,
          workerId: normalizedWorkerId,
          category,
          happenedAt: record.happened_at,
          weightLbs: category === 'payout' ? weightLbs : null,
          pricePerPound: category === 'payout' ? pricePerPound : null,
          amounts,
          purpose: recordPurpose,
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

  app.delete('/api/records/:recordId', authenticate, requireApproved, requireAdmin, async (request, response, next) => {
    const { recordId } = request.params;
    if (!UUID_PATTERN.test(recordId)) {
      return sendError(response, 400, 'INVALID_INPUT', 'Provide a valid record ID.');
    }

    try {
      await pool.query(
        'DELETE FROM records WHERE record_id = $1 AND workspace_id = $2',
        [recordId, WORKSPACE_ID]
      );
      return response.status(204).end();
    } catch (error) {
      return next(error);
    }
  });

  app.get('/api/exports/workers.csv', authenticate, requireApproved, requireAdmin, async (request, response, next) => {
    try {
      const settings = await pool.query(
        'SELECT default_weight_unit FROM workspace_settings WHERE workspace_id = $1',
        [WORKSPACE_ID]
      );
      const weightUnit = settings.rows[0]?.default_weight_unit || 'g';
      const toExportWeight = (weightLbs) => {
        if (weightUnit !== 'g') return weightLbs;
        return Math.round(Number(weightLbs) * GRAMS_PER_POUND * 100) / 100;
      };
      const result = await pool.query(
        `SELECT w.name,
          COALESCE(sum(rw.weight_lbs), 0)::numeric(14, 4) AS weight_lbs
         FROM workers w
         LEFT JOIN records r ON r.worker_id = w.worker_id
         LEFT JOIN record_weights rw ON rw.record_id = r.record_id
         WHERE w.workspace_id = $1 AND w.deleted_at IS NULL
         GROUP BY w.worker_id
         ORDER BY w.name`,
        [WORKSPACE_ID]
      );
      sendCsv(
        response,
        'goldledger-workers.csv',
        ['Name', `Total Weight (${weightUnit})`],
        result.rows.map((row) => [row.name, toExportWeight(row.weight_lbs)])
      );
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/exports/records.csv', authenticate, requireApproved, requireAdmin, async (request, response, next) => {
    try {
      const settings = await pool.query(
        'SELECT default_weight_unit FROM workspace_settings WHERE workspace_id = $1',
        [WORKSPACE_ID]
      );
      const weightUnit = settings.rows[0]?.default_weight_unit || 'g';
      const toExportWeight = (weightLbs) => {
        if (weightLbs === null || weightLbs === undefined) return '';
        if (weightUnit !== 'g') return weightLbs;
        return Math.round(Number(weightLbs) * GRAMS_PER_POUND * 100) / 100;
      };
      const result = await pool.query(
        `SELECT r.record_id, w.name AS worker_name, r.category_code, r.happened_at,
          rw.weight_lbs, rp.price_per_pound,
          COALESCE(
            (SELECT jsonb_object_agg(ra.amount_type_code, ra.amount)
             FROM record_amounts ra WHERE ra.record_id = r.record_id),
            '{}'::jsonb
          ) AS amounts
         FROM records r
         LEFT JOIN workers w ON w.worker_id = r.worker_id
         LEFT JOIN record_weights rw ON rw.record_id = r.record_id
         LEFT JOIN record_prices rp ON rp.record_id = r.record_id
         WHERE r.workspace_id = $1
         ORDER BY r.happened_at DESC`,
        [WORKSPACE_ID]
      );
      sendCsv(
        response,
        'goldledger-records.csv',
        ['Record ID', 'Worker', 'Category', `Weight (${weightUnit})`, 'Price per pound (GHS)', 'Amounts (GHS)', 'Date & Time'],
        result.rows.map((row) => [
          row.record_id,
          row.worker_name ?? '',
          row.category_code,
          toExportWeight(row.weight_lbs),
          row.price_per_pound ?? '',
          JSON.stringify(row.amounts),
          row.happened_at.toISOString(),
        ])
      );
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/weekly-expenses/refinery-weight', authenticate, requireApproved, async (request, response, next) => {
    const { after, through } = request.query;
    if (
      !isValidDateOnly(through) ||
      (after !== undefined && after !== '' && !isValidDateOnly(after))
    ) {
      return sendError(
        response,
        400,
        'INVALID_INPUT',
        'Provide a valid through date and an optional after date.'
      );
    }

    try {
      const throughEnd = formatDateOnlyUtc(addUtcDays(parseDateOnlyUtc(through), 1));
      const values = [WORKSPACE_ID, throughEnd];
      let lowerBoundSql = '';
      if (after !== undefined && after !== '') {
        values.push(formatDateOnlyUtc(addUtcDays(parseDateOnlyUtc(after), 1)));
        lowerBoundSql = 'AND r.happened_at >= ($3::date::timestamp AT TIME ZONE \'UTC\')';
      }
      const result = await pool.query(
        `SELECT COALESCE(SUM(rw.weight_lbs * 453.592), 0) AS weight_g,
                COUNT(*)::int AS record_count
         FROM records r
         JOIN record_weights rw ON rw.record_id = r.record_id
         WHERE r.workspace_id = $1
           AND r.category_code = 'payout'
           AND r.happened_at < ($2::date::timestamp AT TIME ZONE 'UTC')
           ${lowerBoundSql}`,
        values
      );
      const roundWeight = (value) => Math.round(Number(value) * 10000) / 10000;
      response.json({
        weightGrams: roundWeight(result.rows[0]?.weight_g ?? 0),
        recordCount: Number(result.rows[0]?.record_count ?? 0),
      });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/weekly-expenses/:weekStart', authenticate, requireApproved, async (request, response, next) => {
    const { weekStart } = request.params;
    if (!isValidDateOnly(weekStart)) {
      return sendError(response, 400, 'INVALID_INPUT', 'Provide a valid start date.');
    }
    const rawThroughDay = request.query.throughDay;
    const parsedThroughDay = rawThroughDay === undefined ? null : Number(rawThroughDay);
    if (
      parsedThroughDay !== null &&
      (!Number.isInteger(parsedThroughDay) || parsedThroughDay < 0 || parsedThroughDay > 6)
    ) {
      return sendError(response, 400, 'INVALID_INPUT', 'throughDay must be an integer from 0 to 6.');
    }
    const rawDays = request.query.days;
    const parsedDays = rawDays === undefined ? null : Number(rawDays);
    if (
      parsedDays !== null &&
      (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 366)
    ) {
      return sendError(response, 400, 'INVALID_INPUT', 'days must be an integer from 1 to 366.');
    }
    const startDate = parseDateOnlyUtc(weekStart);
    const todayStartDate = new Date();
    const todayStartUtc = Date.UTC(
      todayStartDate.getUTCFullYear(),
      todayStartDate.getUTCMonth(),
      todayStartDate.getUTCDate()
    );
    const currentDayIndex = Math.floor(
      (todayStartUtc - startDate.getTime()) / (24 * 60 * 60 * 1000)
    );
    let dayCount;
    if (parsedDays !== null) {
      dayCount = parsedDays;
    } else {
      const throughDay = parsedThroughDay ?? Math.min(6, Math.max(0, currentDayIndex));
      dayCount = throughDay + 1;
    }
    const throughDay = dayCount - 1;
    const endDate = addUtcDays(startDate, dayCount - 1);
    const endDateKey = formatDateOnlyUtc(endDate);
    const weekStarts = [];
    for (
      let cursor = getUtcWeekStart(startDate);
      cursor.getTime() <= endDate.getTime();
      cursor = addUtcDays(cursor, 7)
    ) {
      weekStarts.push(formatDateOnlyUtc(cursor));
    }

    try {
      const [settingsResult, openingChopResult, ...dailyResults] = await Promise.all([
        pool.query(
          `SELECT s.capital, s.default_price_per_pound
           FROM workspace_settings s
           WHERE s.workspace_id = $1`,
          [WORKSPACE_ID]
        ),
        pool.query(
          `SELECT COALESCE(SUM(ra.amount) FILTER (WHERE ra.amount_type_code = 'chops_given'), 0)
                  - COALESCE(SUM(ra.amount) FILTER (WHERE ra.amount_type_code IN ('chops_repaid', 'chop_paid_back')), 0)
                    AS opening_chop_owed
           FROM records r
           LEFT JOIN record_amounts ra ON ra.record_id = r.record_id
           WHERE r.workspace_id = $1
             AND r.happened_at < ($2::date::timestamp AT TIME ZONE 'UTC')`,
          [WORKSPACE_ID, weekStart]
        ),
        ...weekStarts.map((weekStartKey) =>
          pool.query(
            `SELECT day_index, weight_g, amount_paid, chop_owed, tips, others
             FROM weekly_expense_daily_totals($1, $2)`,
            [WORKSPACE_ID, weekStartKey]
          )
        ),
      ]);

      const capital = Number(settingsResult.rows[0]?.capital ?? 0);
      const pricePerGram = Number(settingsResult.rows[0]?.default_price_per_pound ?? 0);
      const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
      const roundWeight = (value) => Math.round(Number(value) * 10000) / 10000;
      const openingChopOwed = Math.max(
        0,
        roundMoney(openingChopResult.rows[0]?.opening_chop_owed ?? 0)
      );
      const dailyByDate = new Map();
      weekStarts.forEach((weekStartKey, index) => {
        const weekStartDate = parseDateOnlyUtc(weekStartKey);
        for (const row of dailyResults[index]?.rows ?? []) {
          const dateKey = formatDateOnlyUtc(addUtcDays(weekStartDate, Number(row.day_index)));
          if (dateKey < weekStart || dateKey > endDateKey) continue;
          dailyByDate.set(dateKey, row);
        }
      });
      const entries = [];

      for (let dayIndex = 0; dayIndex < dayCount; dayIndex += 1) {
        const dateKey = formatDateOnlyUtc(addUtcDays(startDate, dayIndex));
        const row = dailyByDate.get(dateKey);

        // Days without records stay empty (null) so the ledger can distinguish
        // an untouched day from a day whose totals genuinely equal zero.
        if (!row) {
          entries.push({
            dayIndex,
            weight: null,
            pricePerGram,
            amountPaid: null,
            chopOwed: null,
            tips: null,
            others: null,
            overallTotal: null,
          });
          continue;
        }

        const weight = roundWeight(row.weight_g ?? 0);
        // Raw daily chop change; the client maintains the running balance.
        const chopOwed = roundMoney(row.chop_owed ?? 0);
        const tips = roundMoney(row.tips ?? 0);
        const others = roundMoney(row.others ?? 0);
        const amountPaid = Math.floor((weight / 8) * pricePerGram);
        const overallTotal = roundMoney(amountPaid + others);

        entries.push({
          dayIndex,
          weight,
          pricePerGram,
          amountPaid,
          chopOwed,
          tips,
          others,
          overallTotal,
        });
      }

      response.json({
        weekStart,
        capital,
        pricePerGram,
        throughDay,
        openingChopOwed,
        entries,
      });
    } catch (error) {
      next(error);
    }
  });

  app.put('/api/weekly-expenses/:weekStart/capital', authenticate, requireApproved, async (request, response, next) => {
    const { weekStart } = request.params;
    const { capital } = request.body || {};
    if (!isValidDateOnly(weekStart) || !validateAmount(capital)) {
      return sendError(response, 400, 'INVALID_INPUT', 'Provide a valid week start date and capital.');
    }
    try {
      const result = await pool.query(
        `INSERT INTO weekly_expense_weeks (
           workspace_id, week_start, capital, updated_by_user_id
         ) VALUES ($1, $2, $3, $4)
         ON CONFLICT (workspace_id, week_start) DO UPDATE
           SET capital = EXCLUDED.capital,
               updated_by_user_id = EXCLUDED.updated_by_user_id,
               updated_at = now()
         RETURNING capital`,
        [WORKSPACE_ID, weekStart, capital, request.user.user_id]
      );
      response.json({ capital: Number(result.rows[0].capital) });
    } catch (error) {
      next(error);
    }
  });

  app.put('/api/weekly-expenses/:weekStart/:dayIndex', authenticate, requireApproved, async (request, response, next) => {
    const { weekStart, dayIndex } = request.params;
    const { weight, chopOwed, tips, others } = request.body || {};
    const parsedDayIndex = Number(dayIndex);
    if (
      !isValidDateOnly(weekStart) ||
      !Number.isInteger(parsedDayIndex) ||
      parsedDayIndex < 0 ||
      parsedDayIndex > 6 ||
      !validateAmount(weight) ||
      !validateAmount(chopOwed) ||
      !validateAmount(tips) ||
      !validateAmount(others)
    ) {
      return sendError(response, 400, 'INVALID_INPUT', 'Provide valid entry details.');
    }
    try {
      const result = await pool.query(
        `INSERT INTO weekly_expense_entries (
           workspace_id, week_start, day_index, weight_g, chop_owed, tips, others,
           updated_by_user_id
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (workspace_id, week_start, day_index) DO UPDATE
           SET weight_g = EXCLUDED.weight_g,
               chop_owed = EXCLUDED.chop_owed,
               tips = EXCLUDED.tips,
               others = EXCLUDED.others,
               updated_by_user_id = EXCLUDED.updated_by_user_id,
               updated_at = now()
         RETURNING day_index, weight_g, chop_owed, tips, others`,
        [
          WORKSPACE_ID,
          weekStart,
          parsedDayIndex,
          weight,
          chopOwed,
          tips,
          others,
          request.user.user_id,
        ]
      );
      const row = result.rows[0];
      response.json({
        entry: {
          dayIndex: row.day_index,
          weight: Number(row.weight_g),
          chopOwed: Number(row.chop_owed),
          tips: Number(row.tips),
          others: Number(row.others),
        },
      });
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
