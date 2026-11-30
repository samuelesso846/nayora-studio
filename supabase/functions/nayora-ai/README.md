# NAYORA AI Engine

## Architecture

The browser calls one Supabase Edge Function:
`POST /functions/v1/nayora-ai`

The Edge Function:
- validates the request and explicit AI-processing consent;
- enforces an IP-hash rate limit through the existing `consume_intake_rate_limit` RPC;
- calls Groq server-to-server (the Groq key is never sent to the browser);
- requests strict JSON Schema output from `openai/gpt-oss-120b`;
- returns a typed deliverable and token usage;
- does not persist briefs or generated results.

## Required Supabase secrets

These names must match exactly:
- `URL`: project URL, e.g. `https://<project-ref>.supabase.co`
- `SERVICE_ROLE_KEY`: service-role key
- `RATE_LIMIT_SALT`: random server-side salt
- `GROQ_API_KEY`: Groq API key

Never put these secrets in HTML, JavaScript shipped to the browser, GitHub, or a public environment variable.

## Deploy

1. Deploy the Edge Function named `nayora-ai` from `supabase/functions/nayora-ai/index.ts`.
2. Ensure the function setting **Verify JWT** is disabled. The function is intended to be called by the public website; CORS allowlisting, input validation and server-side rate limiting are applied.
3. Confirm the four secrets above exist in the Supabase project.
4. Deploy the website commit to Vercel.
5. Test each studio page with a non-sensitive sample brief and explicit consent.

The project config includes:

```toml
[functions.nayora-ai]
verify_jwt = false
```

## Actions

### `content`
Generates a campaign strategy, primary asset, channel variants, carousel, publishing plan and quality review. Requires business, offer, audience and objective.

### `data`
Receives only file metadata and aggregate quality indicators. The browser does not send CSV rows or cell values. Generates a quality assessment, remediation plan, analysis plan and governance notes.

### `site`
Generates a website design dossier: positioning, information architecture, page copy, visual system, conversion system, technical specification and acceptance criteria. This is a validated design/build brief, not an automatically deployed website.

## Privacy and operational constraints

- Content and website briefs are sent to Groq only after the user checks the explicit consent box.
- For data analysis, only column labels and aggregate counts/type profiles are sent; raw rows stay in the browser.
- Do not upload credentials, personal data, health data, financial account data or confidential client records.
- Generated content is a draft requiring human verification of factual claims, legal notices, prices, contact details and brand assets.
- The function is stateless and does not save generated deliverables.
