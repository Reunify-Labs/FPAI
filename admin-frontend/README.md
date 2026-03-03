# FPAI Admin Frontend

Separate admin dashboard app for operational monitoring.

## Env vars

- `NEXT_PUBLIC_ADMIN_API_URL` (legacy fallback)
- `NEXT_PUBLIC_ADMIN_API_URL_PROD`
- `NEXT_PUBLIC_ADMIN_API_URL_DEV`
- `NEXT_PUBLIC_ADMIN_DEFAULT_ENV` (optional, default: `prod`)
- `NEXT_PUBLIC_COGNITO_DOMAIN`
- `NEXT_PUBLIC_COGNITO_CLIENT_ID`
- `NEXT_PUBLIC_COGNITO_REDIRECT_URI`
- `NEXT_PUBLIC_COGNITO_LOGOUT_URI`
- `NEXT_PUBLIC_COGNITO_SCOPE` (optional, default: `openid email profile`)

## Local run

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

Static export is generated in `out/`.
