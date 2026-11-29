import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";

const N = 32768;
const R = 8;
const P = 1;
const KEYLEN = 64;
const MAXMEM = 128 * 1024 * 1024;

function derive(password: string, salt: Buffer, n: number, r: number, p: number, keylen: number) {
  return new Promise<Buffer>((resolve, reject) => {
    scryptCb(
      password.normalize("NFKC"),
      salt,
      keylen,
      { N: n, r, p, maxmem: MAXMEM },
      (err, key) => (err ? reject(err) : resolve(key))
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, N, R, P, KEYLEN);
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (!Number.isInteger(n) || !Number.isInteger(r) || !Number.isInteger(p)) return false;
  const salt = Buffer.from(parts[4], "base64");
  const expected = Buffer.from(parts[5], "base64");
  if (expected.length === 0) return false;
  try {
    const actual = await derive(password, salt, n, r, p, expected.length);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | null = null;

/** Burns the same CPU as a real verification so unknown users are not distinguishable by timing. */
export async function verifyAgainstDummy(password: string): Promise<void> {
  dummyHash ??= hashPassword(randomBytes(12).toString("hex"));
  await verifyPassword(password, await dummyHash);
}

const COMMON_PASSWORDS = new Set([
  "password123",
  "password1234",
  "1234567890",
  "12345678910",
  "qwertyuiop",
  "qwerty12345",
  "iloveyou123",
  "letmein1234",
  "admin12345",
  "welcome1234",
  "abcdefghij",
  "0123456789",
  "1q2w3e4r5t",
  "passw0rd123",
  "changeme123",
]);

export function passwordPolicyError(
  password: string,
  ctx: { username?: string; email?: string }
): string | null {
  if (password.length < 10) return "Mật khẩu phải có ít nhất 10 ký tự.";
  if (password.length > 128) return "Mật khẩu tối đa 128 ký tự.";
  if (/^(.)\1+$/.test(password)) return "Mật khẩu quá đơn giản.";
  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower)) return "Mật khẩu này quá phổ biến, hãy chọn mật khẩu khác.";
  if (ctx.username && ctx.username.length >= 3 && lower.includes(ctx.username.toLowerCase())) {
    return "Mật khẩu không được chứa tên đăng nhập.";
  }
  const local = ctx.email?.split("@")[0]?.toLowerCase();
  if (local && local.length >= 4 && lower.includes(local)) {
    return "Mật khẩu không được chứa phần đầu của email.";
  }
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(password)).length;
  if (classes < 2 && password.length < 16) {
    return "Hãy kết hợp ít nhất 2 loại ký tự (chữ, số, ký hiệu) hoặc dùng cụm từ dài từ 16 ký tự.";
  }
  return null;
}
