# Beta Gateway Removal Runbook

This document explains how to remove the invite-only beta gateway and return the app to open access.

Use this in two stages:
1. **Immediate disable** (stop gating now, keep code in place).
2. **Permanent removal** (delete gateway code, infra, and operational artifacts).

---

## Goal

After completion:
- New and existing authenticated users can access `/app` and `/session` without invite redemption.
- No invite redemption endpoints or invite token handling remain in code.
- No invite table or beta-gate deployment parameters remain in infrastructure.

---

## Stage 1: Immediate Disable (Safe, Fast)

Use this first if you need to open access quickly.

### 1. Disable gate in production deploy config

Set `BETA_GATE_ENABLED=false` for prod deployment and deploy backend.

Current places to change:
- `/Users/user/Documents/FPAI/backend/samconfig.toml`
- `/Users/user/Documents/FPAI/.github/workflows/deploy-backend-aws.yml`
- `/Users/user/Documents/FPAI/backend/template.yaml` (parameter default if desired)

### 2. Deploy backend

Run your normal backend deployment flow after setting the flag to `false`.

### 3. Verify

For a user with no invite and no prior sessions:
- `GET /access` should return `beta_access: false` (or route may later be removed).
- Regular protected routes (example `/tools`, `/sessions`) should return 200 for authenticated user, not `BETA_ACCESS_REQUIRED`.

This step opens access immediately without deleting code.

---

## Stage 2: Permanent Removal (Code + Infra Cleanup)

Perform this after Stage 1 is live and stable.

## A. Backend code cleanup

Remove beta gateway logic from:
- `/Users/user/Documents/FPAI/backend/lambda_handler.py`

Delete:
- `hash_invite_token`
- `get_invites_table`
- `grant_beta_access`
- `user_has_beta_access`
- `auto_grandfather_if_existing_user`
- `_beta_gate_enabled`
- `_beta_gate_bypassed`
- `_enforce_beta_access`
- `handle_get_access`
- `_invite_error`
- `handle_redeem_invite`
- Route mappings for:
  - `GET /access`
  - `POST /invites/redeem`
- Invocation of `_enforce_beta_access(event)` in `handler`

Also remove now-unused imports/constants (for example `hashlib`, `ClientError`, invite globals).

## B. Backend infrastructure cleanup

Remove invite gateway resources from:
- `/Users/user/Documents/FPAI/backend/template.yaml`

Delete:
- Parameter: `BetaGateEnabled`
- Lambda env vars: `BETA_GATE_ENABLED`, `INVITES_TABLE`
- IAM policy for `InvitesTable`
- API events:
  - `/access`
  - `/invites/redeem`
- Resource: `InvitesTable`

Update:
- `/Users/user/Documents/FPAI/backend/samconfig.toml`
  - Remove `BetaGateEnabled=...` from all `parameter_overrides`.
- `/Users/user/Documents/FPAI/.github/workflows/deploy-backend-aws.yml`
  - Remove `BETA_GATE_ENABLED` logic and parameter override injection.
- `/Users/user/Documents/FPAI/.env.example`
  - Remove `BETA_GATE_ENABLED`
  - Remove `INVITES_TABLE`

## C. Backend operational tooling cleanup

Delete invite script:
- `/Users/user/Documents/FPAI/backend/scripts/create_invite.py`

If `backend/scripts` becomes empty, remove the directory.

## D. Frontend cleanup

Remove invite and beta-access client flow:

- Delete:
  - `/Users/user/Documents/FPAI/frontend/src/lib/inviteToken.ts`

- Revert/simplify:
  - `/Users/user/Documents/FPAI/frontend/src/context/AuthContext.tsx`
    - Remove `betaAccess`, `betaLoading`, `betaReason`, `refreshAccess`.
    - Remove `fetchAccessStatus`/`redeemInviteToken` flow.
    - Remove signup restriction that requires invite token.
  - `/Users/user/Documents/FPAI/frontend/src/lib/api.ts`
    - Remove `fetchAccessStatus`, `redeemInviteToken`.
    - Remove gateway-specific structured error usage if no longer needed.
  - `/Users/user/Documents/FPAI/frontend/src/app/app/page.tsx`
    - Remove beta-gate UI branch (`Invite required` state).
  - `/Users/user/Documents/FPAI/frontend/src/app/session/SessionPageClient.tsx`
    - Remove beta-gate UI branch (`Invite required` state).

Expected end state:
- Auth modal supports normal sign-in/sign-up (Firebase only).
- `/app` and `/session` gate only on authentication (as before beta invite layer).

## E. Tests cleanup

Update:
- `/Users/user/Documents/FPAI/backend/tests/test_lambda_handler.py`

Remove invite/beta-specific tests:
- `/access` behavior tests
- `/invites/redeem` tests
- `BETA_ACCESS_REQUIRED` enforcement tests
- claim fallback tests tied to beta grant helpers

Keep existing auth/session coverage unchanged.

---

## Data cleanup (Optional but Recommended)

After code/infra removal is deployed:

1. **Invites table**
   - If CloudFormation removes `InvitesTable`, data is deleted automatically.
   - If retained manually, delete table after confirming no dependency.

2. **User metadata**
   - `users.metadata.beta_access` can be left safely (harmless), or removed with one-time backfill script.

3. **Firebase custom claims**
   - `beta_access` custom claims can be left safely, or removed with one-time admin script.
   - If removing claims, do it in bulk and ask users to refresh tokens on next login.

---

## Rollout Order

1. Stage 1: set `BETA_GATE_ENABLED=false` and deploy backend.
2. Verify open access behavior in staging/prod.
3. Implement Stage 2 code deletion PR.
4. Run test/build checks:
   - Backend tests: `backend/.venv/bin/pytest -q backend/tests`
   - Frontend build: `npm run build` in `/Users/user/Documents/FPAI/frontend`
5. Deploy backend + frontend.
6. Run post-deploy smoke checks.
7. Remove optional residual data (claims/metadata) if desired.

---

## Smoke Checklist

Use an account that has **never** redeemed invite:
- Login works.
- Signup works.
- `/app` loads.
- `/session?id=...` for owned session loads.
- Backend calls (`/sessions`, `/chat`, `/continue`) no longer return `BETA_ACCESS_REQUIRED`.

---

## Rollback Plan

If issues occur after permanent removal:
1. Revert deployment to previous commit containing invite gateway.
2. Set `BETA_GATE_ENABLED=false` if emergency open-access behavior is preferred while debugging.
3. Re-run backend + frontend deploy.

---

## Definition of Done

- No gateway code paths remain in frontend or backend.
- No invite routes/resources remain in infrastructure templates or deploy workflows.
- No invite generation tooling remains.
- Authenticated users can access app without invite flow.
