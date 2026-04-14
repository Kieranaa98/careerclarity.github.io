"use strict";

const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");

const SITE_ROOT = __dirname;
const ENV_FILE = loadEnvFile(path.join(SITE_ROOT, ".env"));
const PORT = Number(process.env.PORT || ENV_FILE.PORT || 8000);
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || ENV_FILE.OPENAI_API_KEY || "";
const OPENAI_MODEL = process.env.OPENAI_MODEL || ENV_FILE.OPENAI_MODEL || "gpt-5.4-mini";
const SECTOR_KEYWORDS = {
  accounting: [
    "accountancy",
    "accounting",
    "accountant",
    "audit",
    "auditing",
    "assurance",
    "tax",
    "taxation",
    "bookkeeping",
    "ledger",
    "reconciliation",
    "accounts payable",
    "accounts receivable",
    "financial reporting"
  ],
  finance: [
    "finance",
    "financial",
    "banking",
    "investment",
    "investments",
    "trading",
    "fintech",
    "valuation",
    "portfolio",
    "equity research",
    "credit analysis",
    "treasury"
  ],
  it: [
    "it",
    "information technology",
    "cyber",
    "cybersecurity",
    "software",
    "developer",
    "cloud",
    "network",
    "tech",
    "programming",
    "systems administration"
  ],
  marketing: [
    "marketing",
    "brand",
    "content",
    "communications",
    "creative",
    "design",
    "seo",
    "social media",
    "copywriting"
  ],
  business: [
    "business",
    "operations",
    "ops",
    "supply chain",
    "workflow",
    "process",
    "stakeholder",
    "project management"
  ],
  data: [
    "data",
    "analytics",
    "analysis",
    "sql",
    "excel",
    "business intelligence",
    "dashboard",
    "tableau",
    "power bi"
  ]
};

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon"
};

const ANALYSIS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["persona_title", "summary", "radar_axes", "jobs", "courses", "insights"],
  properties: {
    persona_title: { type: "string" },
    summary: { type: "string" },
    radar_axes: {
      type: "array",
      minItems: 6,
      maxItems: 6,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label", "fit_score", "ai_takeover_score"],
        properties: {
          label: { type: "string" },
          fit_score: { type: "integer", minimum: 0, maximum: 100 },
          ai_takeover_score: { type: "integer", minimum: 0, maximum: 100 }
        }
      }
    },
    jobs: {
      type: "array",
      minItems: 4,
      maxItems: 4,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "field", "fit_score", "ai_takeover_score", "why_fit", "next_step"],
        properties: {
          title: { type: "string" },
          field: { type: "string" },
          fit_score: { type: "integer", minimum: 0, maximum: 100 },
          ai_takeover_score: { type: "integer", minimum: 0, maximum: 100 },
          why_fit: { type: "string" },
          next_step: { type: "string" }
        }
      }
    },
    courses: {
      type: "array",
      minItems: 3,
      maxItems: 4,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "provider", "reason"],
        properties: {
          name: { type: "string" },
          provider: { type: "string" },
          reason: { type: "string" }
        }
      }
    },
    insights: {
      type: "object",
      additionalProperties: false,
      required: ["sector_focus", "top_strength", "biggest_gap", "best_next_move"],
      properties: {
        sector_focus: { type: "string" },
        top_strength: { type: "string" },
        biggest_gap: { type: "string" },
        best_next_move: { type: "string" }
      }
    }
  }
};

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host || "127.0.0.1"}`);

    if (request.method === "POST" && url.pathname === "/api/analyze") {
      await handleAnalyze(request, response);
      return;
    }

    if (request.method === "GET") {
      await serveStaticFile(url.pathname, response);
      return;
    }

    sendJson(response, 405, { error: "Method not allowed." });
  } catch (error) {
    console.error(error);
    sendJson(response, 500, { error: "Unexpected server error." });
  }
});

server.listen(PORT, () => {
  console.log(`Career Clarity server running at http://127.0.0.1:${PORT}`);
  if (!OPENAI_API_KEY) {
    console.log("OPENAI_API_KEY not set. Using local fallback analysis mode.");
  } else {
    console.log(`OpenAI mode enabled with model ${OPENAI_MODEL}.`);
  }
});

function loadEnvFile(filePath) {
  try {
    const raw = require("node:fs").readFileSync(filePath, "utf8");
    return raw.split(/\r?\n/).reduce((env, line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) {
        return env;
      }

      const separatorIndex = trimmed.indexOf("=");
      if (separatorIndex === -1) {
        return env;
      }

      const key = trimmed.slice(0, separatorIndex).trim();
      const value = trimmed.slice(separatorIndex + 1).trim().replace(/^['"]|['"]$/g, "");
      if (key) {
        env[key] = value;
      }

      return env;
    }, {});
  } catch (error) {
    return {};
  }
}

async function serveStaticFile(pathname, response) {
  const normalizedPath = pathname === "/" ? "/index.html" : pathname;
  const filePath = safeResolve(normalizedPath);

  if (!filePath) {
    sendText(response, 404, "Not found.");
    return;
  }

  try {
    const fileContents = await fs.readFile(filePath);
    const extension = path.extname(filePath).toLowerCase();
    response.writeHead(200, {
      "Content-Type": MIME_TYPES[extension] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    response.end(fileContents);
  } catch (error) {
    sendText(response, 404, "Not found.");
  }
}

function safeResolve(pathname) {
  const decoded = decodeURIComponent(pathname);
  const safePath = path.normalize(decoded).replace(/^(\.\.[/\\])+/, "");
  const resolved = path.resolve(SITE_ROOT, `.${safePath}`);

  if (!resolved.startsWith(SITE_ROOT)) {
    return null;
  }

  return resolved;
}

async function handleAnalyze(request, response) {
  const payload = await readJsonBody(request);
  const prompt = typeof payload?.prompt === "string" ? payload.prompt.trim() : "";

  if (!prompt) {
    sendJson(response, 400, { error: "Prompt is required." });
    return;
  }

  try {
    const analysis = OPENAI_API_KEY
      ? await analyzeWithOpenAI(prompt)
      : buildFallbackAnalysis(prompt);

    sendJson(response, 200, analysis);
  } catch (error) {
    console.error("Analysis generation failed:", error);
    const fallback = buildFallbackAnalysis(prompt);
    fallback.meta = {
      mode: "fallback",
      model: "local-sector-engine",
      warning: "OpenAI request failed, so fallback mode was used."
    };
    sendJson(response, 200, fallback);
  }
}

async function analyzeWithOpenAI(prompt) {
  const systemPrompt = [
    "You are Career Clarity, an AI career analyst for young adults in Singapore aged 20-35.",
    "Read the user's prompt carefully and tailor everything to the sector they mention.",
    "If the prompt is about IT, cybersecurity, software, cloud, or data, keep the results strongly technical.",
    "If the prompt is about finance, banking, accounting, accountancy, audit, or investments, keep the results strongly sector-specific and do not drift into tech unless the user explicitly mentions it.",
    "Do the same for marketing, business, operations, design, healthcare, education, and other sectors when relevant.",
    "Make every score feel realistic and internally consistent.",
    "Higher ai_takeover_score means the role or skill area is more exposed to automation pressure.",
    "Higher fit_score means the user is better aligned to pursue that direction now.",
    "Use concise, practical wording. Avoid hype. Keep roles relevant to early-career users.",
    "Suggest concrete courses, certificates, or learning tracks that match the user's sector and current gaps."
  ].join(" ");

  const openAiResponse = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      input: [
        { role: "system", content: systemPrompt },
        { role: "user", content: prompt }
      ],
      text: {
        format: {
          type: "json_schema",
          name: "career_clarity_analysis",
          strict: true,
          schema: ANALYSIS_SCHEMA
        }
      }
    })
  });

  if (!openAiResponse.ok) {
    const errorText = await openAiResponse.text();
    throw new Error(`OpenAI API error ${openAiResponse.status}: ${errorText}`);
  }

  const raw = await openAiResponse.json();
  const text = extractResponseText(raw);

  if (!text) {
    throw new Error("OpenAI returned no output text.");
  }

  const parsed = parseStructuredJson(text);
  parsed.meta = {
    mode: "openai",
    model: OPENAI_MODEL
  };
  return parsed;
}

function extractResponseText(response) {
  if (typeof response?.output_text === "string" && response.output_text.trim()) {
    return response.output_text.trim();
  }

  const collected = [];
  for (const item of response?.output || []) {
    if (item?.type !== "message") {
      continue;
    }

    for (const content of item.content || []) {
      if ((content?.type === "output_text" || content?.type === "text") && typeof content.text === "string") {
        collected.push(content.text);
      }
    }
  }

  return collected.join("\n").trim();
}

function parseStructuredJson(text) {
  try {
    return JSON.parse(text);
  } catch (error) {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");

    if (start !== -1 && end !== -1 && end > start) {
      return JSON.parse(text.slice(start, end + 1));
    }

    throw error;
  }
}

async function readJsonBody(request) {
  const chunks = [];

  for await (const chunk of request) {
    chunks.push(chunk);
  }

  const body = Buffer.concat(chunks).toString("utf8");
  return body ? JSON.parse(body) : {};
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(payload));
}

function sendText(response, statusCode, text) {
  response.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(text);
}

function buildFallbackAnalysis(prompt) {
  const sector = detectSector(prompt);
  const stage = detectStage(prompt);
  const profile = SECTOR_PROFILES[sector] || SECTOR_PROFILES.general;

  return {
    persona_title: profile.personaTitle(stage),
    summary: profile.summary(stage),
    radar_axes: profile.axes.map((axis) => ({
      label: axis.label,
      fit_score: adjustFit(axis.fit, prompt, sector),
      ai_takeover_score: adjustRisk(axis.risk, prompt, sector)
    })),
    jobs: profile.jobs.map((job) => ({
      title: stage === "student" ? job.entryTitle : job.title,
      field: job.field,
      fit_score: adjustFit(job.fit, prompt, sector),
      ai_takeover_score: adjustRisk(job.risk, prompt, sector),
      why_fit: stage === "student" ? job.studentWhy : job.why,
      next_step: stage === "student" ? job.studentStep : job.nextStep
    })),
    courses: profile.courses.map((course) => ({
      name: course.name,
      provider: course.provider,
      reason: stage === "student" ? course.studentReason : course.reason
    })),
    insights: {
      sector_focus: profile.sectorFocus,
      top_strength: profile.topStrength,
      biggest_gap: stage === "student" ? profile.studentGap : profile.gap,
      best_next_move: stage === "student" ? profile.studentMove : profile.bestMove
    },
    meta: {
      mode: "fallback",
      model: "local-sector-engine"
    }
  };
}

function detectSector(prompt) {
  const text = prompt.toLowerCase();

  if (containsAny(text, SECTOR_KEYWORDS.accounting)) {
    return "accounting";
  }

  if (containsAny(text, SECTOR_KEYWORDS.finance)) {
    return "finance";
  }

  if (containsAny(text, SECTOR_KEYWORDS.it)) {
    return "it";
  }

  if (containsAny(text, SECTOR_KEYWORDS.marketing)) {
    return "marketing";
  }

  if (containsAny(text, SECTOR_KEYWORDS.business)) {
    return "business";
  }

  if (containsAny(text, SECTOR_KEYWORDS.data)) {
    return "data";
  }

  return "general";
}

function detectStage(prompt) {
  const text = prompt.toLowerCase();
  return containsAny(text, ["student", "undergraduate", "fresh graduate", "no experience", "0 experience", "internship"]) ? "student" : "early-career";
}

function adjustFit(base, prompt, sector) {
  const text = prompt.toLowerCase();
  let value = base;

  if (containsAny(text, ["student", "no experience", "0 experience"])) {
    value -= 6;
  }

  if (sector === "it" && containsAny(text, ["cyber", "security", "cloud", "python"])) {
    value += 6;
  }

  if (sector === "finance" && containsAny(text, ["analysis", "excel", "valuation", "numbers", "markets"])) {
    value += 5;
  }

  if (sector === "accounting" && containsAny(text, ["excel", "audit", "tax", "reporting", "reconciliation", "ledger"])) {
    value += 5;
  }

  if (sector === "marketing" && containsAny(text, ["campaign", "content", "brand", "storytelling"])) {
    value += 5;
  }

  if (sector === "business" && containsAny(text, ["workflow", "operations", "process", "stakeholder"])) {
    value += 5;
  }

  if (containsAny(text, ["interested", "want", "goal", "career"])) {
    value += 2;
  }

  return clamp(value, 28, 95);
}

function adjustRisk(base, prompt, sector) {
  const text = prompt.toLowerCase();
  let value = base;

  if (sector === "it" && containsAny(text, ["cyber", "governance", "security"])) {
    value -= 6;
  }

  if (sector === "finance" && containsAny(text, ["reporting", "reconciliation", "bookkeeping"])) {
    value += 6;
  }

  if (sector === "accounting" && containsAny(text, ["bookkeeping", "accounts payable", "accounts receivable", "reconciliation", "data entry"])) {
    value += 6;
  }

  if (sector === "accounting" && containsAny(text, ["audit", "tax", "compliance", "controls"])) {
    value -= 4;
  }

  if (sector === "marketing" && containsAny(text, ["content", "copywriting"])) {
    value += 6;
  }

  if (sector === "business" && containsAny(text, ["admin", "manual", "coordination"])) {
    value += 5;
  }

  return clamp(value, 20, 92);
}

function containsAny(text, keywords) {
  return keywords.some((keyword) => matchesKeyword(text, keyword));
}

function matchesKeyword(text, keyword) {
  const pattern = keyword
    .toLowerCase()
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\s+/g, "\\s+");

  return new RegExp(`\\b${pattern}\\b`, "i").test(text);
}

function clamp(value, min, max) {
  return Math.min(Math.max(Math.round(value), min), max);
}

const SECTOR_PROFILES = {
  it: {
    sectorFocus: "IT / Cybersecurity",
    topStrength: "Technical pathways with lower automation risk stay strongest in security, cloud, and governance-heavy work.",
    gap: "The profile needs proof of hands-on practice to stand out in a technical hiring market.",
    studentGap: "The biggest gap is practical project evidence and internship-style experience.",
    bestMove: "Target one technical lane, then add a project or certification that makes the profile easier to trust.",
    studentMove: "Build one visible cybersecurity or cloud project and pair it with an entry-level certification.",
    personaTitle: (stage) => stage === "student" ? "IT student outlook" : "IT career outlook",
    summary: (stage) =>
      stage === "student"
        ? "This prompt points toward technical roles where structured thinking, security awareness, and systems knowledge remain valuable even as AI automates simpler tasks."
        : "This profile is best positioned for technical roles where judgment, infrastructure context, and security responsibilities keep human oversight important.",
    axes: [
      { label: "Security", fit: 82, risk: 28 },
      { label: "Cloud", fit: 76, risk: 34 },
      { label: "Automation", fit: 69, risk: 55 },
      { label: "Support", fit: 58, risk: 67 },
      { label: "Compliance", fit: 72, risk: 24 },
      { label: "Growth", fit: 81, risk: 31 }
    ],
    jobs: [
      {
        title: "Cybersecurity Analyst",
        entryTitle: "Junior Cybersecurity Analyst",
        field: "IT / Security",
        fit: 84,
        risk: 29,
        why: "Strong fit for someone leaning toward security, structured problem-solving, and technical environments.",
        studentWhy: "Good entry path for an IT student because it rewards strong fundamentals, labs, and certifications even before deep work experience.",
        nextStep: "Build a small SOC-style portfolio, practice threat analysis, and target internships or analyst trainee roles.",
        studentStep: "Complete one security lab project and add a certification like Security+ or Google Cybersecurity."
      },
      {
        title: "Cloud Support Engineer",
        entryTitle: "Associate Cloud Support Engineer",
        field: "IT / Cloud",
        fit: 78,
        risk: 36,
        why: "Useful role for turning IT fundamentals into a scalable path with strong long-term demand.",
        studentWhy: "A practical bridge role for an IT student because cloud support rewards troubleshooting and platform knowledge.",
        nextStep: "Focus on AWS or Azure foundations and document one deployment project.",
        studentStep: "Earn a cloud fundamentals certificate and publish one simple deployment case study."
      },
      {
        title: "GRC Analyst",
        entryTitle: "Associate GRC Analyst",
        field: "IT / Risk",
        fit: 73,
        risk: 23,
        why: "Strong option when the profile is detail-oriented and wants a role less exposed to pure automation.",
        studentWhy: "This is a solid path for students who are strong in policy, documentation, and audit-minded work.",
        nextStep: "Learn basic security frameworks and map one company-style control review exercise.",
        studentStep: "Study security governance frameworks and create one mini audit or controls portfolio example."
      },
      {
        title: "SOC Operations Analyst",
        entryTitle: "SOC Trainee Analyst",
        field: "IT / Operations",
        fit: 75,
        risk: 38,
        why: "A good fit if the user wants real-time technical work and a direct entry into cybersecurity operations.",
        studentWhy: "This keeps the profile close to core security tools and employer-relevant workflows.",
        nextStep: "Practice SIEM tools, logging basics, and incident triage scenarios.",
        studentStep: "Use free blue-team labs to simulate triage and show evidence of hands-on readiness."
      }
    ],
    courses: [
      {
        name: "Google Cybersecurity Certificate",
        provider: "Google / Coursera",
        reason: "Builds practical entry-level security vocabulary and workflows employers expect.",
        studentReason: "Good starting credential for an IT student with limited experience who needs a clear first proof point."
      },
      {
        name: "AWS Certified Cloud Practitioner",
        provider: "AWS",
        reason: "Helps position the profile for cloud-facing support and infrastructure roles.",
        studentReason: "A fast way to show cloud awareness while still in school."
      },
      {
        name: "CompTIA Security+",
        provider: "CompTIA",
        reason: "Widely recognized baseline certification for early cybersecurity roles.",
        studentReason: "Useful when a student needs a stronger signal for internships or junior analyst roles."
      }
    ]
  },
  accounting: {
    sectorFocus: "Accounting / Audit",
    topStrength: "Accounting roles stay stronger when they involve audit judgment, controls, tax interpretation, and stakeholder trust instead of repetitive ledger work.",
    gap: "The profile needs stronger proof of accounting tools, reporting accuracy, and workflow familiarity.",
    studentGap: "The biggest gap is practical exposure to accounting workflows, audit evidence, or employer-ready spreadsheet work.",
    bestMove: "Aim for audit, tax, reporting, and accounting systems pathways rather than purely repetitive bookkeeping work.",
    studentMove: "Build visible Excel, reporting, and accounting workflow proof through projects, certifications, or internships.",
    personaTitle: (stage) => stage === "student" ? "Accounting student outlook" : "Accounting career outlook",
    summary: (stage) =>
      stage === "student"
        ? "This prompt points toward accounting pathways where audit thinking, controls, and financial interpretation remain more durable than repetitive transaction work."
        : "The strongest accounting opportunities come from roles where compliance, interpretation, and judgment matter more than routine processing.",
    axes: [
      { label: "Audit", fit: 82, risk: 24 },
      { label: "Tax", fit: 74, risk: 34 },
      { label: "Reporting", fit: 72, risk: 62 },
      { label: "Controls", fit: 79, risk: 26 },
      { label: "Systems", fit: 68, risk: 48 },
      { label: "Advisory", fit: 70, risk: 31 }
    ],
    jobs: [
      {
        title: "Audit Associate",
        entryTitle: "Audit Associate",
        field: "Accounting / Audit",
        fit: 83,
        risk: 22,
        why: "A strong fit for someone in accountancy because audit work still depends on judgment, evidence review, and control awareness.",
        studentWhy: "Good entry role for an accountancy student because firms hire for fundamentals, accuracy, and willingness to learn structured workflows.",
        nextStep: "Strengthen financial statement knowledge, audit procedures, and spreadsheet working papers.",
        studentStep: "Practice audit-style casework and build one clean spreadsheet or financial statement review sample."
      },
      {
        title: "Tax Associate",
        entryTitle: "Tax Associate",
        field: "Accounting / Tax",
        fit: 77,
        risk: 33,
        why: "Tax stays relatively resilient because rules, interpretation, and client-specific judgment still matter.",
        studentWhy: "Useful path for students who are detail-oriented and comfortable learning structured regulations.",
        nextStep: "Build stronger knowledge of tax workflows, documentation, and advisory basics.",
        studentStep: "Study core tax concepts and create one mini case around tax treatment or compliance logic."
      },
      {
        title: "Management Accounting Analyst",
        entryTitle: "Junior Management Accounting Analyst",
        field: "Accounting / Reporting",
        fit: 74,
        risk: 41,
        why: "A good fit when the user wants accounting work that supports decisions, budgeting, and internal reporting.",
        studentWhy: "This path becomes stronger when a student can show Excel skill and understanding of management reporting.",
        nextStep: "Practice budgeting, variance analysis, and management reporting structures.",
        studentStep: "Build one management-reporting style project with simple budgeting or variance analysis."
      },
      {
        title: "Accounting Operations Associate",
        entryTitle: "Accounting Operations Associate",
        field: "Accounting / Operations",
        fit: 68,
        risk: 73,
        why: "A realistic entry point, but transaction-heavy accounting operations are more exposed to automation pressure.",
        studentWhy: "Still possible as a first step, though it is safer if treated as a bridge into audit, reporting, or systems-focused work.",
        nextStep: "Use it to gain experience, then move toward audit, reporting, controls, or accounting systems work.",
        studentStep: "If you start here, keep building Excel, reporting, and analysis skill so you can progress quickly."
      }
    ],
    courses: [
      {
        name: "ACCA Foundations in Accountancy",
        provider: "ACCA",
        reason: "Builds recognized accounting structure and credibility for early-career accounting paths.",
        studentReason: "A strong signal for accountancy students who want employer-recognized proof."
      },
      {
        name: "Excel for Accounting and Financial Analysis",
        provider: "CFI, Coursera, or similar",
        reason: "Strengthens the spreadsheet accuracy and reporting skill employers expect.",
        studentReason: "Helpful when a student needs more practical proof beyond coursework."
      },
      {
        name: "Data Analytics for Accounting",
        provider: "Coursera, edX, or similar",
        reason: "Adds a future-facing layer to accounting work as firms adopt more automated tools.",
        studentReason: "Useful for standing out from other accountancy students with a more modern skill mix."
      },
      {
        name: "Xero Advisor or QuickBooks Certification",
        provider: "Xero or Intuit",
        reason: "Shows familiarity with common accounting systems used in real workflows.",
        studentReason: "A practical way to connect classroom knowledge with actual accounting tooling."
      }
    ]
  },
  finance: {
    sectorFocus: "Finance / Banking",
    topStrength: "Finance roles that combine analysis, regulation, and stakeholder judgment hold up better than repetitive reporting work.",
    gap: "The profile needs stronger proof of applied finance tools or domain projects to stand out.",
    studentGap: "The biggest gap is converting academic finance knowledge into employer-facing evidence.",
    bestMove: "Aim for analytical finance roles rather than routine back-office work that is more exposed to automation.",
    studentMove: "Build a finance case portfolio and strengthen Excel, valuation, or financial analysis credibility.",
    personaTitle: (stage) => stage === "student" ? "Finance student outlook" : "Finance career outlook",
    summary: (stage) =>
      stage === "student"
        ? "This profile fits finance pathways where analysis, compliance, and client judgment matter more than repetitive reporting tasks."
        : "The strongest opportunities sit in finance roles where interpretation, stakeholder trust, and regulated workflows keep human oversight important.",
    axes: [
      { label: "Analysis", fit: 81, risk: 42 },
      { label: "Advisory", fit: 72, risk: 26 },
      { label: "Reporting", fit: 61, risk: 74 },
      { label: "Risk", fit: 76, risk: 31 },
      { label: "Compliance", fit: 79, risk: 24 },
      { label: "Markets", fit: 70, risk: 44 }
    ],
    jobs: [
      {
        title: "Financial Analyst",
        entryTitle: "Junior Financial Analyst",
        field: "Finance / Analysis",
        fit: 83,
        risk: 41,
        why: "A strong fit when the user has solid numerical thinking and wants a role that still values interpretation.",
        studentWhy: "Good target for finance students because it rewards Excel, modelling, and business interpretation.",
        nextStep: "Build one valuation or budgeting project and sharpen Excel-based analysis.",
        studentStep: "Create a finance case study and show one clean spreadsheet analysis or forecasting sample."
      },
      {
        title: "Risk Analyst",
        entryTitle: "Graduate Risk Analyst",
        field: "Finance / Risk",
        fit: 80,
        risk: 29,
        why: "Risk roles stay relevant because regulation, judgment, and controls are harder to automate fully.",
        studentWhy: "A strong path for finance students who are analytical and detail-oriented.",
        nextStep: "Strengthen risk frameworks, controls language, and scenario assessment skills.",
        studentStep: "Learn core risk concepts and map one mini case around credit, market, or operational risk."
      },
      {
        title: "Compliance Analyst",
        entryTitle: "Associate Compliance Analyst",
        field: "Finance / Compliance",
        fit: 77,
        risk: 24,
        why: "Lower automation exposure makes this attractive for candidates who want finance with durable demand.",
        studentWhy: "This is useful for students who prefer regulated work over sales-heavy finance roles.",
        nextStep: "Understand MAS-relevant controls, KYC, and compliance reporting basics.",
        studentStep: "Study regulatory workflows and build familiarity with AML, KYC, and reporting processes."
      },
      {
        title: "Investment Operations Analyst",
        entryTitle: "Investment Operations Associate",
        field: "Finance / Operations",
        fit: 70,
        risk: 57,
        why: "A viable route into the sector, but parts of the work are more exposed to automation pressure.",
        studentWhy: "Still a realistic starting point, though the user should keep building toward more analytical finance work.",
        nextStep: "Use it as an entry point while layering stronger analysis and stakeholder-facing skills.",
        studentStep: "Treat this as a stepping-stone role and keep building analytical projects for future mobility."
      }
    ],
    courses: [
      {
        name: "Financial Markets",
        provider: "Yale / Coursera",
        reason: "Builds stronger market intuition and finance language for analytical roles.",
        studentReason: "Useful for students who want a stronger base before interviews or internships."
      },
      {
        name: "Bloomberg Market Concepts",
        provider: "Bloomberg",
        reason: "Recognized finance credential that improves credibility for markets and research pathways.",
        studentReason: "A practical signal for finance students seeking internships or analyst roles."
      },
      {
        name: "Financial Analysis in Excel",
        provider: "CFI or similar",
        reason: "Turns academic finance knowledge into more employer-ready modelling skill.",
        studentReason: "Good way to move from theory to visible analysis capability."
      }
    ]
  },
  marketing: {
    sectorFocus: "Marketing / Creative",
    topStrength: "Creative strategy, audience understanding, and measured experimentation remain more durable than pure content production.",
    gap: "The profile needs a stronger analytics and performance layer to stay resilient as AI content tools improve.",
    studentGap: "The biggest gap is proving strategic and analytical value beyond basic content creation.",
    bestMove: "Aim for hybrid roles that blend storytelling with measurement, testing, and product context.",
    studentMove: "Build campaign-style portfolio pieces with metrics, not just visuals or captions.",
    personaTitle: (stage) => stage === "student" ? "Marketing student outlook" : "Marketing career outlook",
    summary: (stage) =>
      stage === "student"
        ? "This profile should lean toward marketing roles where human taste, audience strategy, and analytics work together."
        : "The strongest opportunities come from creative roles that combine messaging, experimentation, and business understanding.",
    axes: [
      { label: "Strategy", fit: 79, risk: 28 },
      { label: "Content", fit: 73, risk: 81 },
      { label: "Analytics", fit: 68, risk: 46 },
      { label: "Brand", fit: 76, risk: 38 },
      { label: "Growth", fit: 74, risk: 42 },
      { label: "Research", fit: 69, risk: 30 }
    ],
    jobs: [
      {
        title: "Growth Marketing Analyst",
        entryTitle: "Junior Growth Marketing Analyst",
        field: "Marketing / Growth",
        fit: 82,
        risk: 43,
        why: "A strong option because it combines creative work with testing and measurement.",
        studentWhy: "Good fit for students who want marketing roles that stay relevant with stronger analytics.",
        nextStep: "Build one campaign case with metrics, targeting logic, and experimentation.",
        studentStep: "Create a portfolio project showing one campaign idea, target audience, and expected KPI logic."
      },
      {
        title: "Product Marketing Associate",
        entryTitle: "Associate Product Marketing",
        field: "Marketing / Product",
        fit: 78,
        risk: 31,
        why: "This role stays stronger because positioning and messaging still depend on market judgment.",
        studentWhy: "Great for students who like communication but want a more strategic edge than pure social content.",
        nextStep: "Practice positioning, competitor mapping, and audience insight synthesis.",
        studentStep: "Build one mock positioning document for a product and show how you would launch it."
      },
      {
        title: "UX Research Coordinator",
        entryTitle: "Junior UX Research Coordinator",
        field: "Research / Design",
        fit: 73,
        risk: 27,
        why: "A smart path when the profile is curious about people, behavior, and user decision-making.",
        studentWhy: "This is a more defensible lane because user research and synthesis are not just prompt-writing tasks.",
        nextStep: "Learn interviews, synthesis, and simple usability research methods.",
        studentStep: "Run a small user interview project and turn it into a case study."
      },
      {
        title: "Content Strategist",
        entryTitle: "Content Strategy Associate",
        field: "Marketing / Content",
        fit: 69,
        risk: 77,
        why: "Relevant, but increasingly exposed unless paired with stronger strategy and analytics skill.",
        studentWhy: "Reasonable starting point, but it is safer when treated as part of a broader hybrid skill set.",
        nextStep: "Add SEO, analytics, and audience research rather than relying on content output alone.",
        studentStep: "Pair content portfolio work with performance analysis and audience segmentation."
      }
    ],
    courses: [
      {
        name: "Google Analytics Certification",
        provider: "Google",
        reason: "Builds the measurement side of marketing that makes the profile more resilient.",
        studentReason: "Helps students show employer-ready performance literacy."
      },
      {
        name: "Product Marketing Essentials",
        provider: "Product Marketing Alliance or similar",
        reason: "Strengthens messaging, market context, and strategic communication.",
        studentReason: "Useful for moving beyond generic content creation."
      },
      {
        name: "UX Research Foundations",
        provider: "Google or IDEO U",
        reason: "Adds a stronger human-centered edge that AI tools do not replace on their own.",
        studentReason: "Helps students build a more durable creative-research profile."
      }
    ]
  },
  business: {
    sectorFocus: "Business / Operations",
    topStrength: "Roles that improve systems, coordinate stakeholders, and shape decisions remain stronger than repetitive admin-heavy work.",
    gap: "The profile needs stronger analytical proof and automation literacy to move into higher-value ops work.",
    studentGap: "The biggest gap is turning general business interest into a clear specialty with visible proof.",
    bestMove: "Aim for process improvement and product-adjacent operations, not only routine coordination tasks.",
    studentMove: "Build one workflow redesign or process analysis case study and pair it with practical tooling.",
    personaTitle: (stage) => stage === "student" ? "Business student outlook" : "Business career outlook",
    summary: (stage) =>
      stage === "student"
        ? "This profile is strongest in business roles where structure, execution, and process thinking matter more than repetitive admin work."
        : "The best opportunities come from operations and product-adjacent roles that combine judgment, systems thinking, and execution.",
    axes: [
      { label: "Processes", fit: 80, risk: 44 },
      { label: "Ops", fit: 77, risk: 59 },
      { label: "Strategy", fit: 71, risk: 29 },
      { label: "Delivery", fit: 74, risk: 38 },
      { label: "Automation", fit: 66, risk: 63 },
      { label: "Stakeholders", fit: 78, risk: 23 }
    ],
    jobs: [
      {
        title: "Product Operations Analyst",
        entryTitle: "Associate Product Operations Analyst",
        field: "Business / Product Ops",
        fit: 81,
        risk: 36,
        why: "Strong fit because it rewards process thinking, execution, and cross-functional coordination.",
        studentWhy: "A clear path for business students who like systems and want stronger long-term mobility.",
        nextStep: "Build one workflow improvement case and get comfortable with dashboards or no-code automation.",
        studentStep: "Document one process redesign idea and show how it improves speed or quality."
      },
      {
        title: "Business Analyst",
        entryTitle: "Junior Business Analyst",
        field: "Business / Analysis",
        fit: 78,
        risk: 41,
        why: "Good path for people who like problem-solving, requirements, and business process clarity.",
        studentWhy: "This role helps a student convert general business knowledge into a more defined analytical lane.",
        nextStep: "Strengthen business process mapping and stakeholder requirement gathering.",
        studentStep: "Create one mini business analysis case with user pain points and solution options."
      },
      {
        title: "Operations Excellence Analyst",
        entryTitle: "Operations Analyst",
        field: "Business / Operations",
        fit: 74,
        risk: 55,
        why: "Useful if the user likes systems improvement, but the safest version of this path includes analytics and automation literacy.",
        studentWhy: "Still a practical entry route, though it should be paired with process improvement or data skills.",
        nextStep: "Build stronger process improvement and reporting capability to avoid routine-only work.",
        studentStep: "Use spreadsheets or dashboards to show operational insight, not just coordination ability."
      },
      {
        title: "Project Coordinator",
        entryTitle: "Project Coordinator",
        field: "Business / Delivery",
        fit: 69,
        risk: 58,
        why: "A realistic starting point, but parts of the role are more exposed when the work stays purely administrative.",
        studentWhy: "Good stepping stone if the user quickly develops stronger stakeholder, product, or process value.",
        nextStep: "Use it as a bridge role while building process, reporting, and decision-support strengths.",
        studentStep: "Target coordinator roles only if you are also building toward analyst or ops-improvement work."
      }
    ],
    courses: [
      {
        name: "Business Analysis Fundamentals",
        provider: "IIBA or similar",
        reason: "Builds stronger structure around requirements, process thinking, and business problem-solving.",
        studentReason: "Useful for students who need a clearer analyst identity."
      },
      {
        name: "Lean Six Sigma Yellow Belt",
        provider: "Various providers",
        reason: "Helps turn general operations interest into process improvement credibility.",
        studentReason: "A practical signal for business students interested in workflow improvement."
      },
      {
        name: "No-Code Automation Foundations",
        provider: "Airtable, Zapier, or Notion Academy",
        reason: "Makes an ops-focused profile more future-ready as routine coordination gets automated.",
        studentReason: "Good way to show modern process and automation thinking early."
      }
    ]
  },
  data: {
    sectorFocus: "Data / Analytics",
    topStrength: "Analytical roles remain strong when they combine technical literacy with business interpretation.",
    gap: "The profile needs stronger evidence of problem framing and stakeholder-ready communication.",
    studentGap: "The biggest gap is translating technical coursework into business-facing analysis examples.",
    bestMove: "Target analytics roles that emphasize interpretation and decision support, not only reporting.",
    studentMove: "Build one portfolio dashboard or analysis project tied to a real business question.",
    personaTitle: (stage) => stage === "student" ? "Data student outlook" : "Data career outlook",
    summary: (stage) =>
      stage === "student"
        ? "This profile is strongest in analytics paths where data skills support decisions, not just reporting output."
        : "The best opportunities come from roles that combine SQL, dashboards, and business context rather than repetitive reporting alone.",
    axes: [
      { label: "SQL", fit: 82, risk: 33 },
      { label: "Insights", fit: 79, risk: 28 },
      { label: "Reporting", fit: 64, risk: 68 },
      { label: "Decision", fit: 76, risk: 32 },
      { label: "Automation", fit: 72, risk: 48 },
      { label: "Storytelling", fit: 69, risk: 24 }
    ],
    jobs: [
      {
        title: "Data Analyst",
        entryTitle: "Junior Data Analyst",
        field: "Data / Analytics",
        fit: 84,
        risk: 39,
        why: "Best fit when the profile likes numbers, dashboards, and turning patterns into decisions.",
        studentWhy: "A strong first role if the student can show SQL, dashboards, and a business-minded portfolio.",
        nextStep: "Create one dashboard project with a clear business question, not just charts.",
        studentStep: "Build a portfolio dashboard that answers a practical decision-making problem."
      },
      {
        title: "Business Intelligence Associate",
        entryTitle: "BI Graduate Associate",
        field: "Data / BI",
        fit: 79,
        risk: 43,
        why: "Good fit for analytical users who enjoy turning data into recurring business insight.",
        studentWhy: "Useful for students who want a more business-facing direction than pure technical data work.",
        nextStep: "Practice dashboard design, stakeholder framing, and clean KPI thinking.",
        studentStep: "Develop one KPI dashboard and explain what decisions it should influence."
      },
      {
        title: "Analytics Translator",
        entryTitle: "Analytics Coordinator",
        field: "Data / Business",
        fit: 73,
        risk: 28,
        why: "Promising path when the user can bridge data work and business communication.",
        studentWhy: "This helps students stand out by pairing technical work with communication skill.",
        nextStep: "Strengthen presentation and recommendation-writing, not only technical outputs.",
        studentStep: "Practice presenting analysis findings clearly to a non-technical audience."
      },
      {
        title: "Reporting Analyst",
        entryTitle: "Reporting Analyst",
        field: "Data / Reporting",
        fit: 68,
        risk: 69,
        why: "Realistic entry route, but higher automation pressure makes it better as a stepping stone than a final target.",
        studentWhy: "Treat this as a short-term route while building deeper analytics and storytelling capability.",
        nextStep: "Move quickly from recurring reports into insight, automation, or decision-support work.",
        studentStep: "Avoid stopping at reporting alone; keep adding SQL, Python, and recommendation-writing."
      }
    ],
    courses: [
      {
        name: "Google Data Analytics Certificate",
        provider: "Google / Coursera",
        reason: "Builds a practical analytics baseline with recognizable tooling and workflows.",
        studentReason: "A strong starter credential for students who need portfolio direction."
      },
      {
        name: "SQL for Data Analysis",
        provider: "Mode, Coursera, or DataCamp",
        reason: "Strengthens one of the most employable analytics skills.",
        studentReason: "Useful when the student needs a stronger technical proof point quickly."
      },
      {
        name: "Power BI or Tableau Foundations",
        provider: "Microsoft, Tableau, or Coursera",
        reason: "Helps convert analysis into employer-ready dashboards and communication.",
        studentReason: "Good for students building visible portfolio work."
      }
    ]
  },
  general: {
    sectorFocus: "General career clarity",
    topStrength: "The prompt has enough direction to suggest a few lanes, but the results will sharpen with more sector detail.",
    gap: "The biggest gap is sector specificity and practical proof of skill.",
    studentGap: "The profile needs a clearer target lane and one visible project or certification.",
    bestMove: "State the preferred sector, type of work, and strongest skills to get a tighter analysis.",
    studentMove: "Pick one role family and build one project or certificate that makes the direction more concrete.",
    personaTitle: (stage) => stage === "student" ? "Student career outlook" : "Career outlook",
    summary: () =>
      "The prompt is still broad, so the safest next step is to choose a clearer industry direction and build evidence in that one lane first.",
    axes: [
      { label: "Interest", fit: 74, risk: 38 },
      { label: "Skills", fit: 62, risk: 44 },
      { label: "Growth", fit: 70, risk: 36 },
      { label: "Automation", fit: 58, risk: 61 },
      { label: "Communication", fit: 68, risk: 25 },
      { label: "Flexibility", fit: 72, risk: 34 }
    ],
    jobs: [
      {
        title: "Business Analyst",
        entryTitle: "Junior Business Analyst",
        field: "General / Analysis",
        fit: 74,
        risk: 41,
        why: "A versatile path for users who have some structure, problem-solving interest, and business curiosity.",
        studentWhy: "A practical starting option while the student narrows a more specific sector direction.",
        nextStep: "Build one problem-solving case study tied to a business process or product issue.",
        studentStep: "Create one mini case study showing how you would investigate and improve a problem."
      },
      {
        title: "Operations Analyst",
        entryTitle: "Operations Associate",
        field: "General / Ops",
        fit: 70,
        risk: 54,
        why: "Useful as an entry path, but it gets stronger when paired with analysis or automation skill.",
        studentWhy: "Good stepping-stone role if the student keeps building more specialized capability.",
        nextStep: "Add dashboarding, automation, or process improvement to increase long-term value.",
        studentStep: "Use coordinator or ops roles as a bridge, not the full long-term plan."
      },
      {
        title: "Customer Success Associate",
        entryTitle: "Customer Success Associate",
        field: "General / People",
        fit: 72,
        risk: 33,
        why: "Good fit when communication and human context matter more than purely repetitive tasks.",
        studentWhy: "A useful path when the student is stronger in communication and support than technical work.",
        nextStep: "Develop stakeholder communication and product understanding.",
        studentStep: "Build stronger communication and relationship examples for interviews."
      },
      {
        title: "Marketing Operations Assistant",
        entryTitle: "Marketing Operations Assistant",
        field: "General / Hybrid",
        fit: 68,
        risk: 49,
        why: "This can work as a hybrid role while the user narrows a clearer specialism.",
        studentWhy: "A decent bridge option when the profile is still broad but likes coordination plus some analytical work.",
        nextStep: "Use the role to move toward product, analytics, or growth-focused work.",
        studentStep: "Treat it as a bridge role and keep building a clearer career narrative."
      }
    ],
    courses: [
      {
        name: "Career Discovery and Skills Mapping",
        provider: "Coursera or LinkedIn Learning",
        reason: "Helps clarify which role family to target before investing too broadly.",
        studentReason: "Useful when the student needs more role clarity first."
      },
      {
        name: "Excel and Data Communication Foundations",
        provider: "Microsoft, Coursera, or similar",
        reason: "A broadly useful baseline for many early-career paths.",
        studentReason: "Strengthens employability while the direction becomes clearer."
      },
      {
        name: "Project and Stakeholder Communication Basics",
        provider: "Google or LinkedIn Learning",
        reason: "Builds versatile workplace skills that support many paths.",
        studentReason: "Helpful when the student needs practical, transferable job readiness."
      }
    ]
  }
};
