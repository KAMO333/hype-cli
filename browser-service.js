import { chromium } from "playwright";
import readline from "readline";
import { redactObject, redactCookies } from "./redact-utils.js";

function waitForEnter(message) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(message, () => {
      rl.close();
      resolve();
    });
  });
}

async function captureDevToolsCard(context, url, diagnostics) {
  const reportPage = await context.newPage();
  await reportPage.setViewportSize({ width: 1200, height: 200 });

  const escapeHtml = (str = "") =>
    String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  const networkRows = diagnostics.failedRequests
    .map(
      (r) => `
      <div class="row error">
        <span class="badge">${r.status || "NET"}</span>
        <span class="method">${escapeHtml(r.method)}</span>
        <span class="url">${escapeHtml(r.url)}</span>
        <span class="detail">${escapeHtml(r.statusText || r.failure || "")}</span>
      </div>`,
    )
    .join("");

  const consoleRows = [
    ...diagnostics.pageErrors.map(
      (e) =>
        `<div class="row error"><span class="badge">ERR</span> ${escapeHtml(e.message)}</div>`,
    ),
    ...diagnostics.consoleLogs.map(
      (c) =>
        `<div class="row ${c.type === "error" ? "error" : "warn"}"><span class="badge">${c.type.toUpperCase()}</span> ${escapeHtml(c.text)}</div>`,
    ),
  ].join("");

  const storageRows = [
    ...Object.entries(diagnostics.localStorage).map(
      ([k, v]) =>
        `<div class="row"><span class="key">local:${escapeHtml(k)}</span> <span class="val">${escapeHtml(v)}</span></div>`,
    ),
    ...Object.entries(diagnostics.sessionStorage).map(
      ([k, v]) =>
        `<div class="row"><span class="key">session:${escapeHtml(k)}</span> <span class="val">${escapeHtml(v)}</span></div>`,
    ),
  ].join("");

  const cookieRows = (diagnostics.cookies || [])
    .map((c) => {
      const flags = [c.httpOnly ? "HttpOnly" : "", c.secure ? "Secure" : ""]
        .filter(Boolean)
        .join(" · ");
      return `<div class="row"><span class="key">${escapeHtml(c.name)}</span> <span class="val">${escapeHtml(c.value)}</span>${flags ? ` <span class="detail">(${flags})</span>` : ""}</div>`;
    })
    .join("");

  const html = `<!DOCTYPE html>
  <html>
    <head>
      <style>
        body { margin: 0; padding: 28px; background: #0f172a; color: #e2e8f0; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 13px; }
        .header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
        h1 { font-size: 16px; margin: 0; color: #f8fafc; }
        .dots { display: flex; gap: 6px; }
        .dot { width: 10px; height: 10px; border-radius: 50%; }
        .dot.r { background: #ef4444; }
        .dot.y { background: #f59e0b; }
        .dot.g { background: #22c55e; }
        .url { color: #38bdf8; word-break: break-all; }
        .meta { color: #94a3b8; font-size: 12px; margin-bottom: 20px; }
        section { background: #1e293b; border: 1px solid #334155; border-radius: 8px; padding: 14px 16px; margin-bottom: 14px; }
        section:last-of-type { margin-bottom: 0; }
        h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: #94a3b8; margin: 0 0 10px; }
        .row { padding: 6px 8px; border-radius: 4px; margin-bottom: 4px; background: #0f172a; word-break: break-all; }
        .row:last-child { margin-bottom: 0; }
        .row.error { border-left: 3px solid #ef4444; color: #fca5a5; }
        .row.warn { border-left: 3px solid #f59e0b; color: #fde68a; }
        .badge { display: inline-block; padding: 1px 6px; border-radius: 3px; font-weight: 700; font-size: 11px; margin-right: 8px; background: #334155; color: #f8fafc; }
        .method { font-weight: 700; color: #f8fafc; margin-right: 8px; }
        .detail { color: #94a3b8; margin-left: 6px; }
        .key { color: #a78bfa; margin-right: 8px; }
        .val { color: #cbd5e1; }
        .empty { color: #64748b; font-style: italic; }
      </style>
    </head>
    <body>
      <div class="header">
        <h1>hype-cli DevTools Capture</h1>
        <div class="dots"><span class="dot r"></span><span class="dot y"></span><span class="dot g"></span></div>
      </div>
      <div class="meta">URL: <span class="url">${escapeHtml(url)}</span></div>
      <section>
        <h2>Network Failures (${diagnostics.failedRequests.length})</h2>
        ${networkRows || '<div class="empty">No failed network requests captured.</div>'}
      </section>
      <section>
        <h2>Console &amp; Runtime Errors (${diagnostics.pageErrors.length + diagnostics.consoleLogs.length})</h2>
        ${consoleRows || '<div class="empty">No console errors or warnings captured.</div>'}
      </section>
      <section>
        <h2>Application Storage (Redacted)</h2>
        ${storageRows || '<div class="empty">No localStorage or sessionStorage entries found.</div>'}
      </section>
      <section>
        <h2>Cookies (Redacted) (${(diagnostics.cookies || []).length})</h2>
        ${cookieRows || '<div class="empty">No cookies captured.</div>'}
      </section>
    </body>
  </html>`;

  await reportPage.setContent(html);
  const buffer = await reportPage.screenshot({ fullPage: true });
  await reportPage.close();
  return buffer.toString("base64");
}

export async function inspectUrl(url, options = {}) {
  const consoleLogs = [];
  const pageErrors = [];
  const failedRequests = [];

  console.log(
    `🌐 Launching ${options.headed ? "headed" : "headless"} Chromium...`,
  );

  const browser = await chromium.launch({ headless: !options.headed });

  try {
    const context = await browser.newContext();
    const page = await context.newPage();

    page.on("console", (msg) => {
      const type = msg.type();
      if (type === "error" || type === "warning") {
        consoleLogs.push({
          type,
          text: msg.text().slice(0, 500),
          location: msg.location(),
        });
      }
    });

    page.on("pageerror", (err) => {
      pageErrors.push({
        message: err.message,
        stack: err.stack ? err.stack.slice(0, 500) : "",
      });
    });

    page.on("response", async (res) => {
      if (res.status() >= 400) {
        let body = "";
        try {
          const text = await res.text();
          body = text.slice(0, 400);
        } catch {
          body = "[unreadable body]";
        }
        failedRequests.push({
          method: res.request().method(),
          url: res.url(),
          status: res.status(),
          statusText: res.statusText(),
          body,
        });
      }
    });

    page.on("requestfailed", (req) => {
      failedRequests.push({
        method: req.method(),
        url: req.url(),
        failure: req.failure()?.errorText || "unknown failure",
      });
    });

    console.log(`🔍 Navigating to ${url}...`);
    try {
      await page.goto(url, { waitUntil: "networkidle", timeout: 15000 });
    } catch {
      console.log(
        "⚠️ networkidle timed out, continuing with current page state...",
      );
      await page.waitForLoadState("domcontentloaded").catch(() => {});
    }

    if (options.headed) {
      await waitForEnter(
        "\n🔑 Log in and navigate to the broken state, then press Enter to capture... ",
      );
    }

    let storage = { localStorage: {}, sessionStorage: {} };
    try {
      await page.waitForLoadState("load", { timeout: 5000 }).catch(() => {});
      storage = await page.evaluate(() => {
        const ls = {};
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          ls[k] = localStorage.getItem(k);
        }
        const ss = {};
        for (let i = 0; i < sessionStorage.length; i++) {
          const k = sessionStorage.key(i);
          ss[k] = sessionStorage.getItem(k);
        }
        return { localStorage: ls, sessionStorage: ss };
      });
    } catch {
      console.log(
        "⚠️ Page navigated while reading storage, continuing without storage snapshot...",
      );
    }

    const cookies = await context.cookies();
    const screenshotBuffer = await page.screenshot({ fullPage: false });

    const diagnostics = {
      consoleLogs,
      pageErrors,
      failedRequests,
      localStorage: redactObject(storage.localStorage),
      sessionStorage: redactObject(storage.sessionStorage),
      cookies: redactCookies(cookies),
    };

    const devToolsCardBase64 = await captureDevToolsCard(
      context,
      page.url(),
      diagnostics,
    );

    return {
      url: page.url(),
      base64Image: screenshotBuffer.toString("base64"),
      devToolsCardBase64,
      diagnostics,
    };
  } finally {
    await browser.close();
  }
}
