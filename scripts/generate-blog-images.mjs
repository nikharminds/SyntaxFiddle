/**
 * Blog featured-image generator.
 *
 * Renders the branded SVG diagrams for content/blog posts to WebP files
 * under public/blog/<slug>/ (1600×900). The site statically exports with no
 * image server, so figures are committed as optimized WebP — this script
 * regenerates them deterministically whenever a diagram changes.
 *
 *   npm run blog:images
 */
import { mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const W = 1600;
const H = 900;

const SANS = "-apple-system, Helvetica, Arial, sans-serif";
const MONO = "Menlo, Monaco, Courier New, monospace";

function chrome(title, subtitle) {
  return `
  <rect x="0" y="0" width="${W}" height="${H}" fill="#09090b"/>
  <rect x="0" y="0" width="${W}" height="10" fill="#10b981"/>
  <text x="72" y="100" font-family="${SANS}" font-size="46" font-weight="700" fill="#fafafa">${title}</text>
  <text x="72" y="144" font-family="${SANS}" font-size="25" fill="#a1a1aa">${subtitle}</text>
  <text x="72" y="${H - 46}" font-family="${SANS}" font-size="22" fill="#52525b">syntaxfiddle.com — 100% client-side dev utilities</text>`;
}

/* 1. Cron syntax — five labeled fields + step-value callout + macros panel */
function cronDiagram() {
  const fields = [
    { value: "*/5", name: "minute", range: "0–59", hot: true },
    { value: "*", name: "hour", range: "0–23" },
    { value: "*", name: "day of month", range: "1–31" },
    { value: "*", name: "month", range: "1–12" },
    { value: "*", name: "day of week", range: "0–7  Sun=0" },
  ];
  const boxes = fields
    .map((field, index) => {
      const x = 72 + index * 190;
      const border = field.hot ? "#10b981" : "#27272a";
      const fill = field.hot ? "#064e3b" : "#18181b";
      const valueColor = field.hot ? "#34d399" : "#e4e4e7";
      return `
  <rect x="${x}" y="220" width="150" height="100" rx="14" fill="${fill}" stroke="${border}" stroke-width="${field.hot ? 4 : 2}"/>
  <text x="${x + 75}" y="284" font-family="${MONO}" font-size="40" font-weight="700" fill="${valueColor}" text-anchor="middle">${field.value}</text>
  <text x="${x + 75}" y="360" font-family="${SANS}" font-size="24" font-weight="600" fill="#e4e4e7" text-anchor="middle">${field.name}</text>
  <text x="${x + 75}" y="388" font-family="${SANS}" font-size="20" fill="#71717a" text-anchor="middle">${field.range}</text>`;
    })
    .join("");

  const macros = [
    ["@yearly", "Jan 1, 00:00"],
    ["@monthly", "1st, 00:00"],
    ["@weekly", "Sun 00:00"],
    ["@daily", "00:00 daily"],
    ["@hourly", "top of hour"],
    ["@reboot", "on daemon start"],
  ]
    .map(
      ([macro, meaning], index) => `
  <text x="1090" y="${300 + index * 52}" font-family="${MONO}" font-size="25" font-weight="700" fill="#34d399">${macro}</text>
  <text x="1300" y="${300 + index * 52}" font-family="${SANS}" font-size="23" fill="#a1a1aa">${meaning}</text>`,
    )
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${chrome(
    "Cron Expression Syntax",
    "The five fields of a schedule expression, left to right",
  )}
  ${boxes}
  <text x="72" y="470" font-family="${SANS}" font-size="24" fill="#34d399">*/5 = every 5 minutes — a step modifier applied to the minute range</text>
  <text x="72" y="560" font-family="${SANS}" font-size="26" font-weight="600" fill="#e4e4e7">Special characters</text>
  <text x="72" y="606" font-family="${MONO}" font-size="25" fill="#a1a1aa"><tspan fill="#34d399">  *  </tspan>any value      <tspan fill="#34d399">,  </tspan>value list      <tspan fill="#34d399">-  </tspan>range      <tspan fill="#34d399">/  </tspan>step</text>
  <rect x="1060" y="210" width="468" height="360" rx="16" fill="#18181b" stroke="#27272a" stroke-width="2"/>
  <text x="1090" y="258" font-family="${SANS}" font-size="26" font-weight="600" fill="#e4e4e7">Shortcut macros</text>
  ${macros}
  </svg>`;
}

/* 2. cURL → fetch flag mapping */
function curlDiagram() {
  const rows = [
    ['-H "Auth: Bearer tok"', 'headers: { Auth: "Bearer tok" }'],
    ["-d '{\"name\": \"Ada\"}'", "body: JSON.stringify({ name: \"Ada\" })"],
    ["-X POST", 'method: "POST"'],
    ["-u user:pass", 'Authorization: "Basic " + btoa(...)'],
    ["--max-time 10", "AbortSignal.timeout(10_000)"],
  ];
  const rowSvg = rows
    .map(
      ([curl, fetchOption], index) => `
  <rect x="72" y="${210 + index * 104}" width="640" height="76" rx="12" fill="#18181b" stroke="#27272a" stroke-width="2"/>
  <text x="96" y="${258 + index * 104}" font-family="${MONO}" font-size="24" fill="#34d399">${curl}</text>
  <text x="762" y="${258 + index * 104}" font-family="${SANS}" font-size="30" fill="#10b981">→</text>
  <rect x="820" y="${210 + index * 104}" width="708" height="76" rx="12" fill="#18181b" stroke="#27272a" stroke-width="2"/>
  <text x="844" y="${258 + index * 104}" font-family="${MONO}" font-size="24" fill="#e4e4e7">${fetchOption}</text>`,
    )
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${chrome(
    "cURL → fetch() Mapping",
    "Every common cURL flag has a direct JavaScript fetch() equivalent",
  )}
  ${rowSvg}
  </svg>`;
}

/* 3. CSV row → escaped SQL INSERT */
function csvDiagram() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${chrome(
    "CSV Row → SQL INSERT",
    "Escaping, quoting, and batching during conversion",
  )}
  <rect x="72" y="190" width="1456" height="150" rx="16" fill="#18181b" stroke="#27272a" stroke-width="2"/>
  <text x="100" y="252" font-family="${MONO}" font-size="26" fill="#71717a">id,name,hire_date,salary</text>
  <text x="100" y="300" font-family="${MONO}" font-size="26" fill="#e4e4e7">1,"O'Brien, Ada",2024-03-14,152000.50</text>
  <text x="800" y="382" font-family="${SANS}" font-size="26" fill="#34d399" text-anchor="middle">convert · escape · batch ↓</text>
  <rect x="72" y="420" width="1456" height="240" rx="16" fill="#18181b" stroke="#10b981" stroke-opacity="0.35" stroke-width="2"/>
  <text x="100" y="478" font-family="${MONO}" font-size="26" fill="#a1a1aa">INSERT INTO employees (id, name, hire_date, salary) VALUES</text>
  <text x="100" y="530" font-family="${MONO}" font-size="26" fill="#e4e4e7">  (1, <tspan fill="#34d399" font-weight="700">'O''Brien, Ada'</tspan>, <tspan fill="#60a5fa">'2024-03-14'</tspan>, <tspan fill="#f59e0b">152000.50</tspan>),</text>
  <text x="100" y="582" font-family="${MONO}" font-size="26" fill="#e4e4e7">  (2, 'Linus T.', '2023-11-01', <tspan fill="#f59e0b">143000</tspan>);</text>
  <text x="100" y="710" font-family="${SANS}" font-size="22" fill="#71717a">  <tspan fill="#34d399">'O''Brien, Ada'</tspan> apostrophe doubled      <tspan fill="#60a5fa">'2024-03-14'</tspan> ISO date quoted      <tspan fill="#f59e0b">152000.50</tspan> numeric, unquoted</text>
  <text x="72" y="790" font-family="${SANS}" font-size="25" fill="#e4e4e7">Multi-row VALUES batches load 10–100× faster than one INSERT per row.</text>
  </svg>`;
}

/* 4. JSON → Zod → TypeScript flow */
function zodDiagram() {
  const panel = (x, header, lines) => `
  <rect x="${x}" y="220" width="410" height="380" rx="16" fill="#18181b" stroke="#27272a" stroke-width="2"/>
  <rect x="${x}" y="220" width="8" height="380" rx="4" fill="#10b981"/>
  <text x="${x + 32}" y="268" font-family="${SANS}" font-size="24" font-weight="600" fill="#71717a">${header}</text>
  ${lines
    .map(
      (line, index) =>
        `<text x="${x + 32}" y="${326 + index * 46}" font-family="${MONO}" font-size="23" fill="#e4e4e7">${line}</text>`,
    )
    .join("")}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${chrome(
    "JSON → Zod → TypeScript",
    "One payload, one source of truth for runtime validation and static types",
  )}
  ${panel(
    72,
    "JSON payload",
    [
      '{',
      '  "id": "usr_2048",',
      '  "verified": true,',
      '  "roles": ["admin"]',
      '}',
    ],
  )}
  <text x="516" y="425" font-family="${SANS}" font-size="34" fill="#10b981">→</text>
  <text x="516" y="466" font-family="${SANS}" font-size="21" fill="#34d399" text-anchor="middle">generate</text>
  ${panel(
    585,
    "Zod schema",
    [
      "z.object({",
      "  id: z.string(),",
      "  verified: z.boolean(),",
      "  roles: z.array(z.string()),",
      "})",
    ],
  )}
  <text x="1029" y="425" font-family="${SANS}" font-size="34" fill="#10b981">→</text>
  <text x="1029" y="466" font-family="${SANS}" font-size="21" fill="#34d399" text-anchor="middle">z.infer</text>
  ${panel(
    1098,
    "TypeScript",
    [
      "type User = {",
      "  id: string;",
      "  verified: boolean;",
      "  roles: string[];",
      "}",
    ],
  )}
  <text x="72" y="700" font-family="${SANS}" font-size="25" fill="#a1a1aa"><tspan fill="#34d399">.optional()</tspan> when a key is missing      <tspan fill="#34d399">.nullable()</tspan> when a value is null</text>
  </svg>`;
}

/* 5. JSON → Salesforce Apex wrapper class flow */
function apexDiagram() {
  const panel = (x, header, lines) => `
  <rect x="${x}" y="220" width="410" height="380" rx="16" fill="#18181b" stroke="#27272a" stroke-width="2"/>
  <rect x="${x}" y="220" width="8" height="380" rx="4" fill="#10b981"/>
  <text x="${x + 32}" y="268" font-family="${SANS}" font-size="24" font-weight="600" fill="#71717a">${header}</text>
  ${lines
    .map(
      (line, index) =>
        `<text x="${x + 32}" y="${322 + index * 44}" font-family="${MONO}" font-size="22" fill="#e4e4e7">${line}</text>`,
    )
    .join("")}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${chrome(
    "JSON → Apex Wrapper Class",
    "Generate strongly-typed Salesforce Apex from any payload — in your browser",
  )}
  ${panel(
    72,
    "JSON payload",
    [
      "{",
      '  "orderId": "8015g0…",',
      '  "account": { … },',
      '  "lineItems": [ … ],',
      '  "currency": "USD"',
      "}",
    ],
  )}
  <text x="516" y="415" font-family="${SANS}" font-size="34" fill="#10b981">→</text>
  <text x="516" y="456" font-family="${SANS}" font-size="21" fill="#34d399" text-anchor="middle">generate</text>
  ${panel(
    585,
    "Apex wrapper",
    [
      "public class OrderWrapper {",
      "  @AuraEnabled",
      "  public String orderId;",
      "  …",
      "  public static OrderWrapper",
      "    parse(String json)",
      "}",
    ],
  )}
  <text x="1029" y="415" font-family="${SANS}" font-size="34" fill="#10b981">→</text>
  <text x="1029" y="456" font-family="${SANS}" font-size="21" fill="#34d399" text-anchor="middle">deserialize</text>
  ${panel(
    1098,
    "Usage",
    [
      "OrderWrapper order =",
      "  (OrderWrapper)",
      "  JSON.deserialize(",
      "    json,",
      "    OrderWrapper.class);",
    ],
  )}
  <text x="72" y="688" font-family="${SANS}" font-size="24" fill="#a1a1aa">Reserved words sanitized automatically — <tspan fill="#34d399">currency</tspan> becomes <tspan fill="#34d399">currencyX</tspan> so the class compiles</text>
  <text x="72" y="730" font-family="${SANS}" font-size="24" fill="#a1a1aa">100% in-browser · zero upload · zero logging — <tspan fill="#34d399">syntaxfiddle.com/json-to-apex/</tspan></text>
  </svg>`;
}

/* 6. Debug log anatomy — one real log line split into labeled segments, plus
 * a two-panel workbook strip: pairing BEGIN/END offsets into a duration, and
 * a limit snapshot with the CLOSE TO LIMIT marker. Variable-width boxes are
 * sized against monospace metrics (~0.6em/char) so no value can overflow. */
function debugLogAnatomyDiagram() {
  const segments = [
    { value: "12:31:07.0", width: 170, name: "wall clock", hint: "coarse, human-readable" },
    {
      value: "(11598292)",
      width: 230,
      name: "µs offset",
      hint: "the real stopwatch",
      hot: true,
    },
    { value: "SOQL_EXECUTE_BEGIN", width: 320, name: "event", hint: "what happened" },
    { value: "[9]", width: 90, name: "statement no.", hint: "pairs BEGIN with END" },
    { value: "SELECT Id FROM Account WHERE …", width: 530, name: "fields", hint: "query text, rows, messages" },
  ];
  const boxes = segments
    .map((segment, index) => {
      const x = 72 + segments.slice(0, index).reduce((sum, s) => sum + s.width + 24, 0);
      const border = segment.hot ? "#10b981" : "#27272a";
      const fill = segment.hot ? "#064e3b" : "#18181b";
      const valueColor = segment.hot ? "#34d399" : "#e4e4e7";
      return `
  <rect x="${x}" y="252" width="${segment.width}" height="100" rx="14" fill="${fill}" stroke="${border}" stroke-width="${segment.hot ? 4 : 2}"/>
  <text x="${x + segment.width / 2}" y="316" font-family="${MONO}" font-size="24" font-weight="700" fill="${valueColor}" text-anchor="middle">${segment.value}</text>
  <text x="${x + segment.width / 2}" y="392" font-family="${SANS}" font-size="24" font-weight="600" fill="#e4e4e7" text-anchor="middle">${segment.name}</text>
  <text x="${x + segment.width / 2}" y="420" font-family="${SANS}" font-size="20" fill="#71717a" text-anchor="middle">${segment.hint}</text>`;
    })
    .join("");

  const tip =
    "The parenthesized offset is microseconds since EXECUTION_STARTED — measure durations with it, never the wall clock.";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${chrome(
    "Anatomy of a Debug Log Line",
    "Every Salesforce debug log event follows one predictable shape",
  )}
  <text x="72" y="208" font-family="${MONO}" font-size="22" fill="#a1a1aa"><tspan fill="#71717a">12:31:07.0 </tspan><tspan fill="#34d399">(11598292)</tspan><tspan fill="#e4e4e7">|SOQL_EXECUTE_BEGIN</tspan><tspan fill="#34d399">[9]</tspan><tspan fill="#71717a">|Aggregations:0|SELECT Id FROM Account WHERE Industry = 'Banking'</tspan></text>
  ${boxes}
  <text x="72" y="456" font-family="${SANS}" font-size="24" fill="#34d399">${tip}</text>
  <text x="72" y="500" font-family="${SANS}" font-size="26" font-weight="600" fill="#e4e4e7">Put it to work — pair the events</text>

  <rect x="72" y="524" width="908" height="286" rx="16" fill="#18181b" stroke="#27272a" stroke-width="2"/>
  <text x="96" y="562" font-family="${SANS}" font-size="24" font-weight="600" fill="#e4e4e7">Time any statement</text>
  <text x="96" y="604" font-family="${MONO}" font-size="20"><tspan fill="#34d399">(11598292)</tspan><tspan fill="#e4e4e7">|SOQL_EXECUTE_BEGIN[9]</tspan><tspan fill="#71717a">|Aggregations:0</tspan></text>
  <text x="96" y="644" font-family="${MONO}" font-size="20"><tspan fill="#34d399">(12391154)</tspan><tspan fill="#e4e4e7">|SOQL_EXECUTE_END[9]</tspan><tspan fill="#a1a1aa">|Rows:42</tspan></text>
  <text x="96" y="692" font-family="${SANS}" font-size="20" fill="#71717a">Subtract the offsets — never the wall clocks:</text>
  <text x="96" y="734" font-family="${MONO}" font-size="24" font-weight="700" fill="#e4e4e7">12,391,154 − 11,598,292</text>
  <text x="96" y="776" font-family="${MONO}" font-size="28" font-weight="700" fill="#34d399">= 792,862 µs  ≈  0.79 s</text>

  <rect x="1004" y="524" width="524" height="286" rx="16" fill="#18181b" stroke="#27272a" stroke-width="2"/>
  <text x="1028" y="562" font-family="${SANS}" font-size="24" font-weight="600" fill="#e4e4e7">Limit snapshots</text>
  <text x="1028" y="604" font-family="${MONO}" font-size="20"><tspan fill="#52525b">(39125034)</tspan><tspan fill="#e4e4e7">|LIMIT_USAGE_FOR_NS</tspan></text>
  <text x="1028" y="644" font-family="${MONO}" font-size="20" fill="#a1a1aa">query rows  36,042 / 50,000</text>
  <text x="1028" y="684" font-family="${MONO}" font-size="20" fill="#f87171">DML rows     9,501 / 10,000</text>
  <text x="1028" y="724" font-family="${MONO}" font-size="20" font-weight="700" fill="#f87171">************ CLOSE TO LIMIT</text>
  <text x="1028" y="768" font-family="${SANS}" font-size="18" fill="#71717a">A snapshot prints whenever a code</text>
  <text x="1028" y="792" font-family="${SANS}" font-size="18" fill="#71717a">unit finishes — the last one wins.</text>
  </svg>`;
}

/* 7. CSV column → SOQL IN clause: cleanup steps and 200-value chunking */
function soqlInClauseDiagram() {
  const panel = (x, header, lines) => `
  <rect x="${x}" y="220" width="410" height="380" rx="16" fill="#18181b" stroke="#27272a" stroke-width="2"/>
  <rect x="${x}" y="220" width="8" height="380" rx="4" fill="#10b981"/>
  <text x="${x + 32}" y="268" font-family="${SANS}" font-size="24" font-weight="600" fill="#71717a">${header}</text>
  ${lines
    .map(
      (line, index) =>
        `<text x="${x + 32}" y="${322 + index * 44}" font-family="${MONO}" font-size="22" fill="#e4e4e7">${line}</text>`,
    )
    .join("")}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${chrome(
    "CSV Column → SOQL IN Clause",
    "Trim, dedupe, escape, chunk — from report export to paste-ready filter",
  )}
  ${panel(
    72,
    "Report export",
    [
      "Id",
      "001xx000003DGA2AA4",
      "001xx000003DGA3AA5",
      "001xx000003DGA2AA4",
      "001xx000003DGA4AA6",
      "(blank rows …)",
    ],
  )}
  <text x="516" y="415" font-family="${SANS}" font-size="34" fill="#10b981">→</text>
  <text x="516" y="456" font-family="${SANS}" font-size="21" fill="#34d399" text-anchor="middle">trim · dedupe</text>
  <text x="516" y="486" font-family="${SANS}" font-size="21" fill="#34d399" text-anchor="middle">escape</text>
  ${panel(
    585,
    "SOQL clause",
    [
      "WHERE Id IN (",
      "  '001xx000003DGA2AA4',",
      "  '001xx000003DGA3AA5',",
      "  '001xx000003DGA4AA6'",
      ")",
      "FROM Account",
    ],
  )}
  <text x="1029" y="415" font-family="${SANS}" font-size="34" fill="#10b981">→</text>
  <text x="1029" y="456" font-family="${SANS}" font-size="21" fill="#34d399" text-anchor="middle">chunk at 200</text>
  ${panel(
    1098,
    "OR-joined chunks",
    [
      "-- Chunk 1 of 2",
      "WHERE Id IN (1-200)",
      "OR Id IN (201-400)",
      "",
      "-- each chunk auditable",
      "-- and runnable alone",
    ],
  )}
  <text x="72" y="688" font-family="${SANS}" font-size="24" fill="#a1a1aa">Duplicates removed · blanks stripped · apostrophes backslash-escaped — the clause matches exactly your value set.</text>
  <text x="72" y="730" font-family="${SANS}" font-size="24" fill="#a1a1aa">100% in-browser · zero upload · zero logging — <tspan fill="#34d399">syntaxfiddle.com/csv-to-soql/</tspan></text>
  </svg>`;
}

/* 8. SOQL formatting before/after — the same query, unreadable vs reviewable */
function soqlFormattingDiagram() {
  const after = [
    ["SELECT", " Id, Name,"],
    ["  (SELECT", " ContactId, Role"],
    ["   FROM", " OpportunityContactRoles)"],
    ["FROM", " Opportunity"],
    ["WHERE", " AccountId IN ("],
    ["  SELECT", " AccountId FROM Account"],
    ["  WHERE", " Region__c = 'EMEA')"],
    ["  AND", " IsWon = false"],
    ["ORDER BY", " Amount DESC"],
  ];

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${chrome(
    "SOQL Before / After Formatting",
    "Same query, same results — formatted SOQL is auditable SOQL",
  )}
  <rect x="72" y="196" width="1456" height="150" rx="16" fill="#18181b" stroke="#27272a" stroke-width="2"/>
  <text x="96" y="238" font-family="${SANS}" font-size="24" font-weight="600" fill="#71717a">Before — pasted through chat</text>
  <text x="96" y="286" font-family="${MONO}" font-size="21" fill="#e4e4e7">SELECT Id,Name,(SELECT ContactId,Role FROM OpportunityContactRoles) FROM Opportunity WHERE AccountId</text>
  <text x="96" y="326" font-family="${MONO}" font-size="21" fill="#e4e4e7">IN (SELECT AccountId FROM Account WHERE Region__c='EMEA') AND IsWon=false ORDER BY Amount DESC</text>
  <text x="800" y="390" font-family="${SANS}" font-size="24" fill="#34d399" text-anchor="middle">↓ keyword caps · subquery indent · one condition per line ↓</text>
  <rect x="72" y="410" width="1456" height="372" rx="16" fill="#18181b" stroke="#10b981" stroke-opacity="0.35" stroke-width="2"/>
  <text x="96" y="452" font-family="${SANS}" font-size="24" font-weight="600" fill="#71717a">After — the query a reviewer can read</text>
  ${after
    .map(
      ([keyword, rest], index) =>
        `<text x="96" y="${500 + index * 34}" xml:space="preserve" font-family="${MONO}" font-size="21"><tspan fill="#34d399" font-weight="700">${keyword}</tspan><tspan fill="#e4e4e7">${rest}</tspan></text>`,
    )
    .join("")}
  <text x="72" y="814" font-family="${SANS}" font-size="24" fill="#a1a1aa">The two non-negotiables: never break a string literal or a field API name across lines — everything else is presentation.</text>
  </svg>`;
}

/* 9. Salesforce callout error triage — CALLOUT_REQUEST/RESPONSE pair beside the
 * 400 JSON error body, plus a status-code triage strip. */
function calloutErrorDiagram() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${chrome(
    "Salesforce Callout Error Triage",
    "Pair the CALLOUT_REQUEST and CALLOUT_RESPONSE lines, then read the error body",
  )}
  <rect x="72" y="190" width="880" height="300" rx="16" fill="#18181b" stroke="#27272a" stroke-width="2"/>
  <text x="96" y="230" font-family="${SANS}" font-size="24" font-weight="600" fill="#e4e4e7">Debug log — the failing transaction</text>
  <text x="96" y="288" font-family="${MONO}" font-size="20"><tspan fill="#52525b">14:32:11.5 </tspan><tspan fill="#e4e4e7">(2530146)|</tspan><tspan fill="#34d399">CALLOUT_REQUEST</tspan><tspan fill="#e4e4e7">[31]|Method:POST</tspan></text>
  <text x="96" y="326" font-family="${MONO}" font-size="20" fill="#71717a">  https://api.supplier.example.com/v1/workorders</text>
  <text x="96" y="382" font-family="${MONO}" font-size="20"><tspan fill="#52525b">14:32:12.1 </tspan><tspan fill="#e4e4e7">(3184222)|</tspan><tspan fill="#34d399">CALLOUT_RESPONSE</tspan><tspan fill="#e4e4e7">[31]|</tspan><tspan fill="#f87171" font-weight="700">Status:400</tspan></text>
  <text x="96" y="438" font-family="${SANS}" font-size="20" fill="#71717a">Same statement number <tspan fill="#34d399">[31]</tspan> pairs the request with its response — subtract</text>
  <text x="96" y="466" font-family="${SANS}" font-size="20" fill="#71717a">the microsecond offsets to time the call: 3,184,222 − 2,530,146 ≈ 0.65 s.</text>

  <rect x="976" y="190" width="552" height="300" rx="16" fill="#18181b" stroke="#10b981" stroke-opacity="0.35" stroke-width="2"/>
  <text x="1000" y="230" font-family="${SANS}" font-size="24" font-weight="600" fill="#e4e4e7">400 body — logged via System.debug</text>
  <text x="1000" y="288" font-family="${MONO}" font-size="20" fill="#71717a">{</text>
  <text x="1000" y="326" font-family="${MONO}" font-size="20"><tspan fill="#e4e4e7">  "</tspan><tspan fill="#f87171">errorStatuscode</tspan><tspan fill="#e4e4e7">": 400,</tspan></text>
  <text x="1000" y="364" font-family="${MONO}" font-size="20"><tspan fill="#e4e4e7">  "</tspan><tspan fill="#f87171">errorStatus</tspan><tspan fill="#e4e4e7">": "error",</tspan></text>
  <text x="1000" y="402" font-family="${MONO}" font-size="20"><tspan fill="#e4e4e7">  "</tspan><tspan fill="#f87171">errorDescription</tspan><tspan fill="#e4e4e7">":</tspan></text>
  <text x="1000" y="440" font-family="${MONO}" font-size="20" fill="#a1a1aa">    "value was not found for</text>
  <text x="1000" y="478" font-family="${MONO}" font-size="20" fill="#a1a1aa">     required field :workOrder :"</text>
  <text x="72" y="556" font-family="${SANS}" font-size="26" font-weight="600" fill="#e4e4e7">Status-code triage</text>
  <text x="72" y="604" font-family="${MONO}" font-size="21"><tspan fill="#34d399" font-weight="700">400</tspan><tspan fill="#a1a1aa"> bad payload     </tspan><tspan fill="#34d399" font-weight="700">401</tspan><tspan fill="#a1a1aa"> auth failed     </tspan><tspan fill="#34d399" font-weight="700">403</tspan><tspan fill="#a1a1aa"> forbidden     </tspan><tspan fill="#34d399" font-weight="700">404</tspan><tspan fill="#a1a1aa"> wrong route</tspan></text>
  <text x="72" y="650" font-family="${MONO}" font-size="21"><tspan fill="#34d399" font-weight="700">429</tspan><tspan fill="#a1a1aa"> rate limited     </tspan><tspan fill="#34d399" font-weight="700">5xx</tspan><tspan fill="#a1a1aa"> partner-side — retry with backoff</tspan></text>
  <text x="72" y="730" font-family="${SANS}" font-size="24" fill="#a1a1aa">The platform logs the status but never the body — <tspan fill="#34d399">System.debug</tspan> the response yourself.</text>
  <text x="72" y="772" font-family="${SANS}" font-size="24" fill="#a1a1aa">Triage the pair in your browser — <tspan fill="#34d399">syntaxfiddle.com/salesforce-debug-log-analyzer/</tspan></text>
  </svg>`;
}

/* 10. Salesforce 15→18 digit ID checksum conversion */
function idConversionDiagram() {
  const chunks = [
    { text: "00330", bits: "0 0 0 0 0", sum: 0, letter: "A" },
    { text: "00ABc", bits: "0 0 4 8 0", sum: 12, letter: "M" },
    { text: "0QyXb", bits: "0 2 0 8 0", sum: 10, letter: "K" },
  ];
  const boxes = chunks
    .map((chunk, index) => {
      const x = 72 + index * 490;
      return `
  <rect x="${x}" y="200" width="430" height="210" rx="14" fill="#18181b" stroke="#27272a" stroke-width="2"/>
  <text x="${x + 215}" y="268" font-family="${MONO}" font-size="44" font-weight="700" fill="#e4e4e7" text-anchor="middle">${chunk.text}</text>
  <text x="${x + 215}" y="322" font-family="${MONO}" font-size="24" fill="#71717a" text-anchor="middle">bits ${chunk.bits}</text>
  <text x="${x + 215}" y="374" font-family="${MONO}" font-size="30" text-anchor="middle"><tspan fill="#a1a1aa">sum ${chunk.sum} → </tspan><tspan fill="#34d399" font-weight="700">${chunk.letter}</tspan></text>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${chrome(
    "Salesforce 15 → 18 Digit ID",
    "Three check characters encode the uppercase pattern of the original 15",
  )}
  ${boxes}
  <text x="72" y="500" font-family="${SANS}" font-size="24" fill="#71717a">chunk 1: 5 chars · position values 1, 2, 4, 8, 16 · uppercase sets the bit, digits and lowercase set nothing</text>
  <rect x="72" y="560" width="1456" height="130" rx="16" fill="#18181b" stroke="#10b981" stroke-opacity="0.35" stroke-width="2"/>
  <text x="110" y="640" font-family="${MONO}" font-size="40" font-weight="700"><tspan fill="#e4e4e7">0033000ABc0QyXb</tspan><tspan fill="#34d399">AMK</tspan></text>
  <text x="1120" y="640" font-family="${SANS}" font-size="24" fill="#a1a1aa">← 15 + 3 check characters = 18</text>
  <text x="72" y="760" font-family="${SANS}" font-size="24" fill="#a1a1aa">The suffix survives case-folding: lowercase the whole ID and <tspan fill="#34d399">AMK</tspan> still tells the two records apart.</text>
  </svg>`;
}

/* 11. Mixed DML transaction split */
function mixedDmlDiagram() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${chrome(
    "Mixed DML Operations",
    "Setup and non-setup objects cannot share one transaction",
  )}
  <rect x="72" y="200" width="680" height="440" rx="16" fill="#18181b" stroke="#7f1d1d" stroke-width="2"/>
  <text x="104" y="256" font-family="${SANS}" font-size="26" font-weight="600" fill="#f87171">One transaction — rejected</text>
  <text x="104" y="330" font-family="${MONO}" font-size="26" fill="#e4e4e7">insert Account   <tspan fill="#71717a">(non-setup)</tspan></text>
  <text x="104" y="396" font-family="${SANS}" font-size="28" fill="#a1a1aa">↓   same transaction</text>
  <text x="104" y="462" font-family="${MONO}" font-size="26" fill="#e4e4e7">insert User      <tspan fill="#71717a">(setup)</tspan></text>
  <text x="104" y="548" font-family="${MONO}" font-size="24" fill="#f87171">MIXED_DML_OPERATION_DENIED</text>
  <text x="104" y="596" font-family="${SANS}" font-size="22" fill="#71717a">order does not matter — both in one transaction fail either way</text>
  <rect x="850" y="200" width="680" height="440" rx="16" fill="#18181b" stroke="#10b981" stroke-opacity="0.4" stroke-width="2"/>
  <text x="882" y="256" font-family="${SANS}" font-size="26" font-weight="600" fill="#34d399">Split via Queueable — accepted</text>
  <text x="882" y="330" font-family="${MONO}" font-size="26" fill="#e4e4e7">insert Account   <tspan fill="#71717a">(non-setup)</tspan></text>
  <text x="882" y="396" font-family="${SANS}" font-size="28" fill="#a1a1aa">↓   enqueueJob → fresh transaction</text>
  <text x="882" y="462" font-family="${MONO}" font-size="26" fill="#e4e4e7">insert User      <tspan fill="#71717a">(setup)</tspan></text>
  <text x="882" y="548" font-family="${MONO}" font-size="24" fill="#34d399">both transactions commit cleanly</text>
  <text x="882" y="596" font-family="${SANS}" font-size="22" fill="#71717a">the async boundary resets the DML-context bookkeeping</text>
  <text x="72" y="730" font-family="${SANS}" font-size="24" fill="#a1a1aa">The exception names the rejected (second) write — the culprit is the <tspan fill="#34d399">first</tspan> DML of the opposite category.</text>
  </svg>`;
}

/* 12. OAuth invalid_grant flow */
function invalidGrantDiagram() {
  const causes = [
    ["1  refresh token expired (lifetime policy)", "4  IP restriction now blocks Salesforce"],
    ["2  password change on the provider account", "5  sandbox refresh cleared credentials"],
    ["3  consent revoked at the provider", "6  user deactivated or token rotated"],
  ];
  const rows = causes
    .map(
      ([left, right], index) => `
  <text x="104" y="${400 + index * 52}" font-family="${MONO}" font-size="24" fill="#a1a1aa">${left}</text>
  <text x="812" y="${400 + index * 52}" font-family="${MONO}" font-size="24" fill="#a1a1aa">${right}</text>`,
    )
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${chrome(
    "Callout Failing at invalid_grant",
    "The token exchange dies before any HTTP request is sent",
  )}
  <rect x="72" y="196" width="360" height="96" rx="14" fill="#18181b" stroke="#27272a" stroke-width="2"/>
  <text x="252" y="254" font-family="${MONO}" font-size="26" fill="#e4e4e7" text-anchor="middle">Apex callout</text>
  <text x="452" y="254" font-family="${SANS}" font-size="28" fill="#34d399">→</text>
  <rect x="478" y="196" width="360" height="96" rx="14" fill="#18181b" stroke="#27272a" stroke-width="2"/>
  <text x="658" y="254" font-family="${MONO}" font-size="26" fill="#e4e4e7" text-anchor="middle">Named Credential</text>
  <text x="858" y="254" font-family="${SANS}" font-size="28" fill="#34d399">→</text>
  <rect x="884" y="196" width="360" height="96" rx="14" fill="#18181b" stroke="#27272a" stroke-width="2"/>
  <text x="1064" y="254" font-family="${MONO}" font-size="26" fill="#e4e4e7" text-anchor="middle">token endpoint</text>
  <text x="1264" y="254" font-family="${SANS}" font-size="28" fill="#f87171">→</text>
  <rect x="1290" y="196" width="238" height="96" rx="14" fill="#450a0a" stroke="#7f1d1d" stroke-width="2"/>
  <text x="1409" y="254" font-family="${MONO}" font-size="26" font-weight="700" fill="#f87171" text-anchor="middle">invalid_grant</text>
  <text x="72" y="336" font-family="${MONO}" font-size="22" fill="#71717a">EXCEPTION_THROWN: CalloutException — no CALLOUT_REQUEST / CALLOUT_RESPONSE pair exists</text>
  <rect x="72" y="368" width="1456" height="200" rx="16" fill="#18181b" stroke="#27272a" stroke-width="2"/>
  <text x="104" y="352" font-family="${SANS}" font-size="26" font-weight="600" fill="#e4e4e7">Why the grant died</text>
  ${rows}
  <text x="72" y="640" font-family="${SANS}" font-size="24" fill="#a1a1aa">Fix: re-authenticate the credential — <tspan fill="#34d399">Setup → Named Credentials → complete the OAuth handshake</tspan> — and set the</text>
  <text x="72" y="686" font-family="${SANS}" font-size="24" fill="#a1a1aa">connected app's refresh token policy to <tspan fill="#e4e4e7">"valid until revoked"</tspan> so expiry cannot recur on a timer.</text>
  </svg>`;
}

/* 13. Portal license limit flow */
function licenseLimitDiagram() {
  const fixes = [
    "1  deactivate dormant community users",
    "2  reassign users to a license type with headroom",
    "3  queue overflow signups for manual review",
    "4  purchase additional licenses",
  ];
  const chips = fixes
    .map((fix, index) => {
      const x = 72 + (index % 2) * 740;
      const y = 620 + Math.floor(index / 2) * 70;
      return `
  <rect x="${x}" y="${y}" width="700" height="54" rx="12" fill="#18181b" stroke="#27272a" stroke-width="2"/>
  <text x="${x + 26}" y="${y + 35}" font-family="${MONO}" font-size="23" fill="#a1a1aa">${fix}</text>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${chrome(
    "Portal License Limit",
    "Self-registration fails when the Experience Cloud license pool is empty",
  )}
  <rect x="72" y="196" width="380" height="96" rx="14" fill="#18181b" stroke="#27272a" stroke-width="2"/>
  <text x="262" y="254" font-family="${MONO}" font-size="26" fill="#e4e4e7" text-anchor="middle">signup form</text>
  <text x="470" y="254" font-family="${SANS}" font-size="28" fill="#34d399">→</text>
  <rect x="498" y="196" width="440" height="96" rx="14" fill="#18181b" stroke="#27272a" stroke-width="2"/>
  <text x="718" y="254" font-family="${MONO}" font-size="26" fill="#e4e4e7" text-anchor="middle">registration handler</text>
  <text x="956" y="254" font-family="${SANS}" font-size="28" fill="#34d399">→</text>
  <rect x="984" y="196" width="544" height="96" rx="14" fill="#450a0a" stroke="#7f1d1d" stroke-width="2"/>
  <text x="1256" y="254" font-family="${MONO}" font-size="26" font-weight="700" fill="#f87171" text-anchor="middle">license pool: 0 seats free</text>
  <rect x="72" y="330" width="1456" height="180" rx="16" fill="#18181b" stroke="#27272a" stroke-width="2"/>
  <text x="104" y="392" font-family="${MONO}" font-size="23" fill="#a1a1aa">09:53:24.365 (2124583114)|USER_DEBUG|[24]|DEBUG|[Customer Community LWR</text>
  <text x="104" y="436" font-family="${MONO}" font-size="23" fill="#a1a1aa">has reached the available portal license limit. Registration from Customer</text>
  <text x="104" y="480" font-family="${MONO}" font-size="23" fill="#a1a1aa">Community LWR are not able to create portal users.]</text>
  <text x="72" y="566" font-family="${SANS}" font-size="24" fill="#a1a1aa">The visitor sees nothing — the debug log is the only witness. Four fixes:</text>
  ${chips}
  </svg>`;
}

const IMAGES = [
  {
    slug: "cron-expressions-explained",
    file: "cron-syntax-diagram.webp",
    svg: cronDiagram(),
  },
  { slug: "curl-to-fetch-guide", file: "curl-to-fetch-mapping.webp", svg: curlDiagram() },
  {
    slug: "csv-to-sql-insert-statements",
    file: "csv-to-sql-transformation.webp",
    svg: csvDiagram(),
  },
  { slug: "json-to-zod-guide", file: "json-to-zod-flow.webp", svg: zodDiagram() },
  { slug: "json-to-apex-guide", file: "json-to-apex-flow.webp", svg: apexDiagram() },
  {
    slug: "how-to-read-salesforce-debug-log",
    file: "debug-log-anatomy.webp",
    svg: debugLogAnatomyDiagram(),
  },
  {
    slug: "soql-in-clause-from-csv",
    file: "soql-in-clause-flow.webp",
    svg: soqlInClauseDiagram(),
  },
  {
    slug: "how-to-format-soql-queries",
    file: "soql-before-after.webp",
    svg: soqlFormattingDiagram(),
  },
  {
    slug: "debug-salesforce-callout-errors",
    file: "callout-error-triage.webp",
    svg: calloutErrorDiagram(),
  },
  {
    slug: "salesforce-15-to-18-digit-id-conversion",
    file: "id-conversion-checksum.webp",
    svg: idConversionDiagram(),
  },
  {
    slug: "salesforce-mixed-dml-error-debug-log",
    file: "mixed-dml-transaction-split.webp",
    svg: mixedDmlDiagram(),
  },
  {
    slug: "salesforce-oauth-invalid-grant-debug-log",
    file: "oauth-invalid-grant-flow.webp",
    svg: invalidGrantDiagram(),
  },
  {
    slug: "salesforce-portal-license-limit-debug-log",
    file: "portal-license-limit.webp",
    svg: licenseLimitDiagram(),
  },
];

for (const { slug, file, svg } of IMAGES) {
  // Staggered publishing: skip diagrams for posts still in content/blog/drafts/
  // so unpublished assets never ship in public/.
  if (!existsSync(path.join(process.cwd(), "content", "blog", `${slug}.mdx`))) {
    console.log(`skipped ${slug} (post is in drafts/)`);
    continue;
  }
  const dir = path.join(process.cwd(), "public", "blog", slug);
  await mkdir(dir, { recursive: true });
  const outPath = path.join(dir, file);
  await sharp(Buffer.from(svg)).webp({ quality: 92 }).toFile(outPath);
  const meta = await sharp(outPath).metadata();
  console.log(`wrote public/blog/${slug}/${file}  ${meta.width}x${meta.height}  ${meta.format}`);
}
