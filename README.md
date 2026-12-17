# hype-cli 🚀

An interactive Node.js CLI tool that transforms your local Git commits, terminal logs, and live browser DevTools errors into engaging, recruiter-ready LinkedIn posts using Google's Gemini AI.

Built to automate the "Build in Public" workflow, `hype-cli` analyzes your code changes, screenshots, and runtime diagnostics, extracts the engineering lesson and business value, and formats the output according to the [Crushing Digital](https://www.youtube.com/@CrushingDigital) developer marketing framework, all without leaving the terminal.

## ✨ Features

- **🤖 AI-Powered Analysis:** Uses `gemini-3.5-flash` (with automatic failover to `gemini-3.5-flash-lite` and `gemini-2.5-flash`) to analyze Git diffs, terminal screenshots, and browser DevTools diagnostics.
- **🎯 Recruiter-Optimized Formatting:** Generates authentic, journal-style LinkedIn posts tailored for tech recruiters and hiring managers, with primary hashtags placed in the opening sentence and 3 specific technical tags at the bottom.
- **🕹️ Interactive Commit Selection (`generate`):** Uses `@inquirer/prompts` to let you scroll through your recent Git commit history and select exactly which change you want to post about.
- **📸 Automated Code Snippets:** Extracts the strongest contiguous block of code (the "Hero Snippet", up to 30 lines), URL encodes it, and launches [Carbon](https://carbon.now.sh/) in your browser for a shareable image.
- **🖥️ Multimodal Terminal Capture (`capture`):** Reads piped terminal output via `stdin` alongside a desktop screenshot to generate posts directly from build errors, test runs, or CLI output.
- **🌐 Live Browser & DevTools Inspector (`inspect`):** Uses Playwright to navigate to public or authenticated routes (via `--headed`), collect console errors, runtime exceptions, failed network requests, `localStorage`, `sessionStorage`, and cookies, generate a concise root-cause diagnosis, and render a clean dark-mode DevTools-style error card PNG (`*-devtools.png`).
- **🔎 Browser-to-Codebase Linking (`--code`):** Opt-in source code locator (`code-locator.js`) that maps stack traces, console error locations, and failing API pathnames back to your local project files, passes the matched snippet to Gemini for deeper diagnosis, and opens the culprit block in Carbon.
- **📋 Frictionless DX:** Automatically copies the generated LinkedIn text directly to your OS clipboard and saves generated screenshots to `~/hype-assets/`.
- **🛡️ Secure & Multi-Repo Safe:** Dynamically reads your local `git config user.name` at runtime to extract only _your_ commits. Your Gemini API key is stored safely in your global home directory (`~/.hype-cli.json`), isolated from your repositories. Sensitive keys in browser storage and cookies matching `/token|auth|secret|key|password|cookie|session|jwt/i` are masked as `[REDACTED]` before being sent to Gemini or rendered on the DevTools card, and `--code` skips `.env` files while redacting obvious inline secret assignments.

## 🛠️ Tech Stack

- **Engine:** Node.js (ESM)
- **CLI Framework:** [Commander.js](https://www.npmjs.com/package/commander)
- **Interactive UI:** [@inquirer/prompts](https://www.npmjs.com/package/@inquirer/prompts)
- **Browser Automation:** [Playwright](https://playwright.dev/)
- **Screen Capture:** [screenshot-desktop](https://www.npmjs.com/package/screenshot-desktop)
- **AI SDK:** [@google/generative-ai](https://www.npmjs.com/package/@google/generative-ai)
- **Utilities:** [clipboardy](https://www.npmjs.com/package/clipboardy), [open](https://www.npmjs.com/package/open)

## ⚙️ Prerequisites

- [Node.js](https://nodejs.org/) (v18 or higher recommended)
- Git installed and configured locally
- A free [Google Gemini API Key](https://aistudio.google.com/app/apikey)
- Playwright Chromium browser binaries (installed via `npx playwright install chromium` when using `inspect`)

## 🚀 Installation

Install the CLI globally via npm:

```bash
npm install -g @kamo333/hype-cli
```

If you plan to use the `inspect` command, ensure Chromium is installed for Playwright:

```bash
npx playwright install chromium
```

## 🔐 Authentication

Before generating your first post, save your Gemini API key to your machine. You only need to do this once.

```bash
hype-cli auth <your_gemini_api_key_here>
```

This writes your key to `~/.hype-cli.json` in your home directory, keeping it out of your project folders.

## 💻 Usage

### 1. Generate a Post from Git Commits (`generate`)

Navigate to any local Git repository where you have recently committed code and run:

```bash
hype-cli generate --days 5
```

- `-d, --days <number>`: Number of days to look back in Git history (default: 3).

**Workflow:**

1. The CLI scans the repo for your commits over the last X days.
2. Select the commit you want to highlight using your arrow keys.
3. Gemini analyzes the diff, prints the post to your terminal, and copies it to your clipboard.
4. Your browser opens Carbon with the extracted code snippet ready to export.

### 2. Capture Terminal Output & Screen (`capture`)

Pipe command output (including stderr with `2>&1`) into `hype-cli capture --terminal`:

```bash
npm run build 2>&1 | hype-cli capture --terminal
```

- `-t, --terminal`: Read piped terminal output via `stdin` and echo it to the screen before taking a desktop screenshot.

**Workflow:**

1. The CLI collects the piped logs and snaps a desktop screenshot.
2. Both the text and screenshot are sent to Gemini for multimodal analysis.
3. The raw screenshot is saved to `~/hype-assets/hype-capture-<timestamp>.png` and the LinkedIn post is copied to your clipboard.

### 3. Inspect a Live URL & Diagnose Bugs (`inspect`)

Run Playwright against any public or local URL:

```bash
hype-cli inspect https://example.com
```

For authenticated or protected routes, pass `--headed` to open a visible Chromium window:

```bash
hype-cli inspect https://your-app.com/login --headed
```

To trace browser errors back to your local codebase and open the culprit snippet in Carbon, pass `--code` (and optionally `--cwd` if your terminal isn't already inside the project folder):

```bash
hype-cli inspect http://localhost:5173 --code --cwd ~/Projects/your-app
```

**Options:**

- `--headed`: Launch a visible browser window so you can log in and navigate to the exact state you want to capture, then press Enter in the terminal to trigger capture.
- `--code`: Scan the local codebase for matching file/line clues from runtime stack traces, console error locations, or failing API pathnames, send the matched snippet to Gemini, and open the culprit block in Carbon.
- `--cwd <path>`: Project directory to scan when using `--code` (defaults to the current working directory).

**Workflow:**

1. Playwright attaches listeners for console errors/warnings, uncaught page errors, failed requests (status >= 400), and network-level failures before navigating.
2. It snapshots `localStorage`, `sessionStorage`, and cookies (redacting sensitive values via `redact-utils.js`).
3. If `--code` is enabled, `code-locator.js` searches the target directory (skipping `node_modules`, `.git`, `dist`, `build`, and `.env*` files) for a matching source snippet and redacts obvious inline secrets.
4. It saves two images to `~/hype-assets/`:
   - Page screenshot: `hype-inspect-<timestamp>.png`
   - DevTools-style summary card: `hype-inspect-<timestamp>-devtools.png`
5. Gemini prints both a concise **Diagnosis** and a ready-to-post **LinkedIn Post**, copying the post to your clipboard.
6. If `--code` matched a snippet and Gemini returned a `hero_snippet`, Carbon opens automatically in your browser.

## 🔖 Versioning & Maintenance

This repository includes a lightweight `bump-version.js` script that updates the version string in both `package.json` and `index.js` together.

**Manual bumps:**

```bash
npm run bump        # patch (e.g., 1.0.0 -> 1.0.1)
npm run bump:minor  # minor (e.g., 1.0.1 -> 1.1.0)
npm run bump:major  # major (e.g., 1.1.0 -> 2.0.0)
```

**Automatic patch bump on commit (optional local Git hook):**

```bash
cat << 'EOF' > .git/hooks/pre-commit
#!/bin/sh
node bump-version.js patch
git add package.json index.js
EOF
chmod +x .git/hooks/pre-commit
```

Because `.git/hooks/` is local to your machine and not tracked by Git, re-run this setup after cloning the repository on a new machine.

## 📄 License

This project is licensed under the ISC License.
