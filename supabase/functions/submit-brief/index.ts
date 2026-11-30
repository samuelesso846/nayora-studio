const allowedOrigins = new Set([
  "https://nayora-studio.vercel.app",
  "https://nayora-studio-robot846.vercel.app",
  "https://nayora-studio-git-main-robot846.vercel.app",
]);

function corsHeaders(origin: string | null) {
  const allowed = origin && (allowedOrigins.has(origin) ||
    /^https:\/\/nayora-studio-[a-z0-9-]+-robot846\.vercel\.app$/i.test(origin));
  return {
    "Access-Control-Allow-Origin": allowed ? origin! : "https://nayora-studio.vercel.app",
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function json(body: Record<string, unknown>, status: number, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (req.method !== "POST") return json({ ok: false, error: "Méthode non autorisée." }, 405, origin);

  const isAllowedOrigin = !!origin && (allowedOrigins.has(origin) ||
    /^https:\/\/nayora-studio-[a-z0-9-]+-robot846\.vercel\.app$/i.test(origin));
  if (!isAllowedOrigin) return json({ ok: false, error: "Origine non autorisée." }, 403, origin);

  const contentLength = Number(req.headers.get("content-length") || "0");
  if (contentLength > 12000) return json({ ok: false, error: "Demande trop volumineuse." }, 413, origin);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: "Format de demande invalide." }, 400, origin);
  }

  // Honeypot: return a generic accepted response without storing the bot submission.
  if (clean(body.company_website, 200)) {
    return json({ ok: true, reference: "NYR-RECEIVED" }, 200, origin);
  }

  const service = clean(body.service, 20);
  const service_detail = clean(body.service_detail, 160);
  const name = clean(body.name, 120);
  const email = clean(body.email, 254).toLowerCase();
  const message = clean(body.message, 4000);
  const consent = body.consent === true;

  if (!["contenus", "donnees", "sites"].includes(service) ||
      service_detail.length < 1 || name.length < 2 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      message.length < 10 || !consent) {
    return json({ ok: false, error: "Vérifiez les champs obligatoires et votre consentement." }, 422, origin);
  }

  const supabaseUrl = Deno.env.get("URL");
  const serviceKey = Deno.env.get("SERVICE_ROLE_KEY");
  const rateSalt = Deno.env.get("RATE_LIMIT_SALT");
  if (!supabaseUrl || !serviceKey || !rateSalt) {
    console.error("BRIEF_CONFIG_ERROR", { URL: !!supabaseUrl, SERVICE_ROLE_KEY: !!serviceKey, RATE_LIMIT_SALT: !!rateSalt });
    return json({ ok: false, error: "Le service de réception n'est pas encore configuré." }, 503, origin);
  }

  // Hash the forwarded IP with a server-side secret; never store the raw IP.
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const ipHash = await sha256(rateSalt + ":" + forwarded);
  const bucket = new Date(Math.floor(Date.now() / 60000) * 60000).toISOString();
  const headers = {
    "apikey": serviceKey,
    "Authorization": `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
  };

  try {
    const limitResponse = await fetch(`${supabaseUrl}/rest/v1/rpc/consume_intake_rate_limit`, {
      method: "POST",
      headers,
      body: JSON.stringify({ p_ip_hash: ipHash, p_bucket: bucket, p_limit: 5 }),
    });
    if (!limitResponse.ok) {
      console.error("BRIEF_RATE_LIMIT_ERROR", { status: limitResponse.status, body: (await limitResponse.text()).slice(0, 1000) });
      return json({ ok: false, error: "Le contrôle de sécurité est momentanément indisponible." }, 503, origin);
    }
    const allowed = await limitResponse.json();
    if (allowed !== true) return json({ ok: false, error: "Trop de tentatives. Réessayez dans une minute." }, 429, origin);

    const insertResponse = await fetch(`${supabaseUrl}/rest/v1/brief_requests`, {
      method: "POST",
      headers: { ...headers, "Prefer": "return=representation" },
      body: JSON.stringify({
        service, service_detail, name, email, message, consent,
        status: "received", source: "website",
      }),
    });
    if (!insertResponse.ok) {
      // Log only structured database diagnostics, never submitted personal data.
      const rawError = await insertResponse.text();
      let diagnostic: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(rawError);
        diagnostic = {
          code: parsed.code,
          message: parsed.message,
          details: parsed.details,
          hint: parsed.hint,
        };
      } catch {
        diagnostic = { message: "Supabase returned a non-JSON error response." };
      }
      console.error("BRIEF_INSERT_ERROR", {
        status: insertResponse.status,
        ...diagnostic,
      });
      return json({ ok: false, error: "L'enregistrement a échoué. Réessayez dans quelques instants." }, 503, origin);
    }
    const rows = await insertResponse.json();
    const reference = rows?.[0]?.reference;
    if (!reference) return json({ ok: false, error: "Réponse d'enregistrement invalide." }, 502, origin);
    return json({ ok: true, reference }, 201, origin);
  } catch (error) {
    console.error("BRIEF_FUNCTION_ERROR", { message: error instanceof Error ? error.message : "Unknown runtime error" });
    return json({ ok: false, error: "Service temporairement indisponible. Réessayez." }, 503, origin);
  }
});
