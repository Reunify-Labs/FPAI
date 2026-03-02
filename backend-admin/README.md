# backend-admin

Isolated SAM stack for the admin API (`/admin/*`).

This stack is deployed independently from the user backend stack so normal backend changes do not trigger admin redeploys.

## Deploy workflow

GitHub Actions workflow:

- `.github/workflows/deploy-admin-backend-aws.yml`

It resolves shared backend resource names from `fpai-backend-<env>` and passes them into this stack as parameters.
