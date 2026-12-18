# GoldLedger API

Express API backed by Neon PostgreSQL. The initial data model separates independent
facts into lookup and relationship tables (roles, membership, approvals, worker
status overrides, record weights, prices, and amounts) to avoid storing
independent multi-valued attributes together. Neon Managed Auth handles sign-up,
email verification, and sessions; this API verifies its JWTs and stores GoldLedger
roles and approval status in PostgreSQL.

## Local setup

1. Link the repository to Neon and run `neon env pull` from the project root.
   The backend reads the generated root `.env.local`; it uses the pooled
   `DATABASE_URL` for API traffic and the direct `DATABASE_URL_UNPOOLED` for
   migrations. The Vite config maps `NEON_AUTH_BASE_URL` to the browser's
   `VITE_NEON_AUTH_URL`.
2. Copy `.env.example` to `backend/.env` for local backend settings. Keep `.env`
   private. The Neon URLs are normally pulled from the root `.env.local`.
3. Install and initialize the API:

   ```powershell
   cd backend
   npm install
   npm run db:migrate
   npm run dev
   ```

Set `ADMIN_EMAIL` (defaults to `admin@gmail.com`), `ADMIN_PASSWORD`, and
`ADMIN_SESSION_SECRET` in the ignored `backend/.env` file for the environment-
authenticated administrator. Generate the session secret with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

The admin password is read only by Express and must not be added to Vite
variables or committed. The backend provisions the administrator profile on the
first successful admin login. Admin login does not require email OTP.

Other accounts continue to use Neon Managed Auth: verified sign-ups receive the
member role and remain pending until approved. Neon Auth sends verification
codes through its configured email provider; production should use a dedicated
SMTP provider and add the production frontend origin as a trusted Neon Auth
domain.

Set `FRONTEND_ORIGIN` to the exact Vite origin. The API defaults to port `3000`.
The browser obtains a short-lived JWT from Neon Auth and sends it to the API as
a bearer token. The API validates the signature against the branch JWKS URL,
then enforces account approval and admin permissions before accessing data.

## Initial endpoints

- `GET /api/health`
- `GET /api/auth/me`
- `GET /api/accounts/pending` (admin)
- `PATCH /api/accounts/:userId/approval` (admin; `approved` or `rejected`)
- `GET /api/settings`; `PUT /api/settings` (admin)
- `GET /api/workers`; `POST /api/workers`; `PATCH /api/workers/:workerId/status`
- `GET /api/records`; `POST /api/records`
- `GET /api/exports/records.csv`; `GET /api/exports/workers.csv` (admin)

The frontend is not yet wired to these endpoints; its current local demo storage
continues to operate until a separate API integration change.
