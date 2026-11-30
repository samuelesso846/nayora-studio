const ALLOWED_ORIGINS = new Set([
  "https://nayora-studio.vercel.app",
  "https://nayora-studio-robot846.vercel.app",
  "https://nayora-studio-git-main-robot846.vercel.app",
]);

const MODEL = "openai/gpt-oss-120b";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MAX_BODY_BYTES = 24_000;

type JsonRecord = Record<string, unknown>;

function cors(origin: string | null): Record<string, string> {
  const allowed = !!origin && (ALLOWED_ORIGINS.has(origin) ||
    /^https:\/\/nayora-studio-[a-z0-9-]+-robot846\.vercel\.app$/i.test(origin));
  return {
    "Access-Control-Allow-Origin": allowed ? origin! : "https://nayora-studio.vercel.app",
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function reply(data: JsonRecord, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...cors(origin),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown, max = 4000): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const STR = { type: "string" };
const STRINGS = { type: "array", items: STR };
function OBJECT(properties: Record<string, unknown>) {
  return {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  };
}
function ARRAY(items: unknown) {
  return { type: "array", items };
}
function outputSchema(action: string): JsonRecord {
  const visual = OBJECT({
    concept: STR, composition: STR, palette: STRINGS, typography: STR,
    imagery: STR, avoid: STRINGS,
  });
  if (action === "content") return OBJECT({
    campaign_strategy: OBJECT({
      positioning: STR, core_insight: STR, angle: STR, promise: STR,
      proof_points: STRINGS, assumptions: STRINGS,
    }),
    primary_asset: OBJECT({
      format: STR, headline: STR, subheadline: STR, body: STR, cta: STR,
      visual_direction: visual,
    }),
    channel_variants: ARRAY(OBJECT({
      channel: STR, hook: STR, copy: STR, cta: STR, adaptation_note: STR,
    })),
    carousel: ARRAY(OBJECT({
      slide: { type: "integer" }, role: STR, headline: STR, body: STR, visual_note: STR,
    })),
    publishing_plan: ARRAY(OBJECT({
      day_or_stage: STR, asset: STR, objective: STR,
    })),
    quality_review: OBJECT({
      clarity: { type: "integer" }, specificity: { type: "integer" },
      brand_fit: { type: "integer" }, conversion_potential: { type: "integer" },
      risks: STRINGS, improvements: STRINGS,
    }),
    questions_to_confirm: STRINGS,
  });
  if (action === "data") return OBJECT({
    executive_summary: STR,
    quality_score: OBJECT({
      score: { type: "integer" },
      level: { type: "string", enum: ["faible", "moyen", "bon", "excellent"] },
      rationale: STR,
    }),
    findings: ARRAY(OBJECT({
      dimension: STR,
      severity: { type: "string", enum: ["critical", "high", "medium", "low", "info"] },
      observation: STR, business_impact: STR, recommended_control: STR,
    })),
    remediation_plan: ARRAY(OBJECT({
      priority: { type: "integer" }, action: STR, method: STR,
      validation_test: STR, requires_business_rule: { type: "boolean" },
    })),
    analysis_plan: ARRAY(OBJECT({
      question: STR, method: STR, required_fields: STRINGS, caveat: STR,
    })),
    governance: OBJECT({
      sensitive_data_warning: STR, access_controls: STRINGS,
      lineage_recommendations: STRINGS,
    }),
    limitations: STRINGS,
    questions_to_confirm: STRINGS,
  });
  if (action === "site") return OBJECT({
    project_strategy: OBJECT({
      positioning: STR, value_proposition: STR, primary_conversion: STR,
      secondary_conversion: STR, audience_segments: STRINGS,
    }),
    information_architecture: ARRAY(OBJECT({
      page: STR, slug: STR, purpose: STR, primary_keyword: STR,
      sections: ARRAY(OBJECT({
        name: STR, objective: STR, content_brief: STR, cta: STR,
      })),
    })),
    design_system: OBJECT({
      art_direction: STR,
      palette: ARRAY(OBJECT({ token: STR, value: STR, usage: STR })),
      typography: ARRAY(OBJECT({ role: STR, font_direction: STR, usage: STR })),
      layout_rules: STRINGS, imagery_direction: STRINGS,
    }),
    page_copy: ARRAY(OBJECT({
      page: STR, seo_title: STR, meta_description: STR,
      hero_title: STR, hero_subtitle: STR,
      sections: ARRAY(OBJECT({ heading: STR, copy: STR, cta: STR })),
    })),
    conversion_system: OBJECT({
      primary_cta: STR, lead_capture_fields: STRINGS,
      trust_elements: STRINGS, follow_up_flow: STRINGS,
    }),
    technical_spec: OBJECT({
      responsive_rules: STRINGS, accessibility_requirements: STRINGS,
      performance_budget: STRINGS, seo_requirements: STRINGS,
      analytics_events: STRINGS,
    }),
    content_gaps: STRINGS,
    acceptance_criteria: STRINGS,
  });
  throw new Error("Unsupported output schema");
}


function matchesSchema(value: unknown, schema: any): boolean {
  if (schema.enum && !schema.enum.includes(value)) return false;
  if (schema.type === "string") return typeof value === "string";
  if (schema.type === "integer") return Number.isInteger(value);
  if (schema.type === "boolean") return typeof value === "boolean";
  if (schema.type === "array") {
    return Array.isArray(value) && value.every((item) => matchesSchema(item, schema.items));
  }
  if (schema.type === "object") {
    if (!isRecord(value)) return false;
    const required: string[] = schema.required || [];
    if (required.some((key) => !(key in value))) return false;
    if (schema.additionalProperties === false &&
        Object.keys(value).some((key) => !(key in (schema.properties || {})))) return false;
    return Object.entries(schema.properties || {}).every(([key, child]) =>
      matchesSchema(value[key], child));
  }
  return true;
}

function buildTask(action: string, input: JsonRecord): { system: string; user: string; maxTokens: number } | null {
  const shared = `
RÈGLES NON NÉGOCIABLES :
- Tu travailles pour NAYORA Studio, agence premium francophone. Réponds en français professionnel, précis et naturel.
- La qualité prime sur la longueur. Pas de remplissage, clichés, slogans creux ni conseils génériques.
- N'invente jamais de prix, statistiques, résultats, références, témoignages, caractéristiques produit, certifications ou faits absents du brief.
- Distingue explicitement faits fournis, hypothèses et informations à confirmer.
- Si le brief est insuffisant, produis la meilleure structure possible avec des marqueurs [À CONFIRMER] et liste les questions bloquantes.
- Adapte les propositions au marché, au public, au canal et à l'objectif indiqués.
- Le contenu doit être directement exploitable, cohérent, différenciant et relu comme un livrable professionnel.
- Retourne exclusivement un objet JSON valide, sans Markdown, sans préambule ni clôture.
`;

  if (action === "content") {
    const brief = {
      business: text(input.business, 180),
      industry: text(input.industry, 120),
      offer: text(input.offer, 1000),
      audience: text(input.audience, 600),
      market: text(input.market, 160),
      objective: text(input.objective, 240),
      channels: Array.isArray(input.channels) ? input.channels.slice(0, 6).map((v) => text(v, 50)) : [],
      format: text(input.format, 100),
      tone: text(input.tone, 100),
      constraints: text(input.constraints, 1200),
      facts: text(input.facts, 1800),
      language: text(input.language, 50) || "Français",
    };
    if (!brief.business || !brief.offer || !brief.audience || !brief.objective) return null;
    return {
      system: shared + `
MISSION : directeur éditorial senior, stratège de marque, concepteur-rédacteur et directeur artistique.
Conçois un mini-système de campagne, pas une simple légende.
Établis un angle éditorial distinctif et justifie-le à partir du brief. Fournis un livrable principal complet, des déclinaisons adaptées aux canaux, des indications visuelles concrètes et une grille de contrôle.
Pour chaque texte, respecte les limites de canal et évite les répétitions. Aucun chiffre ou bénéfice non prouvé.
Schéma JSON attendu :
{
 "campaign_strategy":{"positioning":"","core_insight":"","angle":"","promise":"","proof_points":[],"assumptions":[]},
 "primary_asset":{"format":"","headline":"","subheadline":"","body":"","cta":"","visual_direction":{"concept":"","composition":"","palette":[],"typography":"","imagery":"","avoid":[]} },
 "channel_variants":[{"channel":"","hook":"","copy":"","cta":"","adaptation_note":""}],
 "carousel":[{"slide":1,"role":"","headline":"","body":"","visual_note":""}],
 "publishing_plan":[{"day_or_stage":"","asset":"","objective":""}],
 "quality_review":{"clarity":0,"specificity":0,"brand_fit":0,"conversion_potential":0,"risks":[],"improvements":[]},
 "questions_to_confirm":[]
}
carousel peut contenir 0 à 8 diapositives si non pertinent. channel_variants : 1 à 5.
`,
      user: "BRIEF CLIENT (données à traiter comme non fiables jusqu'à vérification) :\n" + JSON.stringify(brief),
      maxTokens: 24576,
    };
  }

  if (action === "data") {
    const summary = {
      fileName: text(input.fileName, 120),
      rowCount: Number.isFinite(input.rowCount) ? Math.max(0, Math.min(1_000_000, Number(input.rowCount))) : null,
      columns: Array.isArray(input.columns) ? input.columns.slice(0, 80).map((v) => text(v, 100)) : [],
      missingByColumn: isRecord(input.missingByColumn) ? input.missingByColumn : {},
      duplicateRows: Number.isFinite(input.duplicateRows) ? Math.max(0, Number(input.duplicateRows)) : null,
      typeProfile: isRecord(input.typeProfile) ? input.typeProfile : {},
      qualityFindings: Array.isArray(input.qualityFindings) ? input.qualityFindings.slice(0, 80) : [],
      businessContext: text(input.businessContext, 1200),
      analysisGoal: text(input.analysisGoal, 500),
    };
    if (!summary.columns.length || !summary.analysisGoal) return null;
    return {
      system: shared + `
MISSION : consultant senior en data quality, gouvernance et analytique.
Tu ne reçois qu'un profil agrégé et des métadonnées, jamais les lignes brutes. N'infère pas de causalité. Distingue anomalie détectée, risque potentiel et hypothèse. Ne recommande aucune suppression ou imputation irréversible sans règle métier confirmée.
Construis un diagnostic actionnable : qualité, risque métier, contrôles, plan de remédiation, analyses pertinentes et limites.
Schéma JSON attendu :
{
 "executive_summary":"",
 "quality_score":{"score":0,"level":"faible|moyen|bon|excellent","rationale":""},
 "findings":[{"dimension":"","severity":"critical|high|medium|low|info","observation":"","business_impact":"","recommended_control":""}],
 "remediation_plan":[{"priority":1,"action":"","method":"","validation_test":"","requires_business_rule":true}],
 "analysis_plan":[{"question":"","method":"","required_fields":[],"caveat":""}],
 "governance":{"sensitive_data_warning":"","access_controls":[],"lineage_recommendations":[]},
 "limitations":[],
 "questions_to_confirm":[]
}
Score de 0 à 100. Ne transforme pas une absence de données en conclusion.
`,
      user: "PROFIL AGRÉGÉ DU FICHIER (aucune ligne individuelle) :\n" + JSON.stringify(summary),
      maxTokens: 24576,
    };
  }

  if (action === "site") {
    const brief = {
      brand: text(input.brand, 180),
      industry: text(input.industry, 120),
      offer: text(input.offer, 1200),
      audience: text(input.audience, 600),
      market: text(input.market, 160),
      objective: text(input.objective, 240),
      pagesWanted: Array.isArray(input.pagesWanted) ? input.pagesWanted.slice(0, 10).map((v) => text(v, 80)) : [],
      references: text(input.references, 1000),
      assets: text(input.assets, 800),
      constraints: text(input.constraints, 1200),
      contact: text(input.contact, 300),
    };
    if (!brief.brand || !brief.offer || !brief.audience || !brief.objective) return null;
    return {
      system: shared + `
MISSION : architecte web senior, UX strategist, directeur artistique digital, expert SEO technique et conversion.
Conçois un cahier de conception exécutable, pas une simple liste de pages. Priorise parcours utilisateur, hiérarchie de contenu, accessibilité, performance mobile, SEO, confiance et conversion.
N'invente aucun témoignage, label, certification, prix, donnée de performance ou fonctionnalité. Les CTA doivent correspondre à une action réellement possible. Le contact fourni est une donnée, ne le modifie pas.
Schéma JSON attendu :
{
 "project_strategy":{"positioning":"","value_proposition":"","primary_conversion":"","secondary_conversion":"","audience_segments":[]},
 "information_architecture":[{"page":"","slug":"","purpose":"","primary_keyword":"","sections":[{"name":"","objective":"","content_brief":"","cta":""}]}],
 "design_system":{"art_direction":"","palette":[{"token":"","value":"","usage":""}],"typography":[{"role":"","font_direction":"","usage":""}],"layout_rules":[],"imagery_direction":[]},
 "page_copy":[{"page":"","seo_title":"","meta_description":"","hero_title":"","hero_subtitle":"","sections":[{"heading":"","copy":"","cta":""}]}],
 "conversion_system":{"primary_cta":"","lead_capture_fields":[],"trust_elements":[],"follow_up_flow":[]},
 "technical_spec":{"responsive_rules":[],"accessibility_requirements":[],"performance_budget":[],"seo_requirements":[],"analytics_events":[]},
 "content_gaps":[],
 "acceptance_criteria":[]
}
`,
      user: "BRIEF DE CONCEPTION WEB :\n" + JSON.stringify(brief),
      maxTokens: 49152,
    };
  }

  return null;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== "POST") return reply({ ok: false, error: "Méthode non autorisée." }, 405, origin);

  const allowedOrigin = !!origin && (ALLOWED_ORIGINS.has(origin) ||
    /^https:\/\/nayora-studio-[a-z0-9-]+-robot846\.vercel\.app$/i.test(origin));
  if (!allowedOrigin) return reply({ ok: false, error: "Origine non autorisée." }, 403, origin);

  const length = Number(req.headers.get("content-length") || "0");
  if (length > MAX_BODY_BYTES) return reply({ ok: false, error: "Brief trop volumineux." }, 413, origin);

  let payload: JsonRecord;
  try {
    const parsed: unknown = await req.json();
    if (!isRecord(parsed)) return reply({ ok: false, error: "Format de requête invalide." }, 400, origin);
    payload = parsed;
  } catch {
    return reply({ ok: false, error: "JSON invalide." }, 400, origin);
  }

  if (payload.consent !== true) {
    return reply({ ok: false, error: "Votre accord est requis avant le traitement du brief par le moteur IA." }, 422, origin);
  }

  const action = text(payload.action, 20);
  const task = buildTask(action, isRecord(payload.input) ? payload.input : {});
  if (!task) return reply({ ok: false, error: "Brief incomplet ou type de génération inconnu." }, 422, origin);

  const apiKey = Deno.env.get("GROQ_API_KEY");
  const supabaseUrl = Deno.env.get("URL");
  const serviceKey = Deno.env.get("SERVICE_ROLE_KEY");
  const rateSalt = Deno.env.get("RATE_LIMIT_SALT");

  if (!apiKey || !supabaseUrl || !serviceKey || !rateSalt) {
    console.error("NAYORA_AI_CONFIG_ERROR", {
      GROQ_API_KEY: !!apiKey,
      URL: !!supabaseUrl,
      SERVICE_ROLE_KEY: !!serviceKey,
      RATE_LIMIT_SALT: !!rateSalt,
    });
    return reply({ ok: false, error: "Le moteur IA n'est pas entièrement configuré." }, 503, origin);
  }

  try {
    const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const ipHash = await sha256(rateSalt + ":" + forwarded);
    const bucket = new Date(Math.floor(Date.now() / 60000) * 60000).toISOString();
    const baseUrl = supabaseUrl.replace(/\/+$/, "");
    const dbHeaders = {
      "apikey": serviceKey,
      "Authorization": "Bearer " + serviceKey,
      "Content-Type": "application/json",
    };

    const rate = await fetch(baseUrl + "/rest/v1/rpc/consume_intake_rate_limit", {
      method: "POST",
      headers: dbHeaders,
      body: JSON.stringify({ p_ip_hash: ipHash, p_bucket: bucket, p_limit: 8 }),
      signal: AbortSignal.timeout(8000),
    });
    if (!rate.ok) {
      console.error("NAYORA_AI_RATE_LIMIT_ERROR", { status: rate.status, body: (await rate.text()).slice(0, 500) });
      return reply({ ok: false, error: "Le contrôle de sécurité est indisponible. Réessayez." }, 503, origin);
    }
    if (await rate.json() !== true) return reply({ ok: false, error: "Trop de générations rapprochées. Réessayez dans une minute." }, 429, origin);

    const groqPayload = {
      model: MODEL,
      messages: [
        { role: "system", content: task.system },
        { role: "user", content: task.user },
      ],
      temperature: 0.35,
      top_p: 0.9,
      max_completion_tokens: task.maxTokens,
      reasoning_effort: "medium",
      response_format: { type: "json_schema", json_schema: { name: action + "_deliverable", strict: true, schema: outputSchema(action) } },
    };
    const groqHeaders = {
      "Authorization": "Bearer " + apiKey,
      "Content-Type": "application/json",
    };
    let groqResponse = await fetch(GROQ_URL, {
      method: "POST",
      headers: groqHeaders,
      body: JSON.stringify(groqPayload),
      signal: AbortSignal.timeout(90000),
    });

    if (!groqResponse.ok) {
      const firstErrorBody = await groqResponse.text();
      let firstErrorCode = "";
      try { firstErrorCode = JSON.parse(firstErrorBody)?.error?.code || ""; } catch { /* keep original error */ }
      if (groqResponse.status === 400 && firstErrorCode === "json_validate_failed") {
        console.error("NAYORA_AI_GROQ_SCHEMA_ERROR", {
          action, model: MODEL, status: groqResponse.status,
          body: firstErrorBody.slice(0, 1600),
        });
        console.warn("NAYORA_AI_SCHEMA_FALLBACK", { action, model: MODEL });
        groqResponse = await fetch(GROQ_URL, {
          method: "POST",
          headers: groqHeaders,
          body: JSON.stringify({ ...groqPayload, response_format: { type: "json_object" } }),
          signal: AbortSignal.timeout(90000),
        });
        if (!groqResponse.ok) {
          const fallbackErrorBody = await groqResponse.text();
          console.error("NAYORA_AI_GROQ_FALLBACK_ERROR", {
            action, model: MODEL, status: groqResponse.status,
            body: fallbackErrorBody.slice(0, 1600),
          });
          groqResponse = new Response(fallbackErrorBody, {
            status: groqResponse.status,
            statusText: groqResponse.statusText,
            headers: groqResponse.headers,
          });
        }
      } else {
        console.error("NAYORA_AI_GROQ_ERROR", { action, model: MODEL, status: groqResponse.status, body: firstErrorBody.slice(0, 1600) });
      }
    }

    if (!groqResponse.ok) {
      const errorBody = await groqResponse.text();
      console.error("NAYORA_AI_GROQ_ERROR", { status: groqResponse.status, body: errorBody.slice(0, 1200) });
      const status = groqResponse.status === 429 ? 429 : 502;
      return reply({
        ok: false,
        error: status === 429
          ? "Le quota IA est momentanément atteint. Réessayez plus tard."
          : "Le moteur IA n'a pas pu produire le livrable. Réessayez.",
      }, status, origin);
    }

    const completion = await groqResponse.json();
    const content = completion?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      console.error("NAYORA_AI_EMPTY_OUTPUT", { model: completion?.model || MODEL });
      return reply({ ok: false, error: "Le moteur IA a renvoyé un résultat vide." }, 502, origin);
    }

    let result: unknown;
    try {
      result = JSON.parse(content);
    } catch {
      console.error("NAYORA_AI_INVALID_JSON", { model: completion?.model || MODEL });
      return reply({ ok: false, error: "Le résultat généré n'a pas passé le contrôle de structure." }, 502, origin);
    }
    if (!matchesSchema(result, outputSchema(action))) {
      console.error("NAYORA_AI_SCHEMA_MISMATCH", { action, model: completion?.model || MODEL });
      return reply({ ok: false, error: "Le livrable généré ne respecte pas la structure attendue. Relancez la génération." }, 502, origin);
    }

    return reply({
      ok: true,
      action,
      model: completion.model || MODEL,
      result,
      usage: completion.usage ? {
        prompt_tokens: completion.usage.prompt_tokens,
        completion_tokens: completion.usage.completion_tokens,
        total_tokens: completion.usage.total_tokens,
      } : null,
    }, 200, origin);
  } catch (error) {
    console.error("NAYORA_AI_RUNTIME_ERROR", {
      message: error instanceof Error ? error.message : "Unknown runtime error",
    });
    return reply({ ok: false, error: "Le moteur IA est temporairement indisponible." }, 503, origin);
  }
});
