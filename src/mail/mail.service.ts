import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";

/**
 * Provider-agnostic transactional mailer over SMTP. Configure any provider
 * (SES, Brevo, Mailtrap, Resend-SMTP, …) purely through SMTP_* env vars — no
 * vendor SDKs. When SMTP is not configured (local dev), emails are logged
 * instead of sent so flows remain testable without credentials.
 */
@Injectable()
export class MailerService implements OnModuleInit {
  private readonly logger = new Logger(MailerService.name);
  private transporter: Transporter | null = null;

  constructor(private readonly config: ConfigService) {}

  onModuleInit(): void {
    const host = this.config.get<string>("SMTP_HOST");
    if (!host) {
      this.logger.warn(
        "SMTP_HOST not set — emails will be logged, not delivered.",
      );
      return;
    }

    const user = this.config.get<string>("SMTP_USER");
    const pass = this.config.get<string>("SMTP_PASS");
    const port = this.config.get<number>("SMTP_PORT") ?? 587;

    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465, // implicit TLS on 465, STARTTLS otherwise
      auth: user && pass ? { user, pass } : undefined,
    });
  }

  async sendPasswordReset(email: string, resetUrl: string): Promise<void> {
    const subject = "Reset your Nitrogan password";
    const text =
      `We received a request to reset your password.\n\n` +
      `Reset it here (link expires in 1 hour):\n${resetUrl}\n\n` +
      `If you didn't request this, you can safely ignore this email.`;
    const html =
      `<p>We received a request to reset your password.</p>` +
      `<p><a href="${resetUrl}">Reset your password</a> (link expires in 1 hour).</p>` +
      `<p>If you didn't request this, you can safely ignore this email.</p>`;

    await this.send(email, subject, text, html);
  }

  private async send(
    to: string,
    subject: string,
    text: string,
    html: string,
  ): Promise<void> {
    const from =
      this.config.get<string>("MAIL_FROM") ??
      "Nitrogan <no-reply@nitrogan.dev>";

    if (!this.transporter) {
      // Dev fallback: surface the content (incl. any reset URL) in logs.
      this.logger.log(`[mail:dev] To: ${to} | ${subject}\n${text}`);
      return;
    }

    await this.transporter.sendMail({ from, to, subject, text, html });
    this.logger.log(`Sent "${subject}" to ${to}`);
  }
}
