import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { after, before, describe, it } from "node:test";
import sharp from "sharp";
import { loadConfig } from "../src/config.js";
import { openDb } from "../src/db.js";
import type { StorageDriver } from "../src/storage.js";
import type { StorageProvider } from "../src/types.js";
import {
  Client,
  lastOtp,
  makeJpeg,
  makePng,
  makeWebp,
  pngHeaderBomb,
  rawRequest,
  seedSuperadmin,
  startServer,
  STRONG,
  type TestServer,
} from "./helpers.js";

const ADMIN_PASS = "Adm1n-Pass-Phrase-2026!";

let srv: TestServer;
let admin: Client;
let alice: Client;
let bob: Client;
let aliceArtId = "";

async function fileKeyOf(id: string): Promise<string> {
  const row = await srv.db.get<{ file_key: string }>("SELECT file_key FROM artworks WHERE id = ?", id);
  return row!.file_key;
}
const uploadsDir = () => path.join(srv.dataDir, "uploads");

before(async () => {
  srv = await startServer();
  await seedSuperadmin(srv, ADMIN_PASS);
  admin = new Client(srv);
  assert.equal((await admin.login("kiki_owner", ADMIN_PASS)).status, 200);

  alice = new Client(srv);
  bob = new Client(srv);
  const regAlice = await alice.register("alice_w", "alice@example.com", STRONG);
  const regBob = await bob.register("bob_w", "bob@example.com", STRONG);
  assert.equal(regAlice.status, 201);
  assert.equal(regBob.status, 201);
  assert.equal(regAlice.body.user.role, "user");
  assert.equal(regAlice.body.user.isArtist, false);
  assert.equal(
    (await admin.post(`/api/admin/users/${regAlice.body.user.id}/role`, { isArtist: true, verified: false }))
      .status,
    200
  );
  assert.equal(
    (await admin.post(`/api/admin/users/${regBob.body.user.id}/role`, { isArtist: true, verified: false }))
      .status,
    200
  );

  const up = await alice.upload(await makePng(), { fields: { title: "Alice private pending" } });
  assert.equal(up.status, 201, up.text);
  aliceArtId = up.body.item.id;
});

after(async () => {
  await srv.close();
});

// =============================================================================================
describe("A. Security headers, transport & error hygiene", () => {
  it("API responses carry a strict CSP (self-only, no framing, no plugins)", async () => {
    const res = await new Client(srv).get("/api/health");
    const csp = res.headers.get("content-security-policy") ?? "";
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.match(csp, /object-src 'none'/);
    assert.match(csp, /base-uri 'self'/);
    assert.doesNotMatch(csp, /unsafe-eval/);
    assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
  });

  it("sets nosniff / no-referrer / frame protection, hides X-Powered-By, no-store on API", async () => {
    const res = await new Client(srv).get("/api/health");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("referrer-policy"), "no-referrer");
    assert.ok(res.headers.get("x-frame-options"));
    assert.equal(res.headers.get("x-powered-by"), null);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.equal(res.headers.get("cross-origin-resource-policy"), "same-origin");
  });

  it("session cookie is HttpOnly + SameSite=Strict + Path=/ and holds no user data", async () => {
    const c = new Client(srv);
    const res = await c.post("/api/auth/login", { identifier: "alice_w", password: STRONG });
    const setCookie = res.headers.getSetCookie().find((s) => s.startsWith("sid=")) ?? "";
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Strict/i);
    assert.match(setCookie, /Path=\//i);
    assert.doesNotMatch(setCookie, /alice/i);
  });

  it("rejects forged Host headers (DNS-rebinding defence)", async () => {
    const res = await rawRequest(srv, { path: "/api/health", headers: { Host: "evil.example.com" } });
    assert.equal(res.status, 403);
  });

  it("does not enable CORS for foreign origins and refuses preflight", async () => {
    const res = await new Client(srv).get("/api/artworks", { headers: { origin: "https://evil.example" } });
    assert.equal(res.headers.get("access-control-allow-origin"), null);
    assert.equal(res.headers.get("access-control-allow-credentials"), null);
    const pre = await rawRequest(srv, {
      path: "/api/auth/login",
      method: "OPTIONS",
      headers: {
        Host: srv.host,
        Origin: "https://evil.example",
        "Access-Control-Request-Method": "POST",
      },
    });
    assert.equal(pre.headers["access-control-allow-origin"], undefined);
  });

  it("unknown routes, malformed JSON and server errors never leak stack traces or paths", async () => {
    const c = new Client(srv);
    const r404 = await c.get("/api/does-not-exist");
    assert.equal(r404.status, 404);
    const bad = await c.request("POST", "/api/auth/login", { rawBody: "{not json" });
    assert.equal(bad.status, 400);
    for (const r of [r404, bad]) {
      assert.doesNotMatch(r.text, /\bat\s+\S+\s+\(|node_modules|\.ts:\d+|C:\\|\/home\//);
      assert.ok(r.body?.error?.code);
    }
  });

  it("rejects oversized JSON bodies (DoS guard)", async () => {
    const res = await new Client(srv).post("/api/auth/login", {
      identifier: "x",
      password: "y".repeat(60_000),
    });
    assert.equal(res.status, 413);
  });
});

// =============================================================================================
describe("B. Registration", () => {
  it("rejects weak / common / self-referential passwords", async () => {
    const cases: Array<[string, string]> = [
      ["short1", "Ab1!"],
      ["usera1", "password123"],
      ["userb1", "aaaaaaaaaaaa"],
      ["wonderland", "Xwonderland99!"],
      ["userc1", "lowercaseonl"],
    ];
    for (const [username, password] of cases) {
      const res = await new Client(srv).register(username, `${username}@example.com`, password);
      assert.equal(res.status, 400, `${password} should be rejected`);
      assert.ok(res.body.error.fields?.password, `${password}: expects password field error`);
    }
  });

  it("accepts a long single-class passphrase (length beats complexity rules)", async () => {
    const res = await new Client(srv).register("passphrase_u", "passphrase@example.com", "correcthorsebatterystaple");
    assert.equal(res.status, 201, res.text);
  });

  it("rejects malformed usernames and emails", async () => {
    const badNames = ["ab", "has space", "tên_việt", "<script>alert(1)</script>", "a".repeat(40), "../etc"];
    for (const name of badNames) {
      const res = await new Client(srv).register(name, "x@example.com", STRONG);
      assert.equal(res.status, 400, `username ${name}`);
    }
    for (const email of ["nope", "a@b", "x".repeat(300) + "@example.com", ""]) {
      const res = await new Client(srv).register("valid_name", email, STRONG);
      assert.equal(res.status, 400, `email ${email.slice(0, 20)}`);
    }
  });

  it("blocks reserved / impersonation usernames", async () => {
    for (const name of ["admin", "superadmin", "MyAdmin1", "Official_Kiki", "ModeratorX", "root", "support"]) {
      const res = await new Client(srv).register(name, `${name}@example.com`, STRONG);
      assert.equal(res.status, 400, name);
    }
  });

  it("mass assignment: role/status/id fields are refused and no extra superadmin appears", async () => {
    const attempts = [
      { role: "superadmin" },
      { status: "active", role: "superadmin" },
      { id: 1 },
      { isAdmin: true },
    ];
    for (const extra of attempts) {
      const res = await new Client(srv).post("/api/auth/register", {
        username: "mass_user",
        email: "mass@example.com",
        password: STRONG,
        ...extra,
      });
      assert.equal(res.status, 400);
    }
    const count = (await srv.db.get<{ c: number }>("SELECT COUNT(*) AS c FROM users WHERE role='superadmin'"))!;
    assert.equal(count.c, 1);
    assert.equal(await srv.db.get("SELECT 1 FROM users WHERE username='mass_user'"), undefined);
  });

  it("the database itself forbids a second superadmin", async () => {
    await assert.rejects(() =>
      srv.db.run(
        "INSERT INTO users (username,email,password_hash,role,created_at) VALUES ('x_two','x2@example.com','h','superadmin',1)"
      )
    );
  });

  it("rejects duplicate username (case-insensitive) and duplicate email", async () => {
    const dupName = await new Client(srv).register("ALICE_W", "other@example.com", STRONG);
    assert.equal(dupName.status, 409);
    const dupMail = await new Client(srv).register("other_name", "ALICE@EXAMPLE.COM", STRONG);
    assert.equal(dupMail.status, 409);
  });

  it("type confusion (objects/arrays/numbers instead of strings) is a 400, never a 500", async () => {
    const c = new Client(srv);
    const payloads: unknown[] = [
      { username: { $ne: null }, email: "a@example.com", password: STRONG },
      { username: "type_user", email: ["a@example.com"], password: STRONG },
      { username: "type_user", email: "t@example.com", password: { $gt: "" } },
      { username: "type_user", email: "t@example.com", password: 1234567890123 },
      [],
      "string",
      null,
    ];
    for (const p of payloads) {
      const res = await c.post("/api/auth/register", p);
      assert.equal(res.status, 400, JSON.stringify(p));
    }
  });

  it("stores only a salted scrypt hash and a lower-cased email", async () => {
    const row = (await srv.db.get<any>("SELECT * FROM users WHERE username = 'alice_w'"))!;
    assert.match(row.password_hash, /^scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    assert.ok(!row.password_hash.includes(STRONG));
    assert.equal(row.email, "alice@example.com");
  });
});

// =============================================================================================
describe("C. Login, lockout & session lifecycle", () => {
  it("login works by username or email and never returns secrets", async () => {
    const a = new Client(srv);
    const res = await a.login("alice_w", STRONG);
    assert.equal(res.status, 200);
    assert.equal(res.body.user.username, "alice_w");
    assert.ok(!/password|hash/i.test(res.text));
    const b = await new Client(srv).login("ALICE@example.com", STRONG);
    assert.equal(b.status, 200);
  });

  it("identical response for unknown user vs wrong password (no account enumeration)", async () => {
    const unknown = await new Client(srv).login("ghost_user_zz", "WrongPass-1234!");
    const wrong = await new Client(srv).login("bob_w", "WrongPass-1234!");
    assert.equal(unknown.status, 401);
    assert.equal(wrong.status, 401);
    assert.deepEqual(unknown.body, wrong.body);
  });

  it("timing of unknown-user vs known-user failures is comparable (dummy hash)", async () => {
    await new Client(srv).register("timing_u", "timing@example.com", STRONG);
    const time = async (id: string) => {
      const samples: number[] = [];
      for (let i = 0; i < 3; i++) {
        const t = performance.now();
        await new Client(srv).login(id, "WrongPass-1234!");
        samples.push(performance.now() - t);
      }
      return samples.sort((a, b) => a - b)[1];
    };
    const known = await time("timing_u");
    const unknown = await time("nobody_here_x");
    const ratio = unknown / known;
    assert.ok(ratio > 0.4 && ratio < 2.5, `timing ratio ${ratio.toFixed(2)} (known ${known.toFixed(0)}ms / unknown ${unknown.toFixed(0)}ms)`);
  });

  it("account locks after 5 failures — even the correct password is refused — then recovers", async () => {
    await new Client(srv).register("carol_w", "carol@example.com", STRONG);
    for (let i = 0; i < 5; i++) {
      assert.equal((await new Client(srv).login("carol_w", "WrongPass-1234!")).status, 401);
    }
    const locked = await new Client(srv).login("carol_w", STRONG);
    assert.equal(locked.status, 401);
    await srv.db.run("UPDATE users SET locked_until = 0 WHERE username = 'carol_w'");
    assert.equal((await new Client(srv).login("carol_w", STRONG)).status, 200);
  });

  it("SQL-injection style identifiers just fail to authenticate (401), never 500", async () => {
    const payloads = ["' OR '1'='1", "alice_w'--", '" OR ""="', "%", "*", "alice_w' UNION SELECT 1--", "\\"];
    for (const p of payloads) {
      const res = await new Client(srv).login(p, "' OR '1'='1");
      assert.equal(res.status, 401, p);
    }
    assert.ok(((await srv.db.get<{ c: number }>("SELECT COUNT(*) AS c FROM users"))!).c >= 3);
  });

  it("logout destroys the session server-side (replaying the old cookie fails)", async () => {
    const c = new Client(srv);
    await c.login("alice_w", STRONG);
    const stolen = c.cookieHeader();
    assert.equal((await c.post("/api/auth/logout")).status, 200);
    const replay = await new Client(srv).get("/api/auth/me", { headers: { cookie: stolen } });
    assert.equal(replay.body.user, null);
    const protectedCall = await new Client(srv).get("/api/me/artworks", { headers: { cookie: stolen } });
    assert.equal(protectedCall.status, 401);
  });

  it("session tokens are long, unique, and only their SHA-256 is stored", async () => {
    const tokens = new Set<string>();
    for (let i = 0; i < 4; i++) {
      const c = new Client(srv);
      await c.login("bob_w", STRONG);
      const token = c.cookies.get("sid")!;
      assert.ok(token.length >= 40);
      tokens.add(token);
      const stored = await srv.db.get("SELECT 1 FROM sessions WHERE id = ?", token);
      assert.equal(stored, undefined, "raw token must not be stored");
    }
    assert.equal(tokens.size, 4);
  });

  it("session fixation: an attacker-chosen sid is never adopted", async () => {
    const c = new Client(srv);
    c.cookies.set("sid", "attacker_chosen_session_value_1234567890abcdef");
    await c.login("alice_w", STRONG);
    assert.notEqual(c.cookies.get("sid"), "attacker_chosen_session_value_1234567890abcdef");
    const probe = await new Client(srv).get("/api/auth/me", {
      headers: { cookie: "sid=attacker_chosen_session_value_1234567890abcdef" },
    });
    assert.equal(probe.body.user, null);
  });

  it("tampered session cookies are treated as guest", async () => {
    const c = new Client(srv);
    await c.login("alice_w", STRONG);
    const good = c.cookies.get("sid")!;
    for (const bad of [good.slice(0, -2) + "xx", good + "A", good.toUpperCase(), "", "' OR 1=1--"]) {
      const res = await new Client(srv).get("/api/auth/me", { headers: { cookie: `sid=${bad}` } });
      assert.equal(res.body.user, null);
    }
  });

  it("expired and idle sessions are rejected", async () => {
    const c = new Client(srv);
    await c.register("erin_w", "erin@example.com", STRONG);
    await srv.db.run("UPDATE sessions SET expires_at = 1 WHERE user_id = (SELECT id FROM users WHERE username='erin_w')");
    assert.equal((await c.get("/api/me/artworks")).status, 401);

    const d = new Client(srv);
    await d.login("erin_w", STRONG);
    await srv.db.run("UPDATE sessions SET last_seen_at = 1 WHERE user_id = (SELECT id FROM users WHERE username='erin_w')");
    assert.equal((await d.get("/api/me/artworks")).status, 401);
  });

  it("password change: validates current/new password, rotates current token, and kills all other sessions", async () => {
    const c1 = new Client(srv);
    const c2 = new Client(srv);
    await c1.register("frank_w", "frank@example.com", STRONG);
    await c2.login("frank_w", STRONG);
    const oldC1Cookie = c1.cookieHeader();

    const wrongCurrent = await c1.post("/api/auth/change-password", { currentPassword: "nope", newPassword: "Another-Str0ng-Pass!" });
    assert.equal(wrongCurrent.status, 400);
    const weakNew = await c1.post("/api/auth/change-password", { currentPassword: STRONG, newPassword: "short" });
    assert.equal(weakNew.status, 400);

    const NEW_PASS = "Another-Str0ng-Pass!";
    const ok = await c1.post("/api/auth/change-password", {
      currentPassword: STRONG,
      newPassword: NEW_PASS,
    });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.csrfToken);
    c1.csrf = ok.body.csrfToken;
    assert.notEqual(c1.cookieHeader(), oldC1Cookie, "current session cookie must rotate on password change");
    assert.equal(
      (await new Client(srv).get("/api/me/artworks", { headers: { cookie: oldC1Cookie } })).status,
      401,
      "pre-rotation session cookie must be dead"
    );
    assert.equal((await c2.get("/api/me/artworks")).status, 401, "other session must die");
    assert.equal((await c1.get("/api/me/artworks")).status, 200, "rotated current session survives");
    assert.equal((await new Client(srv).login("frank_w", STRONG)).status, 401);
    assert.equal((await new Client(srv).login("frank_w", NEW_PASS)).status, 200);
  });

  it("banning a user kills their live session immediately and blocks login", async () => {
    const dave = new Client(srv);
    const reg = await dave.register("dave_w", "dave@example.com", STRONG);
    const daveId = reg.body.user.id;
    assert.equal((await dave.get("/api/me/artworks")).status, 200);

    assert.equal((await admin.post(`/api/admin/users/${daveId}/status`, { status: "banned" })).status, 200);
    assert.equal((await dave.get("/api/me/artworks")).status, 401);
    assert.equal((await new Client(srv).login("dave_w", STRONG)).status, 403);
    assert.equal((await new Client(srv).login("dave_w", "WrongPass-1234!")).status, 401, "wrong pw must not reveal ban");

    assert.equal((await admin.post(`/api/admin/users/${daveId}/status`, { status: "active" })).status, 200);
    assert.equal((await new Client(srv).login("dave_w", STRONG)).status, 200);
  });
});

// =============================================================================================
describe("D. Authorization & access control", () => {
  it("guests are blocked from every protected endpoint (401)", async () => {
    const g = new Client(srv);
    assert.equal((await g.get("/api/me/artworks")).status, 401);
    assert.equal((await g.post("/api/auth/logout")).status, 401);
    assert.equal((await g.post("/api/auth/change-password", { currentPassword: "a", newPassword: "b" })).status, 401);
    assert.equal((await g.upload(await makePng())).status, 401);
    assert.equal((await g.del(`/api/artworks/${aliceArtId}`)).status, 401);
    for (const p of ["/api/admin/stats", "/api/admin/users", "/api/admin/artworks", "/api/admin/audit"]) {
      assert.equal((await g.get(p)).status, 401, p);
    }
  });

  it("regular users get 403 on every admin endpoint", async () => {
    const calls: Array<[string, string, unknown?]> = [
      ["GET", "/api/admin/stats"],
      ["GET", "/api/admin/users"],
      ["GET", "/api/admin/artworks"],
      ["GET", "/api/admin/audit"],
      ["POST", `/api/admin/artworks/${aliceArtId}/review`, { decision: "approve" }],
      ["DELETE", `/api/admin/artworks/${aliceArtId}`],
      ["POST", "/api/admin/users/1/status", { status: "banned" }],
    ];
    for (const [method, url, body] of calls) {
      const res = await bob.request(method, url, body ? { json: body } : {});
      assert.equal(res.status, 403, `${method} ${url}`);
    }
    // and approving your own upload by hand must not work
    const self = await alice.post(`/api/admin/artworks/${aliceArtId}/review`, { decision: "approve" });
    assert.equal(self.status, 403);
    const row = (await srv.db.get<{ status: string }>("SELECT status FROM artworks WHERE id = ?", aliceArtId))!;
    assert.equal(row.status, "pending");
  });

  it("IDOR: a pending artwork is invisible to guests and other users, visible to owner and admin", async () => {
    const g = new Client(srv);
    for (const who of [g, bob]) {
      assert.equal((await who.get(`/api/artworks/${aliceArtId}`)).status, 404);
      assert.equal((await who.get(`/media/${aliceArtId}/full`)).status, 404);
      assert.equal((await who.get(`/media/${aliceArtId}/thumb`)).status, 404);
    }
    assert.equal((await alice.get(`/api/artworks/${aliceArtId}`)).status, 200);
    assert.equal((await alice.get(`/media/${aliceArtId}/full`)).status, 200);
    assert.equal((await admin.get(`/api/artworks/${aliceArtId}`)).status, 200);
    assert.equal((await admin.get(`/media/${aliceArtId}/thumb`)).status, 200);
  });

  it("IDOR: users cannot delete someone else's artwork (indistinguishable 404)", async () => {
    const res = await bob.del(`/api/artworks/${aliceArtId}`);
    assert.equal(res.status, 404);
    assert.ok(await srv.db.get("SELECT 1 FROM artworks WHERE id = ?", aliceArtId));
    const missing = await bob.del(`/api/artworks/${"0".repeat(32)}`);
    assert.equal(missing.status, 404);
    assert.deepEqual(res.body, missing.body);
  });

  it("privilege escalation: non-admins cannot post into the VTubel category", async () => {
    const res = await alice.upload(await makePng(), { fields: { category: "vtubel" } });
    assert.equal(res.status, 403);
  });

  it("status / owner injection through upload fields is refused", async () => {
    const before = ((await srv.db.get<{ c: number }>("SELECT COUNT(*) AS c FROM artworks"))!).c;
    for (const fields of [{ status: "approved" }, { user_id: "1" }, { reviewedBy: "1" }, { id: "1".repeat(32) }]) {
      const res = await alice.upload(await makePng(), { fields });
      assert.equal(res.status, 400, JSON.stringify(fields));
    }
    const after = ((await srv.db.get<{ c: number }>("SELECT COUNT(*) AS c FROM artworks"))!).c;
    assert.equal(after, before);
  });

  it("super admin cannot be banned (not even by themselves) and unknown ids give 404", async () => {
    const adminId = ((await srv.db.get<{ id: number }>("SELECT id FROM users WHERE role='superadmin'"))!).id;
    assert.equal((await admin.post(`/api/admin/users/${adminId}/status`, { status: "banned" })).status, 403);
    assert.equal((await admin.post("/api/admin/users/99999/status", { status: "banned" })).status, 404);
    assert.equal((await admin.post("/api/admin/users/abc/status", { status: "banned" })).status, 404);
    assert.equal((await admin.post("/api/admin/users/1/status", { status: "superadmin" })).status, 400);
  });

  it("public gallery never exposes pending/rejected work, e-mails or internal ids", async () => {
    const res = await new Client(srv).get("/api/artworks?limit=48");
    assert.equal(res.status, 200);
    assert.ok(!res.text.includes(aliceArtId), "pending item leaked");
    assert.ok(!/alice@example\.com|bob@example\.com|owner@example\.com/.test(res.text));
    assert.ok(!/user_id|password|file_key/.test(res.text));
  });

  it("/auth/me exposes only the caller's own e-mail; guests get null", async () => {
    const guest = await new Client(srv).get("/api/auth/me");
    assert.deepEqual(guest.body, { user: null, csrfToken: null });
    const me = await alice.get("/api/auth/me");
    assert.equal(me.body.user.email, "alice@example.com");
    assert.ok(!me.text.includes("bob@example.com"));
  });
});

// =============================================================================================
describe("E. CSRF", () => {
  it("authenticated mutations without a CSRF token are refused", async () => {
    const c = new Client(srv);
    await c.login("alice_w", STRONG);
    assert.equal((await c.post("/api/auth/logout", undefined, { csrf: false })).status, 403);
    assert.equal((await c.upload(await makePng(), { csrf: false })).status, 403);
    assert.equal((await c.del(`/api/artworks/${aliceArtId}`, { csrf: false })).status, 403);
    assert.equal(
      (await c.post("/api/auth/change-password", { currentPassword: STRONG, newPassword: "Zzzz-Str0ng-Pass!" }, { csrf: false })).status,
      403
    );
    assert.equal((await c.get("/api/me/artworks")).status, 200, "session still valid after refused CSRF");
  });

  it("wrong or foreign-session CSRF tokens are refused", async () => {
    const c = new Client(srv);
    await c.login("alice_w", STRONG);
    assert.equal((await c.post("/api/auth/logout", undefined, { csrf: "totally-wrong" })).status, 403);
    assert.equal((await c.post("/api/auth/logout", undefined, { csrf: bob.csrf! })).status, 403);
    assert.equal((await c.post("/api/auth/logout", undefined, { csrf: "" })).status, 403);
  });

  it("a valid token from a foreign Origin / null Origin / cross-site fetch is still refused", async () => {
    const c = new Client(srv);
    await c.login("alice_w", STRONG);
    for (const origin of ["https://evil.example", "null", "http://127.0.0.1:1"]) {
      const res = await c.post("/api/auth/logout", undefined, { origin });
      assert.equal(res.status, 403, origin);
    }
    const sfs = await c.post("/api/auth/logout", undefined, { headers: { "sec-fetch-site": "cross-site" } });
    assert.equal(sfs.status, 403);
    assert.equal((await c.get("/api/me/artworks")).status, 200);
  });

  it("login CSRF: cross-origin or cross-referer login attempts are refused", async () => {
    const res = await new Client(srv).post(
      "/api/auth/login",
      { identifier: "alice_w", password: STRONG },
      { origin: "https://evil.example" }
    );
    assert.equal(res.status, 403);
    const refRes = await new Client(srv).post(
      "/api/auth/login",
      { identifier: "alice_w", password: STRONG },
      { origin: null, headers: { referer: "https://evil.example/phish" } }
    );
    assert.equal(refRes.status, 403);
  });

  it("form-encoded / text/plain cross-site style posts cannot reach JSON endpoints", async () => {
    const res = await new Client(srv).request("POST", "/api/auth/login", {
      rawBody: `{"identifier":"alice_w","password":"${STRONG}"}`,
      contentType: "text/plain",
    });
    assert.equal(res.status, 400);
    const form = await new Client(srv).request("POST", "/api/auth/login", {
      rawBody: `identifier=alice_w&password=${encodeURIComponent(STRONG)}`,
      contentType: "application/x-www-form-urlencoded",
    });
    assert.equal(form.status, 400);
  });

  it("the correct token + origin succeeds", async () => {
    const c = new Client(srv);
    await c.login("alice_w", STRONG);
    assert.equal((await c.post("/api/auth/logout")).status, 200);
  });
});

// =============================================================================================
describe("F. Injection & hostile input", () => {
  it("SQL injection in query parameters is rejected by validation (400) and harms nothing", async () => {
    const before = ((await srv.db.get<{ c: number }>("SELECT COUNT(*) AS c FROM users"))!).c;
    const g = new Client(srv);
    const urls = [
      "/api/artworks?category=' OR 1=1--",
      "/api/artworks?cursor=1 OR 1=1",
      "/api/artworks?limit=1;DROP TABLE users",
      "/api/artworks?cursor=1;DELETE FROM users",
      "/api/artworks?limit=-5",
      "/api/artworks?limit=999999",
    ];
    for (const url of urls) {
      const res = await g.get(encodeURI(url));
      assert.equal(res.status, 400, url);
    }
    const after = ((await srv.db.get<{ c: number }>("SELECT COUNT(*) AS c FROM users"))!).c;
    assert.equal(after, before);
  });

  it("HTTP parameter pollution is a clean 400", async () => {
    const res = await new Client(srv).get("/api/artworks?category=fanart&category=vtubel");
    assert.equal(res.status, 400);
    const res2 = await new Client(srv).get("/api/artworks?cursor=1&cursor=2");
    assert.equal(res2.status, 400);
  });

  it("path traversal / null bytes in ids never touch the filesystem", async () => {
    const g = new Client(srv);
    const ids = ["..%2F..%2Fapp.db", "%2e%2e%2f%2e%2e%2fapp.db", "%00", "..", `${"a".repeat(32)}%00`, "a".repeat(200)];
    for (const id of ids) {
      for (const url of [`/media/${id}/full`, `/api/artworks/${id}`]) {
        const res = await g.get(url);
        assert.ok([400, 404].includes(res.status), `${url} -> ${res.status}`);
        assert.ok(!res.text.startsWith("SQLite format"), "database file leaked!");
      }
    }
    const variant = await g.get(`/media/${aliceArtId}/..%2F..%2Fapp.db`);
    assert.equal(variant.status, 404);
  });

  it("XSS payloads are stored as inert text and served as JSON with nosniff", async () => {
    const payload = `<img src=x onerror=alert(1)>"'><script>alert(1)</script>`;
    const res = await alice.upload(await makePng(), { fields: { title: payload.slice(0, 80), description: payload, creditHandle: "<b>x</b>" } });
    assert.equal(res.status, 201, res.text);
    assert.equal(res.body.item.title, payload.slice(0, 80));
    assert.match(res.headers.get("content-type") ?? "", /^application\/json/);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    await alice.del(`/api/artworks/${res.body.item.id}`);
  });

  it("dangerous credit URLs (javascript:, data:, protocol-relative, credentials) are rejected", async () => {
    const bad = [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "//evil.example/x",
      "https://user:pass@evil.example",
      "vbscript:msgbox(1)",
      "file:///etc/passwd",
      "ftp://x.example",
    ];
    for (const creditUrl of bad) {
      const res = await alice.upload(await makePng(), { fields: { creditUrl } });
      assert.equal(res.status, 400, creditUrl);
    }
    const ok = await alice.upload(await makePng(), { fields: { creditUrl: "https://x.com/someartist" } });
    assert.equal(ok.status, 201);
    await alice.del(`/api/artworks/${ok.body.item.id}`);
  });

  it("control characters, null bytes, and BiDi override characters in text fields are rejected", async () => {
    for (const title of ["bad\u0000title", "bell\u0007", "esc\u001b[31m", "spoof\u202Egpj.exe"]) {
      const res = await alice.upload(await makePng(), { fields: { title } });
      assert.equal(res.status, 400, JSON.stringify(title));
    }
  });

  it("field length limits are enforced", async () => {
    assert.equal((await alice.upload(await makePng(), { fields: { title: "t".repeat(81) } })).status, 400);
    assert.equal((await alice.upload(await makePng(), { fields: { description: "d".repeat(501) } })).status, 400);
    assert.equal((await alice.upload(await makePng(), { fields: { title: "   " } })).status, 400);
  });

  it("prototype-pollution payloads have no effect", async () => {
    const res = await new Client(srv).request("POST", "/api/auth/register", {
      rawBody: `{"__proto__":{"role":"superadmin","polluted":true},"constructor":{"prototype":{"polluted":true}},"username":"proto_u","email":"proto@example.com","password":"${STRONG}"}`,
    });
    assert.equal(res.status, 400);
    assert.equal(({} as any).polluted, undefined);
    assert.equal(({} as any).role, undefined);
  });
});

// =============================================================================================
describe("G. Upload hardening", () => {
  it("accepts real JPEG/PNG/WebP and re-encodes everything to WebP", async () => {
    for (const [buf, type, name] of [
      [await makePng(), "image/png", "a.png"],
      [await makeJpeg(), "image/jpeg", "a.jpg"],
      [await makeWebp(), "image/webp", "a.webp"],
    ] as const) {
      const res = await alice.upload(buf, { type, filename: name });
      assert.equal(res.status, 201, `${name}: ${res.text}`);
      assert.equal(res.body.item.status, "pending");
      const media = await alice.get(res.body.item.imageUrl);
      assert.equal(media.status, 200);
      assert.equal(media.headers.get("content-type"), "image/webp");
      const bytes = Buffer.from(media.text, "binary");
      assert.ok(bytes.length > 0);
      await alice.del(`/api/artworks/${res.body.item.id}`);
    }
  });

  it("stored files are genuine WebP (RIFF/WEBP) with random hex names inside the uploads dir only", async () => {
    const res = await alice.upload(await makeJpeg(), { filename: "../../evil.php.png" });
    assert.equal(res.status, 201);
    const key = await fileKeyOf(res.body.item.id);
    const full = fs.readFileSync(path.join(uploadsDir(), `${key}.webp`));
    assert.equal(full.subarray(0, 4).toString(), "RIFF");
    assert.equal(full.subarray(8, 12).toString(), "WEBP");
    for (const f of fs.readdirSync(uploadsDir())) {
      assert.match(f, /^[a-f0-9]{48}(\.(thumb|original))?\.webp$/, `unexpected file ${f}`);
    }
    assert.ok(!fs.readdirSync(srv.dataDir).some((f) => f.includes("evil")));
    await alice.del(`/api/artworks/${res.body.item.id}`);
  });

  it("rejects non-images pretending to be images (wrong magic bytes)", async () => {
    const fakes: Array<[Buffer, string, string]> = [
      [Buffer.from("this is just text, not an image"), "image/png", "x.png"],
      [Buffer.from("<?php system($_GET['c']); ?>"), "image/jpeg", "shell.php.jpg"],
      [Buffer.from("MZ\u0090\u0000\u0003\u0000\u0000\u0000"), "image/png", "x.exe.png"],
      [Buffer.alloc(0), "image/png", "empty.png"],
      [Buffer.from("%PDF-1.4 fake"), "image/png", "x.pdf.png"],
    ];
    for (const [buf, type, filename] of fakes) {
      const res = await alice.upload(buf, { type, filename });
      assert.equal(res.status, 400, filename);
    }
  });

  it("rejects SVG (script-capable) and GIF (animated) uploads", async () => {
    const svg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><script>alert(document.cookie)</script><rect width="200" height="200"/></svg>`
    );
    assert.equal((await alice.upload(svg, { type: "image/svg+xml", filename: "x.svg" })).status, 400);
    assert.equal((await alice.upload(svg, { type: "image/png", filename: "x.png" })).status, 400);
    const gif = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#fff" } }).gif().toBuffer();
    assert.equal((await alice.upload(gif, { type: "image/gif", filename: "x.gif" })).status, 400);
  });

  it("polyglot payloads appended to a valid image do not survive re-encoding", async () => {
    const marker = "POLYGLOT_MARKER_9f3a";
    const png = await makePng(120, 90);
    const poly = Buffer.concat([png, Buffer.from(`<?php echo '${marker}'; ?><script>alert('${marker}')</script>`)]);
    const res = await alice.upload(poly, { filename: "poly.png" });
    assert.equal(res.status, 201, res.text);
    const key = await fileKeyOf(res.body.item.id);
    for (const name of [`${key}.webp`, `${key}.thumb.webp`]) {
      assert.ok(!fs.readFileSync(path.join(uploadsDir(), name)).includes(marker), `${name} still holds payload`);
    }
    await alice.del(`/api/artworks/${res.body.item.id}`);
  });

  it("EXIF / metadata (GPS, copyright, author) is stripped from stored images", async () => {
    const secret = "SECRET_EXIF_MARKER_77";
    const jpeg = await sharp({ create: { width: 128, height: 96, channels: 3, background: "#aaa" } })
      .jpeg()
      .withExif({ IFD0: { Copyright: secret, Artist: secret } })
      .toBuffer();
    assert.ok(jpeg.includes(secret), "test image must contain the marker");
    const res = await alice.upload(jpeg, { type: "image/jpeg", filename: "exif.jpg" });
    assert.equal(res.status, 201);
    const key = await fileKeyOf(res.body.item.id);
    const stored = fs.readFileSync(path.join(uploadsDir(), `${key}.webp`));
    assert.ok(!stored.includes(secret));
    const meta = await sharp(stored).metadata();
    assert.equal(meta.exif, undefined);
    await alice.del(`/api/artworks/${res.body.item.id}`);
  });

  it("decompression bombs (huge declared dimensions) are rejected without crashing", async () => {
    for (const [w, h] of [[60000, 60000], [100000, 100000], [20000, 20000]]) {
      const res = await alice.upload(pngHeaderBomb(w, h), { filename: "bomb.png" });
      assert.equal(res.status, 400, `${w}x${h}`);
    }
    assert.equal((await new Client(srv).get("/api/health")).status, 200, "server still alive");
  });

  it("files above 12 MB are refused with 413", async () => {
    const big = Buffer.concat([await makePng(), Buffer.alloc(13 * 1024 * 1024, 0)]);
    const res = await alice.upload(big, { filename: "big.png" });
    assert.equal(res.status, 413);
  });

  it("missing file, wrong field name and multiple files are refused", async () => {
    const png = await makePng();
    const noFile = new FormData();
    noFile.append("title", "No file");
    assert.equal((await alice.request("POST", "/api/artworks", { form: noFile })).status, 400);
    assert.equal((await alice.upload(png, { fieldName: "file" })).status, 400);
    assert.equal((await alice.upload(png, { extraFiles: 2 })).status, 400);
  });

  it("tiny images are refused", async () => {
    const tiny = await makePng(8, 8);
    assert.equal((await alice.upload(tiny)).status, 400);
  });
});

// =============================================================================================
describe("H. Moderation flow & media delivery", () => {
  it("pending -> approved appears publicly; media is served with hardened headers", async () => {
    const up = await bob.upload(await makePng(200, 150), { fields: { title: "Bob fanart", creditHandle: "@bob", creditUrl: "https://x.com/bob" } });
    assert.equal(up.status, 201);
    const id = up.body.item.id;
    const list0 = await new Client(srv).get("/api/artworks?limit=48");
    assert.ok(!list0.text.includes(id));

    const review = await admin.post(`/api/admin/artworks/${id}/review`, { decision: "approve" });
    assert.equal(review.status, 200);
    assert.equal(review.body.item.status, "approved");

    const g = new Client(srv);
    const list = await g.get("/api/artworks?limit=48");
    assert.ok(list.body.items.some((i: any) => i.id === id));
    assert.equal(list.body.items.find((i: any) => i.id === id).uploader, "bob_w");

    const media = await g.get(`/media/${id}/full`);
    assert.equal(media.status, 200);
    assert.equal(media.headers.get("content-type"), "image/webp");
    assert.equal(media.headers.get("x-content-type-options"), "nosniff");
    assert.equal(media.headers.get("cross-origin-resource-policy"), "same-origin");
    assert.match(media.headers.get("x-robots-tag") ?? "", /noai/);
    assert.match(media.headers.get("content-security-policy") ?? "", /sandbox/);
    assert.match(media.headers.get("cache-control") ?? "", /public/);

    await bob.del(`/api/artworks/${id}`);
  });

  it("rejection hides the work, shows the owner the reason, and pending media is never publicly cacheable", async () => {
    const up = await bob.upload(await makePng(), { fields: { title: "To reject" } });
    const id = up.body.item.id;
    const own = await bob.get(`/media/${id}/full`);
    assert.match(own.headers.get("cache-control") ?? "", /no-store/);
    assert.match(own.headers.get("cache-control") ?? "", /private/);

    const rej = await admin.post(`/api/admin/artworks/${id}/review`, { decision: "reject", reason: "Không phù hợp nội dung" });
    assert.equal(rej.status, 200);
    assert.equal((await new Client(srv).get(`/api/artworks/${id}`)).status, 404);
    const mine = await bob.get("/api/me/artworks");
    const item = mine.body.items.find((i: any) => i.id === id);
    assert.equal(item.status, "rejected");
    assert.equal(item.rejectReason, "Không phù hợp nội dung");
    await bob.del(`/api/artworks/${id}`);
  });

  it("review input is validated (bad decision / overlong reason / unknown fields)", async () => {
    assert.equal((await admin.post(`/api/admin/artworks/${aliceArtId}/review`, { decision: "maybe" })).status, 400);
    assert.equal((await admin.post(`/api/admin/artworks/${aliceArtId}/review`, { decision: "reject", reason: "x".repeat(300) })).status, 400);
    assert.equal((await admin.post(`/api/admin/artworks/${aliceArtId}/review`, { decision: "approve", reviewedBy: 5 })).status, 400);
    assert.equal((await admin.post(`/api/admin/artworks/not-an-id/review`, { decision: "approve" })).status, 404);
  });

  it("super admin uploads are auto-approved and may use the VTubel category", async () => {
    const res = await admin.upload(await makePng(), { fields: { category: "vtubel", title: "Official art" } });
    assert.equal(res.status, 201);
    assert.equal(res.body.item.status, "approved");
    assert.equal(res.body.item.category, "vtubel");
    const list = await new Client(srv).get("/api/artworks?category=vtubel");
    assert.ok(list.body.items.some((i: any) => i.id === res.body.item.id));
    const fan = await new Client(srv).get("/api/artworks?category=fanart");
    assert.ok(!fan.body.items.some((i: any) => i.id === res.body.item.id));
    await admin.del(`/api/artworks/${res.body.item.id}`);
  });

  it("deleting an artwork removes DB row and both files from disk", async () => {
    const up = await alice.upload(await makePng(), { fields: { title: "To delete" } });
    const id = up.body.item.id;
    const key = await fileKeyOf(id);
    assert.ok(fs.existsSync(path.join(uploadsDir(), `${key}.webp`)));
    assert.equal((await admin.del(`/api/admin/artworks/${id}`)).status, 200);
    await new Promise((r) => setTimeout(r, 150));
    assert.ok(!fs.existsSync(path.join(uploadsDir(), `${key}.webp`)));
    assert.ok(!fs.existsSync(path.join(uploadsDir(), `${key}.thumb.webp`)));
    assert.ok(!fs.existsSync(path.join(uploadsDir(), `${key}.original.webp`)));
    assert.equal((await alice.get(`/media/${id}/full`)).status, 404);
  });

  it("cursor pagination returns stable, non-overlapping pages", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      const r = await admin.upload(await makePng(64 + i, 64), { fields: { title: `Page ${i}` } });
      ids.push(r.body.item.id);
    }
    const p1 = await new Client(srv).get("/api/artworks?limit=2&category=fanart");
    const all = await new Client(srv).get("/api/artworks?limit=48");
    assert.ok(p1.body.items.length <= 2);
    const first = await new Client(srv).get("/api/artworks?limit=2");
    assert.equal(first.body.items.length, 2);
    assert.ok(first.body.nextCursor);
    const second = await new Client(srv).get(`/api/artworks?limit=2&cursor=${first.body.nextCursor}`);
    const overlap = second.body.items.filter((i: any) => first.body.items.some((j: any) => j.id === i.id));
    assert.equal(overlap.length, 0);
    assert.ok(all.body.items.length >= 5);
    for (const id of ids) await admin.del(`/api/artworks/${id}`);
  });

  it("every privileged action is written to the audit log", async () => {
    const res = await admin.get("/api/admin/audit");
    assert.equal(res.status, 200);
    const actions = new Set(res.body.items.map((i: any) => i.action));
    for (const a of ["user.register", "user.login", "artwork.upload", "artwork.approve", "artwork.reject", "user.ban", "user.unban"]) {
      assert.ok(actions.has(a), `missing audit action ${a}`);
    }
  });

  it("admin user list is admin-only and includes the data admins legitimately need", async () => {
    const res = await admin.get("/api/admin/users");
    assert.equal(res.status, 200);
    const alice_ = res.body.items.find((u: any) => u.username === "alice_w");
    assert.equal(alice_.email, "alice@example.com");
    assert.ok(!/password|hash/i.test(res.text));
  });
});

// =============================================================================================
describe("I. Quotas & rate limiting (isolated servers with production-like limits)", () => {
  it("pending-upload quota stops upload flooding", async () => {
    const s = await startServer({ maxPendingPerUser: 2 });
    try {
      const c = new Client(s);
      await c.register("quota_u", "quota@example.com", STRONG);
      await s.db.run("UPDATE users SET is_artist = 1 WHERE username = 'quota_u'");
      assert.equal((await c.upload(await makePng())).status, 201);
      assert.equal((await c.upload(await makePng())).status, 201);
      assert.equal((await c.upload(await makePng())).status, 429);
    } finally {
      await s.close();
    }
  });

  it("hourly upload cap applies", async () => {
    const s = await startServer({ uploadsPerUserPerHour: 2 });
    try {
      const c = new Client(s);
      await c.register("cap_u", "cap@example.com", STRONG);
      await s.db.run("UPDATE users SET is_artist = 1 WHERE username = 'cap_u'");
      assert.equal((await c.upload(await makePng())).status, 201);
      assert.equal((await c.upload(await makePng())).status, 201);
      assert.equal((await c.upload(await makePng())).status, 429);
    } finally {
      await s.close();
    }
  });

  it("login endpoint is rate limited per IP (credential-stuffing defence)", async () => {
    const s = await startServer({ loginPerIp: 5 }, true);
    try {
      const c = new Client(s);
      const statuses: number[] = [];
      for (let i = 0; i < 8; i++) statuses.push((await c.login(`nobody${i}`, "WrongPass-1234!")).status);
      assert.deepEqual(statuses.slice(0, 5), [401, 401, 401, 401, 401]);
      assert.ok(statuses.slice(5).every((s) => s === 429), statuses.join(","));
    } finally {
      await s.close();
    }
  });

  it("registration is rate limited per IP (mass sign-up defence)", async () => {
    const s = await startServer({ registerPerIp: 3 }, true);
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 5; i++) {
        statuses.push((await new Client(s).register(`spam_user${i}`, `spam${i}@example.com`, STRONG)).status);
      }
      assert.deepEqual(statuses.slice(0, 3), [201, 201, 201]);
      assert.ok(statuses.slice(3).every((s) => s === 429), statuses.join(","));
    } finally {
      await s.close();
    }
  });

  it("global API limiter throttles request floods", async () => {
    const s = await startServer({ apiPerIp: 10 }, true);
    try {
      const c = new Client(s);
      const statuses: number[] = [];
      for (let i = 0; i < 15; i++) statuses.push((await c.get("/api/health")).status);
      assert.ok(statuses.includes(429), statuses.join(","));
      assert.equal(statuses[0], 200);
    } finally {
      await s.close();
    }
  });
});

// =============================================================================================
describe("J. Production hardening & misc", () => {
  it("production mode: Secure cookie, HSTS and upgrade-insecure-requests are enabled", async () => {
    const s = await startServer({}, true, { isProd: true });
    try {
      const c = new Client(s);
      const res = await c.register("prod_user", "prod@example.com", STRONG);
      const cookie = res.headers.getSetCookie().find((x) => x.startsWith("sid=")) ?? "";
      assert.match(cookie, /Secure/i);
      assert.match(res.headers.get("strict-transport-security") ?? "", /max-age=\d+/);
      assert.match(res.headers.get("content-security-policy") ?? "", /upgrade-insecure-requests/);
    } finally {
      await s.close();
    }
  });

  it("development mode does not send HSTS (so localhost is never pinned to https)", async () => {
    const res = await new Client(srv).get("/api/health");
    assert.equal(res.headers.get("strict-transport-security"), null);
  });

  it("concurrent sessions per user are capped (oldest evicted)", async () => {
    const clients: Client[] = [];
    for (let i = 0; i < 12; i++) {
      const c = new Client(srv);
      assert.equal((await c.login("bob_w", STRONG)).status, 200);
      clients.push(c);
    }
    const count = (await srv.db.get<{ c: number }>(
      "SELECT COUNT(*) AS c FROM sessions WHERE user_id = (SELECT id FROM users WHERE username='bob_w')"
    ))!;
    assert.ok(count.c <= 10, `sessions kept: ${count.c}`);
    assert.equal((await clients[0].get("/api/me/artworks")).status, 401, "oldest session evicted");
    assert.equal((await clients[11].get("/api/me/artworks")).status, 200, "newest session alive");
    // restore bob's own client session for later suites
    await bob.login("bob_w", STRONG);
  });

  it("query-string prototype pollution attempts are inert", async () => {
    const res = await new Client(srv).get("/api/artworks?__proto__[polluted]=1&constructor[prototype][polluted]=1");
    assert.ok([200, 400].includes(res.status));
    assert.equal(({} as any).polluted, undefined);
  });

  it("image processing survives a burst of parallel uploads without crashing", async () => {
    const png = await makePng(300, 200);
    const users: Client[] = [];
    for (let i = 0; i < 6; i++) {
      const c = new Client(srv);
      await c.register(`burst_u${i}`, `burst${i}@example.com`, STRONG);
      await srv.db.run("UPDATE users SET is_artist = 1 WHERE username = ?", `burst_u${i}`);
      users.push(c);
    }
    const results = await Promise.all(users.map((c) => c.upload(png)));
    assert.ok(results.every((r) => r.status === 201 || r.status === 503), results.map((r) => r.status).join(","));
    assert.equal((await new Client(srv).get("/api/health")).status, 200);
  });
});

// =============================================================================================
describe("K. Discovery (Search, Tags, Albums), Likes & Public Artist Profiles", () => {
  it("validates album enum and tag limits/characters strictly", async () => {
    assert.equal(
      (await alice.upload(await makePng(), { fields: { album: "invalid_album" } })).status,
      400
    );
    assert.equal(
      (await alice.upload(await makePng(), { fields: { tags: "a,b,c,d,e,f" } })).status,
      400,
      "more than 5 tags refused"
    );
    assert.equal(
      (await alice.upload(await makePng(), { fields: { tags: "<script>" } })).status,
      400,
      "special chars in tags refused"
    );
  });

  it("search, tags, albums and /meta only expose approved artworks and escape LIKE/SQLi payloads", async () => {
    const pendingRes = await alice.upload(await makePng(), {
      fields: { title: "Secret Pending 100%", album: "offline", tags: "secret_pending_tag" },
    });
    assert.equal(pendingRes.status, 201);
    const pendingId = pendingRes.body.item.id;

    // Pending work must not leak into search, album, tag filter, or /meta
    const guest = new Client(srv);
    const metaBefore = await guest.get("/api/artworks/meta");
    assert.equal(metaBefore.status, 200);
    assert.ok(!metaBefore.body.tags.some((t: any) => t.tag === "secret_pending_tag"));

    const up = await admin.upload(await makePng(220, 180), {
      fields: {
        title: "Glacier Festival 100% Real",
        category: "vtubel",
        album: "anniversary",
        tags: "#Anniversary, Chibi, Ocean_Blue",
        creditHandle: "@kiki_main",
      },
    });
    assert.equal(up.status, 201);
    const artId = up.body.item.id;
    assert.deepEqual(up.body.item.tags, ["anniversary", "chibi", "ocean_blue"]);
    assert.equal(up.body.item.album, "anniversary");

    // Album & tag filtering
    const byAlbum = await guest.get("/api/artworks?album=anniversary");
    assert.ok(byAlbum.body.items.some((i: any) => i.id === artId));
    assert.ok(!byAlbum.body.items.some((i: any) => i.id === pendingId));

    const byTag = await guest.get("/api/artworks?tag=chibi");
    assert.ok(byTag.body.items.some((i: any) => i.id === artId));

    // Search matches title/handle/tag; SQLi & literal '%' wildcard are escaped safely
    const byQuery = await guest.get("/api/artworks?q=Glacier");
    assert.ok(byQuery.body.items.some((i: any) => i.id === artId));
    const wildcardQuery = await guest.get("/api/artworks?q=%25");
    assert.equal(wildcardQuery.status, 200);
    assert.ok(wildcardQuery.body.items.some((i: any) => i.id === artId));
    assert.ok(!wildcardQuery.body.items.some((i: any) => i.id === pendingId));
    const sqliQuery = await guest.get("/api/artworks?q=' OR 1=1 --");
    assert.equal(sqliQuery.status, 200);
    assert.equal(sqliQuery.body.items.length, 0);

    // Meta reflects approved tags & album counts only
    const metaAfter = await guest.get("/api/artworks/meta");
    assert.ok(metaAfter.body.albums.anniversary >= 1);
    assert.ok(metaAfter.body.tags.some((t: any) => t.tag === "ocean_blue"));

    await alice.del(`/api/artworks/${pendingId}`);
    await admin.del(`/api/artworks/${artId}`);
  });

  it("likes enforce auth, CSRF, approved-only visibility, idempotency, and popular keyset pagination", async () => {
    const a1 = (await admin.upload(await makePng(120, 120), { fields: { title: "Pop Low" } })).body.item.id;
    const a2 = (await admin.upload(await makePng(124, 120), { fields: { title: "Pop High" } })).body.item.id;
    const pendingId = (await alice.upload(await makePng(120, 120), { fields: { title: "Pending Like Target" } })).body.item.id;

    // Guest cannot like; CSRF header required; unapproved artwork returns 404 (no IDOR)
    assert.equal((await new Client(srv).post(`/api/artworks/${a2}/like`, {})).status, 401);
    assert.equal(
      (await alice.request("POST", `/api/artworks/${a2}/like`, { csrf: false })).status,
      403
    );
    assert.equal((await alice.post(`/api/artworks/${pendingId}/like`, {})).status, 404);
    assert.equal((await alice.post(`/api/artworks/not-valid-id/like`, {})).status, 404);

    // Idempotent like & multi-user counts
    const l1 = await alice.post(`/api/artworks/${a2}/like`, {});
    assert.equal(l1.status, 200);
    assert.deepEqual(l1.body, { liked: true, likeCount: 1 });
    const l1Repeat = await alice.post(`/api/artworks/${a2}/like`, {});
    assert.deepEqual(l1Repeat.body, { liked: true, likeCount: 1 });

    const l2 = await bob.post(`/api/artworks/${a2}/like`, {});
    assert.deepEqual(l2.body, { liked: true, likeCount: 2 });
    await alice.post(`/api/artworks/${a1}/like`, {});

    // Popular sort ranks a2 (2 likes) ahead of a1 (1 like) and supports composite cursor
    const pop1 = await alice.get("/api/artworks?sort=popular&limit=1");
    assert.equal(pop1.status, 200);
    assert.equal(pop1.body.items[0].id, a2);
    assert.equal(pop1.body.items[0].likeCount, 2);
    assert.equal(pop1.body.items[0].liked, true);
    assert.ok(pop1.body.nextCursor?.includes(":"));

    const pop2 = await alice.get(`/api/artworks?sort=popular&limit=1&cursor=${encodeURIComponent(pop1.body.nextCursor)}`);
    assert.equal(pop2.status, 200);
    assert.equal(pop2.body.items[0].id, a1);

    // Unlike works cleanly
    const unlike = await alice.del(`/api/artworks/${a2}/like`);
    assert.equal(unlike.status, 200);
    assert.deepEqual(unlike.body, { liked: false, likeCount: 1 });

    await alice.del(`/api/artworks/${pendingId}`);
    await admin.del(`/api/artworks/${a1}`);
    await admin.del(`/api/artworks/${a2}`);
  });

  it("profile updates validate URLs & CSRF; public artist profiles never leak PII, pending works, or banned accounts", async () => {
    // Reject missing CSRF and unsafe protocols
    assert.equal(
      (await alice.request("POST", "/api/auth/profile", { json: { bio: "hi" }, csrf: false })).status,
      403
    );
    assert.equal(
      (await alice.post("/api/auth/profile", { bio: "x", socialUrl: "javascript:alert(1)" })).status,
      400
    );
    assert.equal(
      (await alice.post("/api/auth/profile", { bio: "b".repeat(241), socialUrl: "" })).status,
      400
    );

    const upd = await alice.post("/api/auth/profile", {
      bio: "Họa sĩ cộng đồng thích vẽ hải cẩu.",
      socialUrl: "https://x.com/alice_seal",
    });
    assert.equal(upd.status, 200);
    assert.equal(upd.body.user.bio, "Họa sĩ cộng đồng thích vẽ hải cẩu.");
    assert.equal(upd.body.user.socialUrl, "https://x.com/alice_seal");

    // Upload 1 pending and 1 approved artwork for Alice
    const pendingArt = (await alice.upload(await makePng(), { fields: { title: "Alice Hidden Pending" } })).body.item.id;
    const approvedArt = (await alice.upload(await makePng(), { fields: { title: "Alice Public Approved" } })).body.item.id;
    assert.equal((await admin.post(`/api/admin/artworks/${approvedArt}/review`, { decision: "approve" })).status, 200);

    const guest = new Client(srv);
    const prof = await guest.get("/api/artists/alice_w");
    assert.equal(prof.status, 200);
    assert.equal(prof.body.artist.username, "alice_w");
    assert.equal(prof.body.artist.bio, "Họa sĩ cộng đồng thích vẽ hải cẩu.");
    assert.equal(prof.body.artist.socialUrl, "https://x.com/alice_seal");
    assert.equal(prof.body.artist.artworkCount, 1);
    assert.equal(prof.body.artist.email, undefined);
    assert.equal(prof.body.artist.role, "user");
    assert.equal(prof.body.artist.isArtist, true);
    assert.equal(prof.body.artist.verified, false);
    assert.equal(prof.body.artist.status, undefined);
    assert.ok(!/alice@example\.com|password|hash/i.test(prof.text));
    assert.ok(prof.body.items.some((i: any) => i.id === approvedArt));
    assert.ok(!prof.body.items.some((i: any) => i.id === pendingArt));

    // Invalid username or nonexistent user returns 404
    assert.equal((await guest.get("/api/artists/no_such_artist")).status, 404);
    assert.equal((await guest.get("/api/artists/bad$name")).status, 404);

    // Banned artist profile returns 404 publicly
    const bannedUser = new Client(srv);
    await bannedUser.register("ban_artist", "ban_artist@example.com", STRONG);
    const uRow = (await srv.db.get<{ id: number }>("SELECT id FROM users WHERE username = 'ban_artist'"))!;
    await admin.post(`/api/admin/users/${uRow.id}/role`, { isArtist: true, verified: false });
    await admin.post(`/api/admin/users/${uRow.id}/status`, { status: "banned" });
    assert.equal((await guest.get("/api/artists/ban_artist")).status, 404);

    await alice.del(`/api/artworks/${pendingArt}`);
    await alice.del(`/api/artworks/${approvedArt}`);
  });
});

// =============================================================================================
describe("L. Role Separation (User vs Artist vs Verified Checkmark) & Request Workflow", () => {
  it("regular users are blocked from artwork gallery uploads and omitted from public artist directory", async () => {
    const fan = new Client(srv);
    const reg = await fan.register("fan_only", "fan_only@example.com", STRONG);
    assert.equal(reg.status, 201);
    assert.equal(reg.body.user.role, "user");
    assert.equal(reg.body.user.verified, false);

    // Blocked from posting into the artist artwork gallery
    const blocked = await fan.upload(await makePng(), { fields: { title: "Fan tries gallery" } });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.error.code, "artist_required");

    // Regular member cannot self-promote or touch staff routes
    assert.equal(
      (await fan.post(`/api/admin/users/${reg.body.user.id}/role`, { role: "artist", verified: true })).status,
      403
    );

    // Regular member is excluded from /api/artists directory and /api/artists/:username
    const guest = new Client(srv);
    const dir = await guest.get("/api/artists");
    assert.equal(dir.status, 200);
    assert.ok(!dir.body.items.some((a: any) => a.username === "fan_only"));
    assert.equal((await guest.get("/api/artists/fan_only")).status, 404);
  });

  it("regular user can also earn a verified checkmark (auto-approves community posts while still blocked from gallery)", async () => {
    const vfan = new Client(srv);
    const reg = await vfan.register("verified_fan", "vfan@example.com", STRONG);
    assert.equal(reg.status, 201);

    // Request verified checkmark as a regular user
    const req = await vfan.post("/api/requests", {
      type: "verified_badge",
      note: "Active community organizer",
    });
    assert.equal(req.status, 201);
    assert.equal(req.body.item.type, "verified_badge");

    // Approve request -> user gains verified checkmark while keeping role='user'
    assert.equal(
      (await admin.post(`/api/admin/requests/${req.body.item.id}/review`, { decision: "approve" })).status,
      200
    );
    const me = await vfan.get("/api/auth/me");
    assert.equal(me.body.user.role, "user");
    assert.equal(me.body.user.verified, true);

    // Verified user community post auto-approves immediately, still blocked from /api/artworks
    const post = await vfan.post("/api/community/posts", {
      type: "letter",
      title: "Verified Member Note",
      body: "Auto-approved community postcard!",
      cardTone: "glacier",
    });
    assert.equal(post.status, 201);
    assert.equal(post.body.item.status, "approved");
    assert.equal(post.body.item.author.role, "user");
    assert.equal(post.body.item.author.verified, true);
    assert.equal((await vfan.upload(await makePng(), { fields: { title: "Still blocked" } })).status, 403);

    await vfan.del(`/api/community/posts/${post.body.item.id}`);
  });

  it("user -> artist upgrade request -> verified checkmark request -> auto-approve flow", async () => {
    const creator = new Client(srv);
    const reg = await creator.register("kuro_art", "kuro@example.com", STRONG);
    assert.equal(reg.status, 201);

    // Missing CSRF or missing portfolio URL rejected
    assert.equal(
      (
        await creator.request("POST", "/api/requests", {
          json: { type: "artist_upgrade", portfolioUrl: "https://x.com/kuro" },
          csrf: false,
        })
      ).status,
      403
    );
    assert.equal((await creator.post("/api/requests", { type: "artist_upgrade", portfolioUrl: "" })).status, 400);

    // Submit valid artist upgrade request; duplicate pending request refused (409)
    const req1 = await creator.post("/api/requests", {
      type: "artist_upgrade",
      displayName: "Kuro Draws",
      portfolioUrl: "https://x.com/kuro_draws",
      note: "Drawing seal fanart since 2025",
    });
    assert.equal(req1.status, 201);
    assert.equal(req1.body.item.status, "pending");
    const dup = await creator.post("/api/requests", {
      type: "artist_upgrade",
      portfolioUrl: "https://x.com/kuro_draws",
    });
    assert.equal(dup.status, 409);

    // Admin reviews and approves upgrade -> becomes unverified artist
    const pendingList = await admin.get("/api/admin/requests?status=pending");
    assert.ok(pendingList.body.items.some((r: any) => r.id === req1.body.item.id));
    const approveArtist = await admin.post(`/api/admin/requests/${req1.body.item.id}/review`, {
      decision: "approve",
    });
    assert.equal(approveArtist.status, 200);
    assert.equal(approveArtist.body.item.status, "approved");

    const meArtist = await creator.get("/api/auth/me");
    assert.equal(meArtist.body.user.role, "user");
    assert.equal(meArtist.body.user.isArtist, true);
    assert.equal(meArtist.body.user.verified, false);
    assert.equal(meArtist.body.user.displayName, "Kuro Draws");

    // Unverified artist can upload fanart, but it goes to pending
    const artPending = await creator.upload(await makePng(), { fields: { title: "Unverified Fanart" } });
    assert.equal(artPending.status, 201);
    assert.equal(artPending.body.item.status, "pending");

    // Now artist requests verified blue-check -> Approved -> auto-approve enabled
    const reqVerify = await creator.post("/api/requests", {
      type: "verified_badge",
      note: "Active contributor",
    });
    assert.equal(reqVerify.status, 201);
    const approveVerify = await admin.post(`/api/admin/requests/${reqVerify.body.item.id}/review`, {
      decision: "approve",
    });
    assert.equal(approveVerify.status, 200);

    const meVerified = await creator.get("/api/auth/me");
    assert.equal(meVerified.body.user.role, "user");
    assert.equal(meVerified.body.user.isArtist, true);
    assert.equal(meVerified.body.user.verified, true);

    // Verified artist uploads auto-approve immediately, but still cannot post into VTubel category
    const artAuto = await creator.upload(await makePng(), { fields: { title: "Verified Auto Fanart" } });
    assert.equal(artAuto.status, 201);
    assert.equal(artAuto.body.item.status, "approved");
    assert.equal(artAuto.body.item.uploaderIsArtist, true);
    assert.equal(artAuto.body.item.uploaderVerified, true);
    assert.equal(
      (await creator.upload(await makePng(), { fields: { title: "Forbidden Cat", category: "vtubel" } })).status,
      403
    );

    // Appears in verified filter of /api/artists directory
    const verifiedDir = await new Client(srv).get("/api/artists?filter=verified");
    assert.ok(verifiedDir.body.items.some((a: any) => a.username === "kuro_art" && a.isArtist === true && a.verified === true));

    // Revoking isArtist & verified flags blocks gallery uploads; cannot target superadmin
    const adminRow = (await srv.db.get<{ id: number }>("SELECT id FROM users WHERE role = 'superadmin'"))!;
    assert.equal(
      (await admin.post(`/api/admin/users/${adminRow.id}/role`, { role: "user", isArtist: false, verified: false })).status,
      403
    );
    const demote = await admin.post(`/api/admin/users/${reg.body.user.id}/role`, {
      isArtist: false,
      verified: false,
    });
    assert.equal(demote.status, 200);
    assert.equal(demote.body.isArtist, false);
    assert.equal(demote.body.verified, false);
    assert.equal((await creator.upload(await makePng(), { fields: { title: "After demote" } })).status, 403);

    await admin.del(`/api/artworks/${artPending.body.item.id}`);
    await admin.del(`/api/artworks/${artAuto.body.item.id}`);
  });
});

// =============================================================================================
describe("M. Community Postcards (/api/community) — Member Space, Moderation & Hardening", () => {
  it("regular users can post letters/moments/prompts; posts stay pending until moderator approves; verified artists auto-approve", async () => {
    const member = new Client(srv);
    await member.register("seal_fan_01", "sealfan01@example.com", STRONG);

    const verifiedArtist = new Client(srv);
    const regV = await verifiedArtist.register("ver_art_01", "verart01@example.com", STRONG);
    await admin.post(`/api/admin/users/${regV.body.user.id}/role`, { isArtist: true, verified: true });

    // Guest cannot create or like community posts; CSRF enforced
    assert.equal(
      (await new Client(srv).post("/api/community/posts", { type: "letter", title: "Hi", body: "Hello" })).status,
      401
    );
    assert.equal(
      (
        await member.request("POST", "/api/community/posts", {
          json: { type: "letter", title: "No CSRF", body: "Blocked" },
          csrf: false,
        })
      ).status,
      403
    );

    // Regular member creates a postcard letter -> pending & invisible to public
    const p1 = await member.post("/api/community/posts", {
      type: "letter",
      title: "Happy Anniversary!",
      body: "Thank you for every cozy stream!",
      cardTone: "gold",
    });
    assert.equal(p1.status, 201);
    assert.equal(p1.body.item.status, "pending");
    assert.equal(p1.body.item.author.role, "user");
    const p1Id = p1.body.item.id;

    const guest = new Client(srv);
    assert.ok(!(await guest.get("/api/community/posts")).body.items.some((x: any) => x.id === p1Id));
    assert.equal((await member.post(`/api/community/posts/${p1Id}/like`, {})).status, 404);

    // Regular member uploads a moment with a real photo (EXIF stripped -> WebP) and invalid SVG rejected
    const badForm = new FormData();
    badForm.append("type", "moment");
    badForm.append("title", "Bad SVG");
    badForm.append("body", "Nope");
    badForm.append(
      "image",
      new Blob([Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>")], {
        type: "image/svg+xml",
      }),
      "x.svg"
    );
    assert.equal((await member.request("POST", "/api/community/posts", { form: badForm })).status, 400);

    const exifJpeg = await sharp({ create: { width: 120, height: 90, channels: 3, background: "#8cb9dd" } })
      .jpeg()
      .withExif({ IFD0: { Copyright: "PRIVATE_FAN_EXIF" } })
      .toBuffer();
    const okForm = new FormData();
    okForm.append("type", "moment");
    okForm.append("title", "Offline Goods Haul");
    okForm.append("body", "Got the acrylic standee today!");
    okForm.append("cardTone", "glacier");
    okForm.append("image", new Blob([new Uint8Array(exifJpeg)], { type: "image/jpeg" }), "goods.jpg");
    const p2 = await member.request("POST", "/api/community/posts", { form: okForm });
    assert.equal(p2.status, 201, p2.text);
    const p2Id = p2.body.item.id;
    assert.equal(p2.body.item.hasImage, true);
    assert.equal(p2.body.item.status, "pending");

    // Pending community photo is hidden from guests (404) and private/no-store for owner
    assert.equal((await guest.get(`/media/community/${p2Id}/full`)).status, 404);
    const ownerMedia = await member.get(`/media/community/${p2Id}/full`);
    assert.equal(ownerMedia.status, 200);
    assert.match(ownerMedia.headers.get("cache-control") ?? "", /private/);
    assert.ok(!ownerMedia.text.includes("PRIVATE_FAN_EXIF"));

    // Super Admin approves both posts -> visible publicly & likeable
    assert.equal((await admin.post(`/api/admin/community/${p1Id}/review`, { decision: "approve" })).status, 200);
    assert.equal((await admin.post(`/api/admin/community/${p2Id}/review`, { decision: "approve" })).status, 200);

    const pubMedia = await guest.get(`/media/community/${p2Id}/full`);
    assert.equal(pubMedia.status, 200);
    assert.equal(pubMedia.headers.get("content-type"), "image/webp");
    assert.match(pubMedia.headers.get("content-security-policy") ?? "", /sandbox/);

    const liked = await member.post(`/api/community/posts/${p1Id}/like`, {});
    assert.deepEqual(liked.body, { liked: true, likeCount: 1 });
    const unliked = await member.del(`/api/community/posts/${p1Id}/like`);
    assert.deepEqual(unliked.body, { liked: false, likeCount: 0 });

    // Verified artist post auto-approves immediately
    const pAuto = await verifiedArtist.post("/api/community/posts", {
      type: "prompt",
      title: "Winter Seal Scarf Idea",
      body: "Suggest themes for next month's fanart collage!",
      cardTone: "snow",
    });
    assert.equal(pAuto.status, 201);
    assert.equal(pAuto.body.item.status, "approved");
    assert.equal(pAuto.body.item.author.verified, true);

    // Other member cannot delete someone else's post (404); owner can delete cleanly
    assert.equal((await verifiedArtist.del(`/api/community/posts/${p2Id}`)).status, 404);
    assert.equal((await member.del(`/api/community/posts/${p2Id}`)).status, 200);
    assert.equal((await guest.get(`/media/community/${p2Id}/full`)).status, 404);

    await admin.del(`/api/admin/community/${p1Id}`);
    await admin.del(`/api/admin/community/${pAuto.body.item.id}`);
  });
});

// =============================================================================================
describe("N. Separation of Duties: Mod (Content) vs Admin (Settings) vs Super Admin", () => {
  it("enforces strict boundaries between Mod, System Admin, and Super Admin + live site_settings", async () => {
    const modClient = new Client(srv);
    const sysAdmin = new Client(srv);
    const targetMember = new Client(srv);

    const regMod = await modClient.register("staff_mod", "mod@example.com", STRONG);
    const regSys = await sysAdmin.register("sys_ops", "sysops@example.com", STRONG);
    const regMem = await targetMember.register("plain_mem", "plain@example.com", STRONG);

    // Super Admin appoints `sys_ops` as System Admin and `staff_mod` as Moderator
    assert.equal(
      (await admin.post(`/api/admin/users/${regSys.body.user.id}/role`, { role: "admin", verified: false })).status,
      200
    );
    assert.equal(
      (await sysAdmin.post(`/api/admin/users/${regMod.body.user.id}/role`, { role: "mod", verified: false })).status,
      200,
      "System Admin may appoint a Mod"
    );

    // Create a pending community post & pending artwork to test moderation boundaries
    const pendingPost = (
      await targetMember.post("/api/community/posts", {
        type: "letter",
        title: "Mod Queue Test",
        body: "Waiting for mod review",
      })
    ).body.item.id;
    const pendingArt = (
      await alice.upload(await makePng(), { fields: { title: "Mod Queue Art" } })
    ).body.item.id;

    // 1. Mod CAN moderate artworks, community posts, requests, and user/artist badges + ban user/artist
    assert.equal((await modClient.get("/api/admin/artworks?status=pending")).status, 200);
    assert.equal(
      (await modClient.post(`/api/admin/artworks/${pendingArt}/review`, { decision: "approve" })).status,
      200
    );
    assert.equal(
      (await modClient.post(`/api/admin/community/${pendingPost}/review`, { decision: "approve" })).status,
      200
    );
    assert.equal(
      (await modClient.post(`/api/admin/users/${regMem.body.user.id}/role`, { role: "user", verified: true })).status,
      200
    );

    // 2. Mod CANNOT touch System Settings, CANNOT appoint mod/admin, CANNOT ban sysAdmin or superadmin
    assert.equal((await modClient.get("/api/admin/settings")).status, 403);
    assert.equal(
      (
        await modClient.post("/api/admin/settings", {
          registrationOpen: false,
          uploadsEnabled: true,
          communityEnabled: true,
          requireApprovalForVerified: false,
          maxPendingPerUser: null,
          announcementBanner: "hack",
        })
      ).status,
      403
    );
    assert.equal(
      (await modClient.post(`/api/admin/users/${regMem.body.user.id}/role`, { role: "mod", verified: false })).status,
      403
    );
    assert.equal(
      (await modClient.post(`/api/admin/users/${regSys.body.user.id}/status`, { status: "banned" })).status,
      403
    );

    // 3. System Admin CAN manage site_settings & ban/demote Mod, CANNOT moderate content or appoint Admin
    assert.equal((await sysAdmin.get("/api/admin/artworks")).status, 403);
    assert.equal(
      (await sysAdmin.post(`/api/admin/artworks/${pendingArt}/review`, { decision: "reject", reason: "no" })).status,
      403
    );
    assert.equal((await sysAdmin.get("/api/admin/community")).status, 403);
    assert.equal((await sysAdmin.get("/api/admin/requests")).status, 403);
    assert.equal(
      (await sysAdmin.post(`/api/admin/users/${regMem.body.user.id}/role`, { isArtist: true, verified: true })).status,
      403,
      "System Admin cannot manage member artist/verified flags"
    );
    assert.equal(
      (await sysAdmin.post(`/api/admin/users/${regMem.body.user.id}/role`, { role: "admin", verified: false })).status,
      403,
      "Only Super Admin can appoint another Admin"
    );
    assert.equal(
      (await sysAdmin.post(`/api/admin/users/${regMem.body.user.id}/status`, { status: "banned" })).status,
      403,
      "System Admin only manages Mod staff accounts"
    );

    // System Admin updates live site_settings -> actually enforced across public API
    const saveSettings = await sysAdmin.post("/api/admin/settings", {
      registrationOpen: false,
      uploadsEnabled: false,
      communityEnabled: false,
      requireApprovalForVerified: true,
      maxPendingPerUser: 5,
      announcementBanner: "Maintenance window active",
    });
    assert.equal(saveSettings.status, 200);
    const pubSettings = await new Client(srv).get("/api/settings/public");
    assert.equal(pubSettings.status, 200);
    assert.equal(pubSettings.body.registrationOpen, false);
    assert.equal(pubSettings.body.announcementBanner, "Maintenance window active");

    // Enforced live: new registration, artist upload, and member community post are blocked; Super Admin still overrides
    assert.equal((await new Client(srv).register("late_user", "late@example.com", STRONG)).status, 403);
    assert.equal((await alice.upload(await makePng(), { fields: { title: "Blocked Upload" } })).status, 403);
    assert.equal(
      (await targetMember.post("/api/community/posts", { type: "letter", title: "Blocked", body: "Closed" })).status,
      403
    );
    const superOverride = await admin.upload(await makePng(), { fields: { title: "Super Override", category: "vtubel" } });
    assert.equal(superOverride.status, 201);

    // Restore settings cleanly
    assert.equal(
      (
        await sysAdmin.post("/api/admin/settings", {
          registrationOpen: true,
          uploadsEnabled: true,
          communityEnabled: true,
          requireApprovalForVerified: false,
          maxPendingPerUser: null,
          announcementBanner: "",
        })
      ).status,
      200
    );

    // System Admin can revoke Mod role back to user
    assert.equal(
      (await sysAdmin.post(`/api/admin/users/${regMod.body.user.id}/role`, { role: "user" })).status,
      200
    );

    await admin.del(`/api/artworks/${pendingArt}`);
    await admin.del(`/api/artworks/${superOverride.body.item.id}`);
    await admin.del(`/api/admin/community/${pendingPost}`);
  });

  it("supports orthogonal is_artist capability on Staff (Mod/Admin) with zero 404s and no self-approval", async () => {
    const guest = new Client(srv);
    const modDraw = new Client(srv);
    const sysDraw = new Client(srv);
    const promotedArtist = new Client(srv);

    const regMod = await modDraw.register("mod_canvas", "modcanvas@example.com", STRONG);
    const regSys = await sysDraw.register("sys_canvas", "syscanvas@example.com", STRONG);
    const regArt = await promotedArtist.register("art_to_mod", "arttomod@example.com", STRONG);

    assert.equal(
      (await admin.post(`/api/admin/users/${regSys.body.user.id}/role`, { role: "admin" })).status,
      200
    );
    assert.equal(
      (await sysDraw.post(`/api/admin/users/${regMod.body.user.id}/role`, { role: "mod" })).status,
      200
    );

    // Non-artist Mod & Admin are blocked from /api/artworks (403) and omitted from /api/artists (404)
    assert.equal((await modDraw.upload(await makePng(), { fields: { title: "Mod blocked" } })).status, 403);
    assert.equal((await sysDraw.upload(await makePng(), { fields: { title: "Admin blocked" } })).status, 403);
    assert.equal((await guest.get("/api/artists/mod_canvas")).status, 404);
    assert.equal((await guest.get("/api/artists/sys_canvas")).status, 404);

    // Non-artist Mod & Admin CAN still post in /api/community (auto-approved)
    const modComm = await modDraw.post("/api/community/posts", {
      type: "letter",
      title: "Mod Announcement",
      body: "Welcome everyone to the community wall!",
    });
    const sysComm = await sysDraw.post("/api/community/posts", {
      type: "letter",
      title: "Admin Update",
      body: "Scheduled upgrade finished smoothly.",
    });
    assert.equal(modComm.status, 201);
    assert.equal(modComm.body.item.status, "approved");
    assert.equal(sysComm.status, 201);
    assert.equal(sysComm.body.item.status, "approved");

    // Mod submits artist_upgrade request -> Mod CANNOT self-approve (403)
    const selfReq = await modDraw.post("/api/requests", {
      type: "artist_upgrade",
      portfolioUrl: "https://x.com/mod_canvas",
      note: "I also draw fanart",
    });
    assert.equal(selfReq.status, 201);
    assert.equal(
      (await modDraw.post(`/api/admin/requests/${selfReq.body.item.id}/review`, { decision: "approve" })).status,
      403,
      "Mod must never self-approve their own artist request"
    );

    // System Admin grants isArtist=true to Mod -> preserves role='mod' AND unlocks Gallery + /artist/:username
    const grantModArtist = await sysDraw.post(`/api/admin/users/${regMod.body.user.id}/role`, {
      isArtist: true,
    });
    assert.equal(grantModArtist.status, 200);
    assert.equal(grantModArtist.body.role, "mod");
    assert.equal(grantModArtist.body.isArtist, true);

    const modArt = await modDraw.upload(await makePng(), { fields: { title: "Mod Artist Fanart" } });
    assert.equal(modArt.status, 201);
    assert.equal(modArt.body.item.status, "approved");
    assert.equal(modArt.body.item.uploaderRole, "mod");
    assert.equal(modArt.body.item.uploaderIsArtist, true);
    assert.equal(
      (await modDraw.upload(await makePng(), { fields: { title: "Mod VTubel Blocked", category: "vtubel" } })).status,
      403
    );

    const modProfile = await guest.get("/api/artists/mod_canvas");
    assert.equal(modProfile.status, 200);
    assert.equal(modProfile.body.artist.role, "mod");
    assert.equal(modProfile.body.artist.isArtist, true);

    // Super Admin grants isArtist=true (unverified) to System Admin -> upload stays PENDING until Mod approves!
    assert.equal(
      (await admin.post(`/api/admin/users/${regSys.body.user.id}/role`, { isArtist: true, verified: false })).status,
      200
    );
    const sysArtPending = await sysDraw.upload(await makePng(), { fields: { title: "Admin Artist Pending" } });
    assert.equal(sysArtPending.status, 201);
    assert.equal(
      sysArtPending.body.item.status,
      "pending",
      "Unverified Admin-Artist artwork must go through Mod review (Separation of Duties)"
    );
    assert.equal(
      (await modDraw.post(`/api/admin/artworks/${sysArtPending.body.item.id}/review`, { decision: "approve" }))
        .status,
      200
    );
    const sysProfile = await guest.get("/api/artists/sys_canvas");
    assert.equal(sysProfile.status, 200);
    assert.equal(sysProfile.body.artist.role, "admin");
    assert.equal(sysProfile.body.artist.isArtist, true);

    // Promoting an existing Artist to Mod PRESERVES their isArtist=true flag and portfolio
    assert.equal(
      (await modDraw.post(`/api/admin/users/${regArt.body.user.id}/role`, { isArtist: true, verified: true })).status,
      200
    );
    const promoteKeep = await sysDraw.post(`/api/admin/users/${regArt.body.user.id}/role`, { role: "mod" });
    assert.equal(promoteKeep.status, 200);
    assert.equal(promoteKeep.body.role, "mod");
    assert.equal(promoteKeep.body.isArtist, true);
    assert.equal(promoteKeep.body.verified, true);
    assert.equal((await guest.get("/api/artists/art_to_mod")).status, 200);

    // Cleanup
    await admin.del(`/api/artworks/${modArt.body.item.id}`);
    await admin.del(`/api/artworks/${sysArtPending.body.item.id}`);
    await admin.del(`/api/admin/community/${modComm.body.item.id}`);
    await admin.del(`/api/admin/community/${sysComm.body.item.id}`);
  });
});

// =============================================================================================
describe("O. 3-Tier Archival Image Quality & Multi-Provider Storage Routing", () => {
  function createMemoryDriver(name: StorageProvider): {
    driver: StorageDriver;
    store: Map<string, Buffer>;
  } {
    const store = new Map<string, Buffer>();
    const driver: StorageDriver = {
      name,
      async put(key, body) {
        store.set(key, Buffer.from(body));
      },
      async getStream(key) {
        const buf = store.get(key);
        if (!buf) return null;
        return { stream: Readable.from(buf), contentLength: buf.length };
      },
      async getBuffer(key) {
        const buf = store.get(key);
        return buf ? Buffer.from(buf) : null;
      },
      async delete(keys) {
        for (const k of keys) store.delete(k);
      },
      async healthCheck() {
        return { ok: true, detail: `memory:${name}` };
      },
    };
    return { driver, store };
  }

  it("saves 3-tier sRGB WebP with alpha intact, strips EXIF, and enforces download ACL/headers", async () => {
    const alphaPng = await sharp({
      create: { width: 120, height: 90, channels: 4, background: { r: 72, g: 138, b: 196, alpha: 0.45 } },
    })
      .png()
      .toBuffer();

    const up = await alice.upload(alphaPng, { fields: { title: "Tranh Hải Cẩu Alpha!" } });
    assert.equal(up.status, 201);
    const id = up.body.item.id;
    assert.equal(up.body.item.hasOriginal, true);
    assert.equal(up.body.item.downloadUrl, `/media/${id}/download`);

    // Pending download is hidden from guests (404), allowed for owner with private/no-store
    const guest = new Client(srv);
    assert.equal((await guest.get(`/media/${id}/download`)).status, 404);
    const ownerDl = await alice.get(`/media/${id}/download`);
    assert.equal(ownerDl.status, 200);
    assert.match(ownerDl.headers.get("cache-control") ?? "", /private/);
    assert.match(ownerDl.headers.get("content-disposition") ?? "", /^attachment; filename="tranh-hai-cau-alpha-/);

    // Approve -> public immutable archival download with preserved alpha channel
    assert.equal((await admin.post(`/api/admin/artworks/${id}/review`, { decision: "approve" })).status, 200);
    const pubDl = await fetch(`${srv.base}/media/${id}/download`);
    assert.equal(pubDl.status, 200);
    assert.equal(pubDl.headers.get("content-type"), "image/webp");
    assert.match(pubDl.headers.get("cache-control") ?? "", /immutable/);
    assert.match(pubDl.headers.get("content-security-policy") ?? "", /sandbox/);
    const dlBuf = Buffer.from(await pubDl.arrayBuffer());
    const meta = await sharp(dlBuf).metadata();
    assert.equal(meta.format, "webp");
    assert.equal(meta.hasAlpha, true);
    assert.equal(meta.width, 120);
    assert.equal(meta.height, 90);

    await alice.del(`/api/artworks/${id}`);
  });

  it("routes artworks to R2 and community photos to B2 independently while serving legacy local rows", async () => {
    const r2 = createMemoryDriver("r2");
    const b2 = createMemoryDriver("b2");
    const multiSrv = await startServer({}, true, {
      storage: { artworkProvider: "r2", communityProvider: "b2" },
      storageDrivers: { r2: r2.driver, b2: b2.driver },
    });

    try {
      await seedSuperadmin(multiSrv, ADMIN_PASS);
      const owner = new Client(multiSrv);
      assert.equal((await owner.login("kiki_owner", ADMIN_PASS)).status, 200);

      // Artwork writes all 3 variants into R2 only (0 files in B2 or local uploads)
      const artRes = await owner.upload(await makePng(160, 120), { fields: { title: "R2 Artwork" } });
      assert.equal(artRes.status, 201, artRes.text);
      const artId = artRes.body.item.id;
      assert.equal(r2.store.size, 3, "thumb + full + original stored in R2");
      assert.equal(b2.store.size, 0);

      // Community photo writes 2 variants into B2 only
      const form = new FormData();
      form.append("type", "moment");
      form.append("title", "B2 Community Photo");
      form.append("body", "Stored cleanly in Backblaze B2!");
      form.append("image", new Blob([new Uint8Array(await makeJpeg(100, 80))], { type: "image/jpeg" }), "photo.jpg");
      const commRes = await owner.request("POST", "/api/community/posts", { form });
      assert.equal(commRes.status, 201, commRes.text);
      const postId = commRes.body.item.id;
      assert.equal(b2.store.size, 2, "thumb + full stored in B2");

      // Both media endpoints stream cleanly from their respective providers
      const guest = new Client(multiSrv);
      assert.equal((await guest.get(`/media/${artId}/full`)).status, 200);
      assert.equal((await guest.get(`/media/${artId}/download`)).status, 200);
      assert.equal((await guest.get(`/media/community/${postId}/full`)).status, 200);

      // Staff stats accurately report configured providers & per-provider byte totals
      const stats = await owner.get("/api/admin/stats");
      assert.equal(stats.status, 200);
      assert.equal(stats.body.storage.artworkProvider, "r2");
      assert.equal(stats.body.storage.communityProvider, "b2");
      assert.deepEqual(stats.body.storage.configuredProviders, ["local", "r2", "b2"]);
      const r2Row = stats.body.storage.byProvider.find((p: any) => p.provider === "r2");
      const b2Row = stats.body.storage.byProvider.find((p: any) => p.provider === "b2");
      assert.equal(r2Row.artworks, 1);
      assert.ok(r2Row.bytes > 0);
      assert.equal(b2Row.communityPosts, 1);
      assert.ok(b2Row.bytes > 0);

      // Deleting removes all variants from the exact provider recorded on each row
      assert.equal((await owner.del(`/api/artworks/${artId}`)).status, 200);
      assert.equal(r2.store.size, 0);
      assert.equal((await owner.del(`/api/community/posts/${postId}`)).status, 200);
      assert.equal(b2.store.size, 0);
    } finally {
      await multiSrv.close();
    }
  });

  it("enforces soft storage cap (507) before writing to cloud storage so free tier is never exceeded", async () => {
    const r2 = createMemoryDriver("r2");
    const cappedSrv = await startServer({}, true, {
      storage: {
        artworkProvider: "r2",
        communityProvider: "r2",
        softCapBytes: { local: null, r2: 120, b2: null },
      },
      storageDrivers: { r2: r2.driver },
    });

    try {
      await seedSuperadmin(cappedSrv, ADMIN_PASS);
      const owner = new Client(cappedSrv);
      assert.equal((await owner.login("kiki_owner", ADMIN_PASS)).status, 200);

      const blocked = await owner.upload(await makePng(160, 120), { fields: { title: "Over Soft Cap" } });
      assert.equal(blocked.status, 507);
      assert.equal(blocked.body.error.code, "storage_quota_reached");
      assert.equal(r2.store.size, 0, "no objects may be written to R2 once soft cap would be exceeded");

      const stats = await owner.get("/api/admin/stats");
      const r2Row = stats.body.storage.byProvider.find((p: any) => p.provider === "r2");
      assert.equal(r2Row.softCapBytes, 120);
      assert.equal(stats.body.database.kind, "local");
    } finally {
      await cappedSrv.close();
    }
  });

  it("requires TURSO_AUTH_TOKEN when a remote libSQL URL is configured", async () => {
    const cfg = loadConfig({
      dataDir: srv.dataDir,
      database: { url: "libsql://example-db.turso.io", authToken: null },
    });
    await assert.rejects(() => openDb(cfg), /TURSO_AUTH_TOKEN/);
    assert.equal(srv.db.kind, "local");
  });
});

// =============================================================================================
describe("P. Password Reset (OWASP), Security Alerts, Email Change, Sessions & Avatar", () => {
  it("forgot-password OTP: no account enumeration, hashed single-use code, revokes sessions, unlocks account", async () => {
    const userClient = new Client(srv);
    const otherDevice = new Client(srv);
    assert.equal((await userClient.register("reset_seal", "reset_seal@example.com", STRONG)).status, 201);
    assert.equal((await otherDevice.login("reset_seal", STRONG)).status, 200);

    // Lock the account to verify legitimate reset clears lockout
    await srv.db.run(
      "UPDATE users SET failed_logins = 5, locked_until = ? WHERE username = 'reset_seal'",
      Date.now() + 600_000
    );

    const beforeEmails = srv.sentEmails.length;
    const unknownRes = await new Client(srv).post("/api/auth/forgot-password", {
      email: "nobody_really@example.com",
    });
    const knownRes = await new Client(srv).post("/api/auth/forgot-password", {
      email: "RESET_SEAL@EXAMPLE.COM",
    });

    assert.equal(unknownRes.status, 200);
    assert.equal(knownRes.status, 200);
    assert.deepEqual(unknownRes.body, knownRes.body, "anti-enumeration: identical body");

    // Only the real active user received an OTP email; response never contains the code
    const newEmails = srv.sentEmails.slice(beforeEmails);
    assert.equal(newEmails.length, 1);
    assert.equal(newEmails[0].kind, "otp");
    assert.equal(newEmails[0].purpose, "reset");
    assert.equal(newEmails[0].to, "reset_seal@example.com");
    const code = newEmails[0].code!;
    assert.match(code, /^\d{6}$/);
    assert.ok(!knownRes.text.includes(code));

    // Raw code is never stored in DB (only salted hash)
    const rows = await srv.db.all<{ code_hash: string }>(
      "SELECT code_hash FROM password_otps WHERE user_id = (SELECT id FROM users WHERE username = 'reset_seal')"
    );
    assert.equal(rows.length, 1);
    assert.ok(!rows[0].code_hash.includes(code));
    assert.equal(rows[0].code_hash.length, 64);

    // 60s per-user cooldown suppresses duplicate email spam while returning same 200
    const cooldownRes = await new Client(srv).post("/api/auth/forgot-password", {
      email: "reset_seal@example.com",
    });
    assert.equal(cooldownRes.status, 200);
    assert.deepEqual(cooldownRes.body, knownRes.body);
    assert.equal(srv.sentEmails.length, beforeEmails + 1);

    // Unknown email and wrong code give the identical generic error
    const wrongCode = code === "000000" ? "111111" : "000000";
    const unknownReset = await new Client(srv).post("/api/auth/reset-password", {
      email: "nobody_really@example.com",
      code: wrongCode,
      newPassword: "N3w-Archival-Seal-2026!",
    });
    const wrongReset = await new Client(srv).post("/api/auth/reset-password", {
      email: "reset_seal@example.com",
      code: wrongCode,
      newPassword: "N3w-Archival-Seal-2026!",
    });
    assert.equal(unknownReset.status, 400);
    assert.equal(wrongReset.status, 400);
    assert.deepEqual(unknownReset.body, wrongReset.body, "anti-enumeration: identical OTP error");

    // Malformed code rejected by validation
    assert.equal(
      (await new Client(srv).post("/api/auth/reset-password", { email: "reset_seal@example.com", code: "12ab", newPassword: "N3w-Archival-Seal-2026!" })).status,
      400
    );

    // Correct code but reused/weak password -> 400 and the code is NOT burned
    assert.equal(
      (await new Client(srv).post("/api/auth/reset-password", { email: "reset_seal@example.com", code, newPassword: STRONG })).status,
      400
    );
    assert.equal(
      (await new Client(srv).post("/api/auth/reset-password", { email: "reset_seal@example.com", code, newPassword: "short" })).status,
      400
    );

    // Complete password reset (code with a space pasted from the email is accepted)
    const freshPass = "N3w-Archival-Seal-2026!";
    const resetRes = await new Client(srv).post("/api/auth/reset-password", {
      email: "Reset_Seal@example.com",
      code: `${code.slice(0, 3)} ${code.slice(3)}`,
      newPassword: freshPass,
    });
    assert.equal(resetRes.status, 200, resetRes.text);

    // Single-use: replay fails
    assert.equal(
      (await new Client(srv).post("/api/auth/reset-password", { email: "reset_seal@example.com", code, newPassword: "Another-Str0ng-2026!" })).status,
      400
    );

    // All existing sessions were revoked, old password fails, new password succeeds (lockout cleared)
    assert.equal((await userClient.get("/api/me/artworks")).status, 401);
    assert.equal((await otherDevice.get("/api/me/artworks")).status, 401);
    assert.equal((await new Client(srv).login("reset_seal", STRONG)).status, 401);
    assert.equal((await new Client(srv).login("reset_seal", freshPass)).status, 200);

    // Security alert email was sent after reset
    const lastMail = srv.sentEmails[srv.sentEmails.length - 1];
    assert.equal(lastMail.kind, "password_changed");
    assert.equal(lastMail.to, "reset_seal@example.com");
  });

  it("forgot-password OTP is invalidated after 5 wrong attempts, rejects expired codes, and enforces IP rate limiting", async () => {
    const s = await startServer({ forgotPasswordPerIp: 2 }, true, { passwordResetTtlMs: 1 });
    try {
      const u = new Client(s);
      await u.register("exp_user", "exp_user@example.com", STRONG);
      assert.equal((await new Client(s).post("/api/auth/forgot-password", { email: "exp_user@example.com" })).status, 200);
      const code = lastOtp(s, "exp_user@example.com", "reset");

      await new Promise((r) => setTimeout(r, 15));
      assert.equal(
        (await new Client(s).post("/api/auth/reset-password", { email: "exp_user@example.com", code, newPassword: "Fresh-Pass-2026!" })).status,
        400,
        "expired code must be rejected"
      );

      // 2nd request within limit -> 200, 3rd -> 429 with Retry-After
      assert.equal((await new Client(s).post("/api/auth/forgot-password", { email: "x@example.com" })).status, 200);
      const blocked = await new Client(s).post("/api/auth/forgot-password", { email: "y@example.com" });
      assert.equal(blocked.status, 429);
      assert.ok(blocked.headers.get("retry-after"));
    } finally {
      await s.close();
    }

    const s2 = await startServer();
    try {
      const u = new Client(s2);
      await u.register("brute_user", "brute_user@example.com", STRONG);
      assert.equal((await new Client(s2).post("/api/auth/forgot-password", { email: "brute_user@example.com" })).status, 200);
      const code = lastOtp(s2, "brute_user@example.com", "reset");
      const wrong = code === "999999" ? "888888" : "999999";
      for (let i = 0; i < 5; i++) {
        const r = await new Client(s2).post("/api/auth/reset-password", {
          email: "brute_user@example.com",
          code: wrong,
          newPassword: "Fresh-Pass-2026!",
        });
        assert.equal(r.status, 400);
        assert.equal(r.body.error.code, "invalid_otp");
      }
      // Even the correct code is now dead
      assert.equal(
        (await new Client(s2).post("/api/auth/reset-password", { email: "brute_user@example.com", code, newPassword: "Fresh-Pass-2026!" })).status,
        400
      );
      assert.equal((await new Client(s2).login("brute_user", STRONG)).status, 200);
    } finally {
      await s2.close();
    }
  });

  it("change-password rejects same password, rotates sessions, sends alert email, and removed endpoints return 404", async () => {
    const dev1 = new Client(srv);
    const dev2 = new Client(srv);
    assert.equal((await dev1.register("sec_profile", "sec_old@example.com", STRONG)).status, 201);
    assert.equal((await dev2.login("sec_profile", STRONG)).status, 200);

    // Same password rejected on change-password
    assert.equal(
      (await dev1.post("/api/auth/change-password", { currentPassword: STRONG, newPassword: STRONG })).status,
      400
    );

    // Extra fields (e.g. legacy OTP code) rejected by strict schema
    assert.equal(
      (await dev1.post("/api/auth/change-password", { currentPassword: STRONG, newPassword: "Fresh-Seal-Pass-2026!", code: "000000" })).status,
      400
    );

    // Valid password change rotates current session, kills other sessions, and sends alert email
    const mailCountBefore = srv.sentEmails.length;
    const ok = await dev1.post("/api/auth/change-password", {
      currentPassword: STRONG,
      newPassword: "Fresh-Seal-Pass-2026!",
    });
    assert.equal(ok.status, 200, ok.text);
    dev1.csrf = ok.body.csrfToken;
    assert.equal((await dev2.get("/api/me/artworks")).status, 401, "other session revoked");
    assert.equal((await dev1.get("/api/me/artworks")).status, 200, "current session survives");

    const notice = srv.sentEmails[mailCountBefore];
    assert.equal(notice.kind, "password_changed");
    assert.equal(notice.to, "sec_old@example.com");

    // Removed legacy endpoints are unreachable
    assert.equal((await dev1.post("/api/auth/email", { currentPassword: "Fresh-Seal-Pass-2026!", newEmail: "sec_new@example.com" })).status, 404);
    assert.equal((await dev1.get("/api/auth/sessions")).status, 404);
    assert.equal((await dev1.post("/api/auth/logout-all", {})).status, 404);
    assert.equal((await dev1.post("/api/auth/change-password/request-otp", { currentPassword: "Fresh-Seal-Pass-2026!" })).status, 404);
  });

  it("avatar upload strips EXIF, re-encodes to 256x256 WebP, streams hardened media, and cleans up on removal", async () => {
    const c = new Client(srv);
    assert.equal((await c.register("avatar_seal", "avatar_seal@example.com", STRONG)).status, 201);

    // Rejects SVG upload
    const badForm = new FormData();
    badForm.append(
      "avatar",
      new Blob([Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')], {
        type: "image/svg+xml",
      }),
      "bad.svg"
    );
    assert.equal((await c.request("POST", "/api/auth/avatar", { form: badForm })).status, 400);

    // Upload real JPEG with EXIF -> becomes 256x256 WebP without EXIF
    const secret = "AVATAR_EXIF_SECRET_42";
    const jpeg = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#4b8fc2" } })
      .jpeg()
      .withExif({ IFD0: { Artist: secret } })
      .toBuffer();

    const okForm = new FormData();
    okForm.append("avatar", new Blob([new Uint8Array(jpeg)], { type: "image/jpeg" }), "me.jpg");
    const up = await c.request("POST", "/api/auth/avatar", { form: okForm });
    assert.equal(up.status, 200, up.text);
    const avatarUrl: string = up.body.user.avatarUrl;
    assert.match(avatarUrl, /^\/media\/avatar\/avatar_seal\?v=[a-f0-9]{8}$/);

    // Fetch avatar publicly -> 256x256 WebP, no EXIF, immutable cache
    const res = await fetch(srv.base + avatarUrl);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "image/webp");
    assert.match(res.headers.get("cache-control") ?? "", /immutable/);
    const buf = Buffer.from(await res.arrayBuffer());
    assert.ok(!buf.includes(secret));
    const meta = await sharp(buf).metadata();
    assert.equal(meta.format, "webp");
    assert.equal(meta.width, 256);
    assert.equal(meta.height, 256);

    // Delete avatar -> returns null avatarUrl and 404 on media route
    const del = await c.del("/api/auth/avatar");
    assert.equal(del.status, 200);
    assert.equal(del.body.user.avatarUrl, null);
    assert.equal((await new Client(srv).get("/media/avatar/avatar_seal")).status, 404);
  });
});
