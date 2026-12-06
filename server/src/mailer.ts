import nodemailer, { type Transporter } from "nodemailer";
import type { AppConfig, MailDriver } from "./config.js";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface PasswordOtpEmailInput {
  to: string;
  username: string;
  code: string;
  purpose: "reset";
  ttlMinutes: number;
}

export interface Mailer {
  readonly driver: MailDriver;
  send(msg: EmailMessage): Promise<void>;
  /** Sends a 6-digit one-time code for forgot-password recovery. */
  sendPasswordOtp(input: PasswordOtpEmailInput): Promise<void>;
  sendPasswordChangedNotice(input: {
    to: string;
    username: string;
    method: "reset" | "change";
  }): Promise<void>;
  verifyConnection(): Promise<{ ok: boolean; detail: string }>;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function wrapEmailHtml(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="vi">
  <body style="margin:0;padding:24px;background:#f4f8fc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#14283d;">
    <div style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #d7e5f2;border-radius:16px;overflow:hidden;">
      <div style="padding:20px 24px;background:linear-gradient(135deg,#e9f3fc,#f7fbff);border-bottom:1px solid #d7e5f2;">
        <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#3979b0;font-weight:600;">Project Hải Cẩu · Ki Ki Vtubel</div>
        <h1 style="margin:6px 0 0;font-size:20px;line-height:1.3;color:#14283d;">${escapeHtml(title)}</h1>
      </div>
      <div style="padding:24px;font-size:14px;line-height:1.65;color:#274059;">
        ${bodyHtml}
      </div>
      <div style="padding:14px 24px;background:#f8fbfe;border-top:1px solid #e4eef7;font-size:12px;color:#627b94;">
        Email tự động từ hệ thống bảo mật Project Hải Cẩu. Vui lòng không trả lời email này.
      </div>
    </div>
  </body>
</html>`;
}

function buildOtpEmail(input: PasswordOtpEmailInput): EmailMessage {
  const safeUser = escapeHtml(input.username);
  const code = input.code.replace(/\D/g, "");
  const subject = `[Project Hải Cẩu] Mã xác minh đặt lại mật khẩu: ${code}`;
  const text = [
    `Xin chào @${input.username},`,
    "",
    "Mã xác minh (OTP) để đặt lại mật khẩu tài khoản Project Hải Cẩu của bạn là:",
    "",
    `    ${code}`,
    "",
    `Mã chỉ dùng được 1 lần, hết hạn sau ${input.ttlMinutes} phút và sẽ bị vô hiệu nếu nhập sai 5 lần.`,
    "Tuyệt đối không chia sẻ mã này cho bất kỳ ai, kể cả Quản trị viên.",
    "",
    "Nếu bạn không gửi yêu cầu này, hãy bỏ qua email — mật khẩu hiện tại của bạn vẫn an toàn.",
  ].join("\n");

  const spaced = escapeHtml(code.split("").join(" "));
  const html = wrapEmailHtml(
    "Mã xác minh đặt lại mật khẩu",
    `<p style="margin:0 0 12px;">Xin chào <strong>@${safeUser}</strong>,</p>
     <p style="margin:0 0 16px;">Dùng mã xác minh dưới đây để <strong>đặt lại mật khẩu</strong> cho tài khoản <strong>Project Hải Cẩu</strong> của bạn. Mã chỉ dùng được <strong>1 lần</strong> và hết hạn sau <strong>${input.ttlMinutes} phút</strong>.</p>
     <div style="margin:20px 0;text-align:center;">
       <div style="display:inline-block;padding:14px 26px;border-radius:12px;background:#e9f3fc;border:1px solid #bcd6ec;font-family:'SFMono-Regular',Consolas,'Liberation Mono',monospace;font-size:30px;font-weight:700;letter-spacing:0.18em;color:#1f4f7a;">${spaced}</div>
     </div>
     <p style="margin:0 0 10px;font-size:12px;color:#5a748e;">Mã sẽ bị vô hiệu nếu nhập sai 5 lần. Tuyệt đối không chia sẻ mã này cho bất kỳ ai, kể cả Quản trị viên.</p>
     <p style="margin:14px 0 0;font-size:13px;color:#5a748e;">Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email — mật khẩu hiện tại của bạn không bị thay đổi.</p>`
  );

  return { to: input.to, subject, text, html };
}

function buildPasswordChangedEmail(input: {
  to: string;
  username: string;
  method: "reset" | "change";
}): EmailMessage {
  const safeUser = escapeHtml(input.username);
  const verb =
    input.method === "reset"
      ? "vừa được đặt lại bằng mã xác minh gửi qua email"
      : "vừa được thay đổi trong mục Cài đặt tài khoản";
  const subject = "[Project Hải Cẩu] Cảnh báo bảo mật: Mật khẩu đã được thay đổi";
  const text = [
    `Xin chào @${input.username},`,
    "",
    `Mật khẩu tài khoản Project Hải Cẩu của bạn ${verb}.`,
    "Mọi phiên đăng nhập trên các thiết bị khác đã tự động bị đăng xuất để bảo vệ tài khoản.",
    "",
    "Nếu đây không phải là bạn, hãy sử dụng chức năng Quên mật khẩu ngay lập tức hoặc liên hệ Quản trị viên.",
  ].join("\n");

  const html = wrapEmailHtml(
    "Mật khẩu tài khoản đã được cập nhật",
    `<p style="margin:0 0 12px;">Xin chào <strong>@${safeUser}</strong>,</p>
     <p style="margin:0 0 12px;">Mật khẩu tài khoản <strong>Project Hải Cẩu</strong> của bạn ${escapeHtml(verb)}.</p>
     <p style="margin:0 0 12px;">Toàn bộ phiên đăng nhập cũ trên các thiết bị khác đã được thu hồi tự động theo tiêu chuẩn bảo mật.</p>
     <p style="margin:0;font-size:13px;color:#8a2f2f;">Nếu bạn không thực hiện thao tác này, hãy dùng tính năng Quên mật khẩu ngay lập tức hoặc báo cho Quản trị viên.</p>`
  );

  return { to: input.to, subject, text, html };
}

abstract class BaseMailer implements Mailer {
  abstract readonly driver: MailDriver;
  abstract send(msg: EmailMessage): Promise<void>;
  abstract verifyConnection(): Promise<{ ok: boolean; detail: string }>;

  sendPasswordOtp(input: PasswordOtpEmailInput): Promise<void> {
    return this.send(buildOtpEmail(input));
  }

  sendPasswordChangedNotice(input: {
    to: string;
    username: string;
    method: "reset" | "change";
  }): Promise<void> {
    return this.send(buildPasswordChangedEmail(input));
  }
}

class SmtpMailer extends BaseMailer {
  readonly driver: MailDriver = "smtp";
  private readonly transporter: Transporter;
  private readonly from: string;
  private readonly summary: string;

  constructor(config: AppConfig) {
    super();
    const smtp = config.mail.smtp;
    if (!smtp) {
      throw new Error("SMTP_HOST, SMTP_USER, and SMTP_PASS are required when MAIL_DRIVER=smtp.");
    }
    this.from = config.mail.from;
    this.summary = `${smtp.user} via ${smtp.host}:${smtp.port}`;
    this.transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: { user: smtp.user, pass: smtp.pass },
    });
  }

  async send(msg: EmailMessage): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: msg.to,
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
    });
  }

  async verifyConnection(): Promise<{ ok: boolean; detail: string }> {
    try {
      await this.transporter.verify();
      return { ok: true, detail: `SMTP ready (${this.summary})` };
    } catch (err) {
      return {
        ok: false,
        detail: err instanceof Error ? err.message : "SMTP verification failed",
      };
    }
  }
}

class ResendMailer extends BaseMailer {
  readonly driver: MailDriver = "resend";
  private readonly apiKey: string;
  private readonly from: string;

  constructor(config: AppConfig) {
    super();
    if (!config.mail.resendApiKey) {
      throw new Error("RESEND_API_KEY is required when MAIL_DRIVER=resend.");
    }
    this.apiKey = config.mail.resendApiKey;
    this.from = config.mail.from;
  }

  async send(msg: EmailMessage): Promise<void> {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: this.from,
        to: [msg.to],
        subject: msg.subject,
        text: msg.text,
        html: msg.html,
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Resend API failed (${res.status}): ${detail.slice(0, 160)}`);
    }
  }

  async verifyConnection(): Promise<{ ok: boolean; detail: string }> {
    return { ok: true, detail: `Resend API configured (from: ${this.from})` };
  }
}

class ConsoleMailer extends BaseMailer {
  readonly driver: MailDriver = "console";
  private readonly quiet: boolean;

  constructor(quiet = false) {
    super();
    this.quiet = quiet;
  }

  async send(msg: EmailMessage): Promise<void> {
    if (this.quiet) return;
    console.log(
      `\n[mailer:console] To: ${msg.to}\nSubject: ${msg.subject}\n---\n${msg.text}\n---\n`
    );
  }

  async verifyConnection(): Promise<{ ok: boolean; detail: string }> {
    return {
      ok: true,
      detail: "Console dev mode (configure SMTP_USER + SMTP_PASS in server/.env for real Gmail delivery)",
    };
  }
}

export function createMailer(config: AppConfig, opts: { quietConsole?: boolean } = {}): Mailer {
  if (config.mail.driver === "smtp") {
    if (!config.mail.smtp && !config.isProd) {
      // Dev convenience: MAIL_DRIVER=smtp but SMTP_PASS (Gmail App Password) not filled in yet.
      console.warn(
        "[mailer] MAIL_DRIVER=smtp nhưng thiếu SMTP_HOST/SMTP_USER/SMTP_PASS → tạm dùng chế độ console (mã OTP in ra terminal). Điền Gmail App Password vào SMTP_PASS trong server/.env để gửi email thật."
      );
      return new ConsoleMailer(opts.quietConsole);
    }
    return new SmtpMailer(config);
  }
  if (config.mail.driver === "resend") return new ResendMailer(config);
  return new ConsoleMailer(opts.quietConsole);
}
