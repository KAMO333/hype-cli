import fs from "fs";
import path from "path";

const IGNORE_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  ".next",
  "coverage",
  "out",
]);

const ALLOWED_EXTENSIONS = new Set([
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".mjs",
  ".cjs",
  ".vue",
  ".svelte",
]);

const SECRET_LINE_PATTERN =
  /(api[_-]?key|secret|token|password|auth[_-]?header|bearer)\s*[:=]\s*['"`][^'"`]+['"`]/gi;

function sanitizeSnippet(text) {
  return text.replace(SECRET_LINE_PATTERN, (match, key) => {
    const separator = match.includes(":") ? ":" : "=";
    return `${key}${separator} "[REDACTED]"`;
  });
}

function getSlice(filePath, targetLine, radius = 12) {
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    const lines = raw.split("\n");
    const start = Math.max(0, targetLine - 1 - radius);
    const end = Math.min(lines.length, targetLine + radius);
    return sanitizeSnippet(lines.slice(start, end).join("\n"));
  } catch {
    return "";
  }
}

function walkFiles(dir, results = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return results;
  }

  for (const entry of entries) {
    if (entry.name.startsWith(".env") || IGNORE_DIRS.has(entry.name)) {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(fullPath, results);
    } else if (ALLOWED_EXTENSIONS.has(path.extname(entry.name))) {
      results.push(fullPath);
    }
  }
  return results;
}

function extractClues(diagnostics) {
  const fileLineClues = [];
  const routeClues = [];

  for (const err of diagnostics.pageErrors || []) {
    if (!err.stack) continue;
    const matches = err.stack.matchAll(
      /([\w\-./\\]+\.(?:js|jsx|ts|tsx|mjs|cjs)):(\d+)/g,
    );
    for (const m of matches) {
      if (!m[1].includes("node_modules")) {
        fileLineClues.push({
          fileName: path.basename(m[1]),
          line: Number(m[2]),
          reason: `Runtime error stack trace: ${err.message}`,
        });
      }
    }
  }

  for (const log of diagnostics.consoleLogs || []) {
    if (log.location?.url && log.location.lineNumber) {
      const urlPath = log.location.url.split("?")[0];
      const base = path.basename(urlPath);
      if (base && /\.(js|jsx|ts|tsx|mjs|cjs)$/.test(base)) {
        fileLineClues.push({
          fileName: base,
          line: log.location.lineNumber + 1,
          reason: `Console ${log.type}: ${log.text.slice(0, 120)}`,
        });
      }
    }
  }

  for (const req of diagnostics.failedRequests || []) {
    try {
      const parsed = new URL(req.url);
      if (parsed.pathname && parsed.pathname !== "/") {
        routeClues.push({
          pathname: parsed.pathname,
          reason: `Failed ${req.method} request (${req.status || req.failure})`,
        });
      }
    } catch {
      // Ignore malformed URLs
    }
  }

  return { fileLineClues, routeClues };
}

export function locateCulpritCode(diagnostics, rootDir = process.cwd()) {
  const { fileLineClues, routeClues } = extractClues(diagnostics);
  if (fileLineClues.length === 0 && routeClues.length === 0) {
    return null;
  }

  const files = walkFiles(rootDir);

  // 1. Prefer direct file + line matches from stack traces or console locations
  for (const clue of fileLineClues) {
    const match = files.find((f) => path.basename(f) === clue.fileName);
    if (match) {
      const snippet = getSlice(match, clue.line);
      if (snippet) {
        return {
          file: path.relative(rootDir, match),
          line: clue.line,
          matchReason: clue.reason,
          snippet,
        };
      }
    }
  }

  // 2. Fallback: search for failing API pathnames inside source files
  for (const clue of routeClues) {
    for (const file of files) {
      try {
        const content = fs.readFileSync(file, "utf8");
        const lines = content.split("\n");
        const idx = lines.findIndex((line) => line.includes(clue.pathname));
        if (idx !== -1) {
          return {
            file: path.relative(rootDir, file),
            line: idx + 1,
            matchReason: clue.reason,
            snippet: getSlice(file, idx + 1),
          };
        }
      } catch {
        continue;
      }
    }
  }

  return null;
}
