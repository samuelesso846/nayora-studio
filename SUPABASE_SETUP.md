# NAYORA Studio — Supabase intake setup

The public website calls `/functions/v1/submit-brief`. The function validates the request, applies a per-minute IP-hash rate limit, and writes to `public.brief_requests` using the server-side service role. The browser never receives the service-role key.

## 1. Apply the database migration

In the Supabase dashboard for project `leddpsadmmyqyarbhttg`, open **SQL Editor**, create a query, paste the contents of:

`supabase/migrations/202611300001_create_brief_requests.sql`

Run it once. Verify that `brief_requests` and `intake_rate_limits` exist in Table Editor. Do not create public INSERT or SELECT policies for either table.

## 2. Set Edge Function secrets

In **Project Settings → Edge Functions → Secrets** (or the Supabase CLI), configure:

- `SUPABASE_URL` = `https://leddpsadmmyqyarbhttg.supabase.co`
- `SUPABASE_SERVICE_ROLE_KEY` = the project's service-role secret key (server-side only)
- `RATE_LIMIT_SALT` = a long random secret (at least 32 random bytes)

Never place the service-role key or rate-limit salt in HTML, GitHub, Vercel `NEXT_PUBLIC_*` variables, or browser code. Do not send either secret in chat.

## 3. Deploy the Edge Function

From the repository root, with Supabase CLI authenticated to this project:

```bash
supabase link --project-ref leddpsadmmyqyarbhttg
supabase functions deploy submit-brief --no-verify-jwt
```

The `supabase/config.toml` also declares `verify_jwt = false`; the function itself enforces an origin allowlist, field validation, honeypot, and rate limit. A public function is intentional because website visitors do not have accounts.

## 4. Test before announcing launch

1. Submit a real test request from the production site.
2. Confirm one row appears in `brief_requests` with status `received`.
3. Confirm the returned reference appears on the page.
4. Confirm the WhatsApp follow-up link contains the same reference.
5. Submit five requests quickly from the same network; the next request should be rate-limited.
6. Confirm anonymous users cannot SELECT or INSERT directly through the Supabase REST API.
7. Delete test records after verification.

## Current scope

- The contact form saves a request and returns a reference.
- No public dashboard, authentication, email notification, WhatsApp automation, file uploads, payments, or AI/Groq processing is included yet.
- The admin workflow is represented by the `status` column; manage records only through an authenticated private admin interface or the Supabase dashboard.
