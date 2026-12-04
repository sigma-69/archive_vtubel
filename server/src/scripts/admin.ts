import { randomInt } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { loadConfig, loadEnvFileIfPresent } from "../config.js";
import { openDb } from "../db.js";
import { hashPassword, passwordPolicyError } from "../password.js";
import { audit, createUser } from "../services.js";
import { emailSchema, usernameSchema } from "../validators.js";

const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generatePassword(length = 22): string {
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

function parseFlags(args: string[]): Record<string, string> {
  const flags: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--") && args[i + 1] !== undefined) {
      flags[args[i].slice(2)] = args[i + 1];
      i++;
    }
  }
  return flags;
}

function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

async function main() {
  loadEnvFileIfPresent();
  const [command, ...rest] = process.argv.slice(2);
  const flags = parseFlags(rest);
  const config = loadConfig();
  const db = await openDb(config);

  if (command === "create") {
    const username = usernameSchema.safeParse(flags.username ?? process.env.SUPERADMIN_USERNAME);
    const email = emailSchema.safeParse(flags.email ?? process.env.SUPERADMIN_EMAIL);
    if (!username.success) fail("Cần --username hợp lệ (3-24 ký tự chữ/số/_).");
    if (!email.success) fail("Cần --email hợp lệ.");

    const existing = await db.get<{ username: string }>(
      "SELECT username FROM users WHERE role = 'superadmin'"
    );
    if (existing) fail(`Super admin đã tồn tại (${existing.username}). Dùng "npm run admin:reset" để đặt lại mật khẩu.`);

    const provided = flags.password ?? process.env.SUPERADMIN_PASSWORD;
    const password = provided ?? generatePassword();
    const policy = passwordPolicyError(password, { username: username.data, email: email.data });
    if (policy) fail(policy);

    const user = await createUser(db, {
      username: username.data,
      email: email.data,
      password,
      role: "superadmin",
    });
    await audit(db, user.id, "superadmin.create", String(user.id));
    console.log(`✓ Đã tạo super admin "${user.username}" (${db.kind}).`);

    if (!provided) {
      fs.mkdirSync(config.dataDir, { recursive: true });
      const file = path.join(config.dataDir, "superadmin-initial-password.txt");
      fs.writeFileSync(file, `username: ${user.username}\npassword: ${password}\n`, { mode: 0o600 });
      console.log(`  Mật khẩu ngẫu nhiên đã lưu tại: ${file}`);
      console.log("  Hãy đăng nhập, đổi mật khẩu rồi XÓA file này.");
    }
  } else if (command === "reset") {
    const username = usernameSchema.safeParse(flags.username);
    if (!username.success) fail("Cần --username của super admin.");
    const user = await db.get<{ id: number; username: string; email: string }>(
      "SELECT id, username, email FROM users WHERE username = ? COLLATE NOCASE AND role = 'superadmin'",
      username.data
    );
    if (!user) fail("Không tìm thấy super admin với tên đăng nhập này.");

    const provided = flags.password;
    const password = provided ?? generatePassword();
    const policy = passwordPolicyError(password, { username: user.username, email: user.email });
    if (policy) fail(policy);

    await db.run(
      "UPDATE users SET password_hash = ?, failed_logins = 0, locked_until = 0 WHERE id = ?",
      await hashPassword(password),
      user.id
    );
    await db.run("DELETE FROM sessions WHERE user_id = ?", user.id);
    await audit(db, user.id, "superadmin.reset", String(user.id));
    console.log(`✓ Đã đặt lại mật khẩu cho "${user.username}" (${db.kind}) và đăng xuất mọi phiên.`);
    if (!provided) {
      fs.mkdirSync(config.dataDir, { recursive: true });
      const file = path.join(config.dataDir, "superadmin-initial-password.txt");
      fs.writeFileSync(file, `username: ${user.username}\npassword: ${password}\n`, { mode: 0o600 });
      console.log(`  Mật khẩu mới đã lưu tại: ${file}`);
    }
  } else {
    fail('Lệnh không hợp lệ. Dùng: "npm run admin:create -- --username X --email Y" hoặc "npm run admin:reset -- --username X".');
  }
  db.close();
}

main().catch((err) => {
  console.error("✗", err instanceof Error ? err.message : err);
  process.exit(1);
});
