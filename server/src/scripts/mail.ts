import { loadConfig, loadEnvFileIfPresent } from "../config.js";
import { createMailer } from "../mailer.js";

function parseFlags(args: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--") && args[i + 1] !== undefined) {
      out[args[i].slice(2)] = args[i + 1];
      i++;
    }
  }
  return out;
}

async function main() {
  loadEnvFileIfPresent();
  const flags = parseFlags(process.argv.slice(2));
  const config = loadConfig();
  const mailer = createMailer(config);

  console.log(`Mail driver:     ${mailer.driver}`);
  console.log(`Mail from:       ${config.mail.from}`);
  console.log(`Public app URL:  ${config.publicAppUrl}`);

  const health = await mailer.verifyConnection();
  console.log(`[${health.ok ? "OK" : "FAIL"}] ${health.detail}`);
  if (!health.ok) process.exit(1);

  if (flags.to) {
    await mailer.sendPasswordReset({
      to: flags.to,
      username: "test_account",
      resetUrl: `${config.publicAppUrl}/reset-password?token=demo-test-link-only`,
      ttlMinutes: Math.round(config.passwordResetTtlMs / 60_000),
    });
    console.log(`Sent verification email to ${flags.to}`);
  }
}

main().catch((err) => {
  console.error("Mail check failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
