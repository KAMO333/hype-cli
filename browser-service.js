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

    return {
      url: page.url(),
      base64Image: screenshotBuffer.toString("base64"),
      diagnostics: {
        consoleLogs,
        pageErrors,
        failedRequests,
        localStorage: redactObject(storage.localStorage),
        sessionStorage: redactObject(storage.sessionStorage),
        cookies: redactCookies(cookies),
      },
    };
  } finally {
    await browser.close();
  }
}
