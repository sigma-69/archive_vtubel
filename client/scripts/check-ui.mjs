import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.resolve(__dirname, "..", "src");

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
    } else if (/\.(tsx|ts)$/.test(entry.name) && !entry.name.endsWith(".bak-otp")) {
      out.push(full);
    }
  }
  return out;
}

const files = walk(SRC_DIR);
const violations = [];

// Verify global zero-layout-shift CSS invariants in src/index.css
const indexCssPath = path.join(SRC_DIR, "index.css");
const indexCss = fs.readFileSync(indexCssPath, "utf8");
if (!/scrollbar-gutter:\s*stable\b/.test(indexCss)) {
  violations.push("index.css — Missing `scrollbar-gutter: stable` on html (causes horizontal header shift across short/tall tabs).");
}
if (!/html\s+body\[data-scroll-locked\]/.test(indexCss)) {
  violations.push("index.css — Missing `html body[data-scroll-locked]` override (Radix scroll-lock will double-compensate margin-right).");
}
if (/body\s*\{[^}]*overflow-x:\s*hidden\b/s.test(indexCss)) {
  violations.push("index.css — Use `overflow-x: clip` instead of `overflow-x: hidden` on body so `position: sticky` stays intact.");
}

for (const file of files) {
  const rel = path.relative(SRC_DIR, file).replace(/\\/g, "/");
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;
    if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;

    if (/<select\b/.test(line)) {
      violations.push(`${rel}:${lineNo} — Raw <select> detected. Use @/components/ui/select (Radix Select).`);
    }

    if (/type=["']checkbox["']/i.test(line)) {
      violations.push(`${rel}:${lineNo} — Raw checkbox detected. Use @/components/ui/switch (Radix Switch).`);
    }

    if (/type=["']range["']/i.test(line)) {
      violations.push(`${rel}:${lineNo} — Raw range slider detected. Use segmented buttons or Radix Slider.`);
    }

    if (/\bwindow\.(confirm|alert|prompt)\s*\(/.test(line)) {
      violations.push(`${rel}:${lineNo} — Native window.confirm/alert/prompt detected. Use @/components/ConfirmDialog or sonner toast.`);
    }

    if (/\b(w-screen|100vw)\b/.test(line)) {
      violations.push(`${rel}:${lineNo} — Avoid w-screen / 100vw (ignores scrollbar-gutter on Windows). Use w-full or 100%.`);
    }

    if ((rel.startsWith("pages/") || rel === "components/PageShell.tsx") && /\boverflow-x-hidden\b/.test(line)) {
      violations.push(`${rel}:${lineNo} — Use overflow-x-clip instead of overflow-x-hidden so sticky elements remain functional.`);
    }

    if (rel.startsWith("pages/") && /<main\b[^>]*\bmax-w-(4xl|5xl)\b/.test(line)) {
      violations.push(`${rel}:${lineNo} — Inner page uses non-standard main width. Use <PageShell> (max-w-6xl).`);
    }

    if (
      (rel === "pages/UploadPage.tsx" || rel === "i18n/translations.ts") &&
      /\b12\s?MB\b/i.test(line)
    ) {
      violations.push(`${rel}:${lineNo} — Hardcoded 12MB upload limit found. Read maxUploadMb dynamically from /api/settings/public.`);
    }
  });
}

if (violations.length > 0) {
  console.error("UI Design System Guard failed:\n");
  for (const v of violations) console.error(`  - ${v}`);
  console.error(`\nFound ${violations.length} UI consistency violation(s).`);
  process.exit(1);
}

console.log(`UI Design System Guard passed (${files.length} files + index.css checked, 0 violations).`);
