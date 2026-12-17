# GoldLedger API

Express API backed by Neon PostgreSQL. The initial data model separates independent
facts into lookup and relationship tables (roles, membership, approvals, worker
status overrides, record weights, prices, and amounts) to avoid storing
independent multi-valued attributes together.

## Local setup

1. Create a Neon project and copy its pooled or direct PostgreSQL connection string.
2. Copy `.env.example` to `.env` and set `DATABASE_URL`, a random `JWT_SECRET`
   of at least 32 characters, and `ADMIN_PASSWORD`. Keep `.env` private.
3. Install and initialize the API:

   ```powershell
   cd backend
   npm install
   npm run db:migrate
   npm run dev
   ```

The configured `ADMIN_EMAIL` (defaults in `.env.example` to `admin@gmail.com`)
is provisioned as the administrator on server startup. `ADMIN_PASSWORD` sets
the admin password at startup; it is never hard-coded or accepted from public
sign-up. New sign-ups receive the member role and remain pending until approved.

Set `FRONTEND_ORIGIN` to the exact Vite origin. The API defaults to port `3000`.
The browser auth token is held in an HttpOnly cookie; requests from the frontend
must use `credentials: 'include'`.

## Initial endpoints

- `GET /api/health`
- `POST /api/auth/signup`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/accounts/pending` (admin)
- `PATCH /api/accounts/:userId/approval` (admin; `approved` or `rejected`)
- `GET /api/settings`; `PUT /api/settings` (admin)
- `GET /api/workers`; `POST /api/workers`; `PATCH /api/workers/:workerId/status`
- `GET /api/records`; `POST /api/records`
- `GET /api/exports/records.csv`; `GET /api/exports/workers.csv` (admin)

The frontend is not yet wired to these endpoints; its current local demo storage
continues to operate until a separate API integration change.
