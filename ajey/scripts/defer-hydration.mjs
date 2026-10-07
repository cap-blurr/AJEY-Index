// Post-build step for the landing page (/). Runs after `next build` (see the "build" script).
//
// Next renders its framework scripts as <script async> tags in <head>. They download in parallel with the
// HTML and run before the first frame is on screen, so hydration competes with the first paint and, on a
// phone, PageSpeed counts every byte of them toward the Largest Contentful Paint. Nothing above the fold
// needs them: the hero plays from an inline script (components/landing/hero-player.ts), links are plain
// anchors, and every section is server-rendered in its final state. So this step takes the tags out of the
// prerendered HTML and adds a small loader that inserts the same scripts, in the same order, once the
// first contentful paint is on screen (and, when the hero photo is opening, once it has been painted),
// at the visitor's first interaction, or after 4 seconds, whichever comes first.
//
// Deployment adapters copy the prerendered HTML while `next build` runs (Vercel's writes its Build Output
// into <distDir>/output, so .next/output/functions/index.prerender-fallback.html), so every copy is
// rewritten, not just Next's own.
// The build fails if any copy does not look the way this step expects, so a Next upgrade cannot quietly
// ship a page without its scripts.
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const nextCopy = path.join(process.cwd(), ".next", "server", "app", "index.html");
// Where adapters put their copies: Vercel's adapter writes to <distDir>/output; .vercel/output is the classic Build Output path.
const adapterOutputs = [path.join(process.cwd(), ".next", "output"), path.join(process.cwd(), ".vercel", "output")];
const LANDING_CHUNK = "/_next/static/chunks/app/(landing)/page-";
const MARK = "data-deferred-hydration";

/** Inserts the framework scripts after the first paint; runs inline at the end of <body>. */
function loadAfterFirstPaint(list) {
  var done = false;
  var go = function () {
    if (done) return;
    done = true;
    list.forEach(function (item) {
      var script = document.createElement("script");
      script.src = item[0];
      if (item[1]) script.id = item[1];
      script.async = true;
      document.head.appendChild(script);
    });
  };
  var html = document.documentElement;
  var heroPainted = function (entries) {
    return entries.some(function (entry) {
      var el = entry.element;
      return el && el.tagName === "IMG" && el.closest && el.closest("#top");
    });
  };
  var afterPaint = function () {
    // A phone opens the hero as soon as its photo has loaded; wait until the photo is on screen too.
    if (!html.classList.contains("hero-open") && !html.classList.contains("hero-played")) return go();
    try {
      var lcp = new PerformanceObserver(function (records) {
        if (heroPainted(records.getEntries())) {
          lcp.disconnect();
          go();
        }
      });
      lcp.observe({ type: "largest-contentful-paint", buffered: true });
    } catch {
      return go();
    }
    setTimeout(go, 1500);
  };
  try {
    var paint = new PerformanceObserver(function (records) {
      if (!records.getEntriesByName("first-contentful-paint").length) return;
      paint.disconnect();
      setTimeout(afterPaint);
    });
    paint.observe({ type: "paint", buffered: true });
  } catch {
    addEventListener("load", go);
  }
  ["pointerdown", "keydown", "touchstart", "wheel", "scroll"].forEach(function (type) {
    addEventListener(type, go, { once: true, passive: true });
  });
  setTimeout(go, 4000);
}

/** The landing HTML with its framework scripts moved behind the first paint; throws if the markup is not what this step expects. */
function deferScripts(html, where) {
  const scripts = [];
  let out = html.replace(/<script src="(\/_next\/static\/chunks\/[^"]+\.js)"(?: id="([^"]+)")? async=""><\/script>/g, (_, src, id) => {
    scripts.push([src, id ?? null]);
    return "";
  });
  const preloads = out.match(/<link rel="preload" as="script" fetchPriority="low" href="\/_next\/static\/chunks\/[^"]+\.js"\/>/g) ?? [];
  for (const tag of preloads) out = out.replace(tag, "");
  const runtime = scripts.filter(([src]) => /\/webpack-[^/]+\.js$/.test(src));
  const page = scripts.filter(([src]) => src.startsWith(LANDING_CHUNK));
  if (scripts.length < 4 || runtime.length !== 1 || page.length !== 1 || !out.includes("</body>")) {
    throw new Error(
      `defer-hydration: unexpected markup in ${where} (${scripts.length} async chunk scripts, ${runtime.length} webpack runtime, ${page.length} landing page chunk). ` +
        "Next's output changed; update scripts/defer-hydration.mjs before shipping.",
    );
  }
  const loader = `<script ${MARK}>(${loadAfterFirstPaint.toString()})(${JSON.stringify(scripts)})</script>`;
  return { html: out.replace("</body>", `${loader}</body>`), scripts: scripts.length };
}

/** Next's prerendered landing HTML plus every adapter copy of it. */
async function landingCopies() {
  const found = [nextCopy];
  const walk = async (dir) => {
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.name.endsWith(".html") && (await readFile(full, "utf8")).includes(LANDING_CHUNK)) found.push(full);
    }
  };
  for (const dir of adapterOutputs) await walk(dir);
  return found;
}

for (const target of await landingCopies()) {
  const where = path.relative(process.cwd(), target);
  const html = await readFile(target, "utf8");
  if (html.includes(MARK)) {
    console.log(`defer-hydration: ${where} already done`);
    continue;
  }
  const result = deferScripts(html, where);
  await writeFile(target, result.html);
  console.log(`defer-hydration: ${where}: ${result.scripts} framework scripts now load after the first paint`);
}
