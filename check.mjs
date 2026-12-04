// Bereikbaarheidscheck: kijkt of elke site in sites.json antwoordt,
// kijkt na een pauze opnieuw naar wat faalde, en houdt per storing één GitHub-issue bij.
// Geen dependencies: Node 22+ (fetch is ingebouwd).
//
// node check.mjs            -> checken, issues openen en sluiten (op GitHub Actions)
// node check.mjs --droog    -> alleen checken en tonen, niets op GitHub

import { readFile } from "node:fs/promises";
import { resolveTxt } from "node:dns/promises";

const DROOG = process.argv.includes("--droog");
const TIMEOUT_MS = 20_000;
const PAUZE_MS = Number(process.env.PAUZE_SECONDEN ?? 90) * 1000;
const LABEL = "storing";
const MELDEN_AAN = process.env.MELDEN_AAN ?? "easyteun";
const REPO = process.env.GITHUB_REPOSITORY;
const TOKEN = process.env.GITHUB_TOKEN;

const { checks } = JSON.parse(await readFile(new URL("./sites.json", import.meta.url), "utf8"));

// DNS-check (maildomeinen): het eerste naam uit `dns` met een TXT-record dat `bevat` bevat, telt.
// Een subdomein zonder eigen DMARC erft die van het hoofddomein, daarom mag `dns` een lijst zijn.
async function dnsCheck({ dns, bevat }) {
  const start = Date.now();
  for (const naam of [].concat(dns)) {
    try {
      const txt = (await resolveTxt(naam)).map((r) => r.join(""));
      const hit = txt.find((t) => t.includes(bevat));
      if (hit) {
        const p = hit.match(/\bp=(\w+)/)?.[1];
        return { ok: true, status: "dns", ms: Date.now() - start, reden: `${naam}${bevat.startsWith("v=DMARC1") && p ? `, p=${p}` : ""}` };
      }
    } catch {}
  }
  return { ok: false, status: "dns", ms: Date.now() - start, reden: `geen TXT met "${bevat}" op ${[].concat(dns).join(" of ")}` };
}

async function check(c) {
  if (c.dns) return dnsCheck(c);
  const { url, headers = {}, challengeOk = false } = c;
  const start = Date.now();
  try {
    const res = await fetch(url, {
      headers: { "user-agent": "zazeno-bereikbaarheid/1.0 (+github actions)", ...headers },
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    await res.arrayBuffer();
    const ms = Date.now() - start;
    const zelfdeHost = new URL(res.url).host === new URL(url).host;
    const vercel = [res.headers.get("x-vercel-error"), res.headers.get("x-vercel-mitigated")].filter(Boolean).join(", ");
    // Achter Vercel Bot Protection krijgt een script een challenge. Die komt van Vercel zelf,
    // dus het domein en het project antwoorden; of de pagina zelf werkt, zie je dan niet.
    const challenge = challengeOk && (res.headers.get("x-vercel-mitigated") ?? "").includes("challenge");
    const ok = (res.status === 200 || challenge) && zelfdeHost;
    const reden = ok ? (challenge ? "challenge van Bot Protection, telt als bereikbaar" : "") : !zelfdeHost ? `doorgestuurd naar ${res.url}` : `status ${res.status}${vercel ? ` (${vercel})` : ""}`;
    return { ok, status: res.status, ms, reden };
  } catch (err) {
    const reden = err?.name === "TimeoutError" ? `geen antwoord binnen ${TIMEOUT_MS / 1000} s` : `${err?.cause?.code ?? err?.name}: ${err?.cause?.message ?? err?.message}`;
    return { ok: false, status: 0, ms: Date.now() - start, reden };
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Ronde 1
let resultaten = await Promise.all(checks.map(async (c) => ({ ...c, eerste: await check(c) })));
const twijfel = resultaten.filter((r) => !r.eerste.ok);

// Ronde 2: alleen wat faalde, na een pauze. Pas twee keer fout op rij telt als storing.
if (twijfel.length) {
  console.log(`${twijfel.length} check(s) faalden, opnieuw over ${PAUZE_MS / 1000} s: ${twijfel.map((t) => t.naam).join(", ")}`);
  await sleep(PAUZE_MS);
  await Promise.all(twijfel.map(async (r) => { r.tweede = await check(r); }));
}
for (const r of resultaten) r.plat = !r.eerste.ok && !r.tweede?.ok;

for (const r of resultaten) {
  const laatste = r.tweede ?? r.eerste;
  const teken = r.plat ? "PLAT" : r.eerste.ok ? "ok  " : "hik ";
  console.log(`${teken} ${r.naam.padEnd(18)} ${String(laatste.status).padStart(3)} ${String(laatste.ms).padStart(6)} ms ${r.plat || laatste.ok ? laatste.reden : ""}${!r.plat && !r.eerste.ok ? ` (eerst: ${r.eerste.reden})` : ""}`);
}

const plat = resultaten.filter((r) => r.plat);

if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFile } = await import("node:fs/promises");
  const rijen = resultaten.map((r) => { const l = r.tweede ?? r.eerste; return `| ${r.plat ? "❌" : "✅"} | ${r.naam} | ${l.status} | ${l.ms} ms | ${l.reden} |`; });
  await appendFile(process.env.GITHUB_STEP_SUMMARY, ["| | Site | Status | Tijd | Reden |", "|---|---|---|---|---|", ...rijen, ""].join("\n"));
}

if (DROOG || !REPO || !TOKEN) {
  if (!DROOG) console.log("Geen GITHUB_REPOSITORY of GITHUB_TOKEN: issues overgeslagen.");
  process.exit(plat.length ? 1 : 0);
}

// Issues bijhouden: één open issue per storing; sluiten zodra de site weer antwoordt.
async function gh(pad, opties = {}) {
  const res = await fetch(`https://api.github.com/repos/${REPO}${pad}`, {
    ...opties,
    headers: { authorization: `Bearer ${TOKEN}`, accept: "application/vnd.github+json", "content-type": "application/json" },
  });
  if (!res.ok) throw new Error(`GitHub ${opties.method ?? "GET"} ${pad}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

const titel = (naam) => `Plat: ${naam}`;
const open = (await gh(`/issues?state=open&labels=${LABEL}&per_page=100`)).filter((i) => !i.pull_request);
const tijd = new Date().toLocaleString("nl-NL", { timeZone: "Europe/Amsterdam", dateStyle: "medium", timeStyle: "short" });
const run = `${process.env.GITHUB_SERVER_URL}/${REPO}/actions/runs/${process.env.GITHUB_RUN_ID}`;

for (const r of resultaten) {
  const issue = open.find((i) => i.title === titel(r.naam));
  const l = r.tweede ?? r.eerste;
  if (r.plat && !issue) {
    await gh("/issues", {
      method: "POST",
      body: JSON.stringify({
        title: titel(r.naam),
        labels: [LABEL],
        body: [
          `@${MELDEN_AAN} **${r.naam}** antwoordt niet goed, twee keer op rij (${tijd}).`,
          "",
          `- Adres: ${r.url ?? [].concat(r.dns).join(" of ")}`,
          `- Eerste check: ${r.eerste.reden}`,
          `- Tweede check, ${PAUZE_MS / 1000} s later: ${l.reden}`,
          `- Run: ${run}`,
          "",
          "Waar kijken: een DNS-check (SPF, DKIM, DMARC) = het record is weg of veranderd bij de registrar (one.com, of waar het domein staat); zonder die records komt mail in spam of wordt hij geweigerd. Status 402 bij Supabase = egress-limiet; `x-vercel-error` met PAYMENT of PAUSED = Vercel-budget of project gepauzeerd; 5xx = de site zelf.",
          "Dit issue sluit vanzelf zodra de site weer antwoordt.",
        ].join("\n"),
      }),
    });
    console.log(`Issue geopend: ${titel(r.naam)}`);
  } else if (!r.plat && issue) {
    await gh(`/issues/${issue.number}/comments`, { method: "POST", body: JSON.stringify({ body: `@${MELDEN_AAN} **${r.naam}** is weer bereikbaar (${tijd}, status ${l.status}, ${l.ms} ms).` }) });
    await gh(`/issues/${issue.number}`, { method: "PATCH", body: JSON.stringify({ state: "closed", state_reason: "completed" }) });
    console.log(`Issue gesloten: ${titel(r.naam)}`);
  }
}

// Exit 0: een storing staat in een issue; een rode run zou een tweede mail geven.
