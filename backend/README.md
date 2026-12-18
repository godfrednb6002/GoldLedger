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

Set `ADMIN_EMAIL` to the verified Neon Auth address that should receive admin
sign-in codes. In the login form, choose **Sign in with an email code**; after
the verified Neon identity signs in, the backend provisions it as the approved
administrator. Enable email sign-in in the Neon Auth branch settings.

The existing environment-password login remains available when both
`ADMIN_PASSWORD` and `ADMIN_SESSION_SECRET` are set in the ignored
`backend/.env` file. Generate the session secret with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

The admin password is read only by Express and must not be added to Vite
variables or committed. Do not commit the active admin email to the example
environment file.

Other accounts continue to use Neon Managed Auth: verified sign-ups receive the
member role and remain pending until approved. Neon Auth sends verification
codes through its configured email provider; production should use a dedicated
SMTP provider and add the production frontend origin as a trusted Neon Auth
domain.

Set `FRONTEND_ORIGIN` to the exact Vite origin. The API defaults to port `3000`.
The browser obtains a short-lived JWT from Neon Auth and sends it to the API as
a bearer token. The API validates the signature against the branch JWKS URL,
then enforces account approval and admin permissions before accessing data.

## Shared data and offline use

The frontend reads the shared workspace from the API and keeps a per-user
snapshot and mutation queue in IndexedDB. Production builds register a service
worker to cache the app shell. Users need to sign in and open the app online at
least once before using the cached workspace offline. Changes made offline are
queued and sent when the API is reachable again; the browser warns before a tab
is closed with unsynced changes. An administrator resolves settings and worker
status conflicts from the Sync panel.

The Sync panel retains successful-sync notices for five minutes. This expiry
does not delete workers, records, account profiles, or business history.
Deactivated accounts retain their profiles for 30 days before an administrator
can permanently remove a profile; historical records remain and creator
references are set to null.
Administrators can remove workers from the directory; the worker profile is
soft-deleted so existing records remain available in history.
Weights remain stored in pounds for calculations, while the shared default is
grams and the UI and CSV exports convert using that workspace setting.

## API endpoints

- `GET /api/health`
- `GET /api/auth/me`
- `GET /api/accounts/pending` (admin)
- `PATCH /api/accounts/:userId/approval` (admin; `approved` or `rejected`)
- `GET /api/accounts` (admin)
- `PATCH /api/accounts/:userId/name` (own account or admin)
- `POST /api/accounts/:userId/deactivate` (admin)
- `DELETE /api/accounts/:userId` (admin; deactivated for 30 days)
- `GET /api/sync/conflicts` and `POST /api/sync/conflicts/:conflictId/resolve` (admin)
- `GET /api/settings`; `PUT /api/settings` (admin)
- `GET /api/workers`; `POST /api/workers`
- `PATCH /api/workers/:workerId/name`; `PATCH /api/workers/:workerId/status`
- `DELETE /api/workers/:workerId` (admin; removes the directory entry, retains records)
- `GET /api/records`; `POST /api/records`; `DELETE /api/records/:recordId` (admin)
- `GET /api/exports/records.csv`; `GET /api/exports/workers.csv` (admin)

Run `npm test` in `backend` for API tests and `npm --prefix frontend run build`
from the repository root to verify the frontend production build.
