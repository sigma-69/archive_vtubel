import { loadConfig, loadEnvFileIfPresent } from "../config.js";
import { openDb } from "../db.js";
import { MediaStorage } from "../storage.js";
import type { StorageProvider } from "../types.js";

function parseFlags(args: string[]): { flags: Record<string, string>; toggles: Set<string> } {
  const flags: Record<string, string> = {};
  const toggles = new Set<string>();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith("--")) continue;
    const name = arg.slice(2);
    const next = args[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags[name] = next;
      i++;
    } else {
      toggles.add(name);
    }
  }
  return { flags, toggles };
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isProvider(v: string | undefined): v is StorageProvider {
  return v === "local" || v === "r2" || v === "b2";
}

function fail(message: string): never {
  console.error(`Error: ${message}`);
  process.exit(1);
}

async function main() {
  loadEnvFileIfPresent();
  const [command, ...rest] = process.argv.slice(2);
  const { flags, toggles } = parseFlags(rest);
  const config = loadConfig();
  const db = openDb(config.dataDir);
  const storage = new MediaStorage(config);

  if (command === "status") {
    console.log(`Active artwork provider:   ${storage.artworkProvider}`);
    console.log(`Active community provider: ${storage.communityProvider}`);
    console.log(`Configured providers:      ${storage.configuredProviders().join(", ")}`);
    console.log("");

    const health = await storage.healthCheckAll();
    for (const [name, res] of Object.entries(health)) {
      console.log(`  [${res.ok ? "OK" : "FAIL"}] ${name}: ${res.detail}`);
    }
    console.log("");

    const artRows = db
      .prepare("SELECT storage_provider AS p, COUNT(*) AS c, COALESCE(SUM(bytes), 0) AS b FROM artworks GROUP BY storage_provider")
      .all() as unknown as Array<{ p: StorageProvider; c: number; b: number }>;
    const commRows = db
      .prepare(
        "SELECT storage_provider AS p, COUNT(*) AS c, COALESCE(SUM(image_bytes), 0) AS b FROM community_posts WHERE has_image = 1 GROUP BY storage_provider"
      )
      .all() as unknown as Array<{ p: StorageProvider; c: number; b: number }>;

    for (const provider of ["local", "r2", "b2"] as const) {
      const a = artRows.find((r) => r.p === provider);
      const c = commRows.find((r) => r.p === provider);
      const totalBytes = Number(a?.b ?? 0) + Number(c?.b ?? 0);
      console.log(
        `  ${provider.padEnd(6)} -> artworks=${a?.c ?? 0}, community=${c?.c ?? 0}, total=${formatMb(totalBytes)}`
      );
    }
    db.close();
    return;
  }

  if (command === "migrate") {
    const from = flags.from;
    const to = flags.to;
    const scope = flags.type ?? "all";
    const deleteSource = toggles.has("delete-source");

    if (!isProvider(from) || !isProvider(to) || from === to) {
      fail('Usage: npm run storage:migrate -- --from local --to r2 [--type artworks|community|all] [--delete-source]');
    }
    if (!storage.hasProvider(from)) fail(`Source provider "${from}" is not configured in server/.env.`);
    if (!storage.hasProvider(to)) fail(`Target provider "${to}" is not configured in server/.env.`);

    let migrated = 0;
    let skipped = 0;

    if (scope === "all" || scope === "artworks") {
      const rows = db
        .prepare("SELECT id, file_key, has_original FROM artworks WHERE storage_provider = ?")
        .all(from) as unknown as Array<{ id: string; file_key: string; has_original: number }>;
      const updateArt = db.prepare("UPDATE artworks SET storage_provider = ? WHERE id = ?");

      for (const row of rows) {
        const full = await storage.readBuffer(from, row.file_key, "full");
        const thumb = await storage.readBuffer(from, row.file_key, "thumb");
        if (!full || !thumb) {
          console.warn(`  [SKIP] artwork ${row.id}: missing source file on ${from}`);
          skipped++;
          continue;
        }
        const original = row.has_original
          ? (await storage.readBuffer(from, row.file_key, "original")) ?? undefined
          : undefined;
        await storage.putMedia(to, row.file_key, { full, thumb, original });
        updateArt.run(to, row.id);
        if (deleteSource) await storage.deleteMedia(from, row.file_key);
        migrated++;
      }
    }

    if (scope === "all" || scope === "community") {
      const rows = db
        .prepare("SELECT id, file_key FROM community_posts WHERE has_image = 1 AND file_key IS NOT NULL AND storage_provider = ?")
        .all(from) as unknown as Array<{ id: string; file_key: string }>;
      const updateComm = db.prepare("UPDATE community_posts SET storage_provider = ? WHERE id = ?");

      for (const row of rows) {
        const full = await storage.readBuffer(from, row.file_key, "full");
        const thumb = await storage.readBuffer(from, row.file_key, "thumb");
        if (!full || !thumb) {
          console.warn(`  [SKIP] community post ${row.id}: missing source file on ${from}`);
          skipped++;
          continue;
        }
        await storage.putMedia(to, row.file_key, { full, thumb });
        updateComm.run(to, row.id);
        if (deleteSource) await storage.deleteMedia(from, row.file_key);
        migrated++;
      }
    }

    console.log(`Migration complete (${from} -> ${to}): migrated=${migrated}, skipped=${skipped}`);
    db.close();
    return;
  }

  db.close();
  fail('Unknown command. Use "npm run storage:status" or "npm run storage:migrate -- --from local --to r2".');
}

main().catch((err) => {
  console.error("Storage script failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
