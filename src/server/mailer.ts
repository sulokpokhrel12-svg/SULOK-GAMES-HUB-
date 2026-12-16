import nodemailer from 'nodemailer';
import { db } from './db.ts';

export interface OrderEmailPayload {
  orderCode: string;
  customerName: string;
  customerEmail: string;
  gameName: string;
  packageName: string;
  playerUid: string;
  payableAmount: number;
  discountAmount: number;
  transactionRef: string;
  status: string;
}

export function isSmtpConfigured(): boolean {
  const user = process.env.GMAIL_USER?.trim();
  const pass = process.env.GMAIL_APP_PASSWORD?.trim();
  return Boolean(user && pass);
}

function getTransporter() {
  const user = process.env.GMAIL_USER?.trim();
  const pass = process.env.GMAIL_APP_PASSWORD?.trim();
  if (!user || !pass) return null;
  return nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass },
  });
}

function escapeHtml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendOrderNotificationEmail(
  eventType: 'NEW_ORDER' | 'PAYMENT_VERIFIED' | 'PAYMENT_REJECTED' | 'ORDER_COMPLETED' | 'TEST_EMAIL',
  payload: OrderEmailPayload
): Promise<{ status: 'sent' | 'logged_unconfigured' | 'failed'; errorMessage: string | null }> {
  const recipient = process.env.NOTIFY_EMAIL?.trim() || 'sulokpokhrel12@gmail.com';
  const eventLabels: Record<typeof eventType, string> = {
    NEW_ORDER: 'New Order Submitted',
    PAYMENT_VERIFIED: 'Payment Verified',
    PAYMENT_REJECTED: 'Payment Rejected',
    ORDER_COMPLETED: 'Order Completed',
    TEST_EMAIL: 'SMTP Configuration Test',
  };

  const subject = `[SULOK GAMES HUB] ${eventLabels[eventType]} — ${payload.orderCode} (${payload.gameName})`;
  const text = [
    `SULOK GAMES HUB — ${eventLabels[eventType]}`,
    `Order ID: ${payload.orderCode}`,
    `Customer Name: ${payload.customerName}`,
    `Customer Email: ${payload.customerEmail}`,
    `Game Name: ${payload.gameName}`,
    `Package: ${payload.packageName}`,
    `Player UID: ${payload.playerUid}`,
    `Amount Paid: Rs. ${payload.payableAmount}`,
    `Surprise Discount: Rs. ${payload.discountAmount}`,
    `Payment Reference: ${payload.transactionRef}`,
    `Order Status: ${payload.status}`,
  ].join('\n');

  const html = `
    <div style="font-family: 'Plus Jakarta Sans', Arial, sans-serif; background:#060913; color:#f1f5f9; padding:24px; border-radius:12px;">
      <h2 style="margin:0 0 8px; color:#f59e0b;">SULOK GAMES HUB — ${escapeHtml(eventLabels[eventType])}</h2>
      <p style="margin:0 0 18px; color:#94a3b8; font-size:13px;">YOUR GAME. YOUR POWER. YOUR HUB.</p>
      <table style="width:100%; border-collapse:collapse; background:#0d1326; border:1px solid #1e293b;">
        <tr><td style="padding:10px 14px; color:#94a3b8; border-bottom:1px solid #1e293b;">Order ID</td><td style="padding:10px 14px; font-weight:700; border-bottom:1px solid #1e293b;">${escapeHtml(payload.orderCode)}</td></tr>
        <tr><td style="padding:10px 14px; color:#94a3b8; border-bottom:1px solid #1e293b;">Customer Name</td><td style="padding:10px 14px; border-bottom:1px solid #1e293b;">${escapeHtml(payload.customerName)}</td></tr>
        <tr><td style="padding:10px 14px; color:#94a3b8; border-bottom:1px solid #1e293b;">Customer Email</td><td style="padding:10px 14px; border-bottom:1px solid #1e293b;">${escapeHtml(payload.customerEmail)}</td></tr>
        <tr><td style="padding:10px 14px; color:#94a3b8; border-bottom:1px solid #1e293b;">Game</td><td style="padding:10px 14px; border-bottom:1px solid #1e293b;">${escapeHtml(payload.gameName)}</td></tr>
        <tr><td style="padding:10px 14px; color:#94a3b8; border-bottom:1px solid #1e293b;">Package</td><td style="padding:10px 14px; border-bottom:1px solid #1e293b;">${escapeHtml(payload.packageName)}</td></tr>
        <tr><td style="padding:10px 14px; color:#94a3b8; border-bottom:1px solid #1e293b;">Player UID</td><td style="padding:10px 14px; font-family:monospace; border-bottom:1px solid #1e293b;">${escapeHtml(payload.playerUid)}</td></tr>
        <tr><td style="padding:10px 14px; color:#94a3b8; border-bottom:1px solid #1e293b;">Payable Amount</td><td style="padding:10px 14px; font-weight:700; color:#f59e0b; border-bottom:1px solid #1e293b;">Rs. ${payload.payableAmount}</td></tr>
        <tr><td style="padding:10px 14px; color:#94a3b8; border-bottom:1px solid #1e293b;">Discount Applied</td><td style="padding:10px 14px; border-bottom:1px solid #1e293b;">Rs. ${payload.discountAmount}</td></tr>
        <tr><td style="padding:10px 14px; color:#94a3b8; border-bottom:1px solid #1e293b;">Payment Reference</td><td style="padding:10px 14px; font-family:monospace; border-bottom:1px solid #1e293b;">${escapeHtml(payload.transactionRef)}</td></tr>
        <tr><td style="padding:10px 14px; color:#94a3b8;">Order Status</td><td style="padding:10px 14px; font-weight:700;">${escapeHtml(payload.status)}</td></tr>
      </table>
    </div>
  `;

  const now = new Date().toISOString();
  const transporter = getTransporter();
  if (!transporter) {
    const errMsg =
      'Set GMAIL_USER and GMAIL_APP_PASSWORD in Secrets to enable live SMTP delivery.';
    db.prepare(`
      INSERT INTO email_logs (order_code, recipient, subject, event_type, status, error_message, created_at)
      VALUES (?, ?, ?, ?, 'logged_unconfigured', ?, ?)
    `).run(payload.orderCode, recipient, subject, eventType, errMsg, now);
    return { status: 'logged_unconfigured', errorMessage: errMsg };
  }

  try {
    await transporter.sendMail({
      from: `"SULOK GAMES HUB" <${process.env.GMAIL_USER?.trim()}>`,
      to: recipient,
      subject,
      text,
      html,
    });
    db.prepare(`
      INSERT INTO email_logs (order_code, recipient, subject, event_type, status, error_message, created_at)
      VALUES (?, ?, ?, ?, 'sent', NULL, ?)
    `).run(payload.orderCode, recipient, subject, eventType, now);
    return { status: 'sent', errorMessage: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'SMTP send failed';
    console.error('Gmail notification error:', msg);
    db.prepare(`
      INSERT INTO email_logs (order_code, recipient, subject, event_type, status, error_message, created_at)
      VALUES (?, ?, ?, ?, 'failed', ?, ?)
    `).run(payload.orderCode, recipient, subject, eventType, msg, now);
    db.prepare(`
      INSERT INTO admin_notifications (type, title, message, order_code, is_read, created_at)
      VALUES ('EMAIL_FAILED', 'Email Delivery Failed', ?, ?, 0, ?)
    `).run(`Failed to send ${eventLabels[eventType]} email: ${msg}`, payload.orderCode, now);
    return { status: 'failed', errorMessage: msg };
  }
}

export interface WalletEmailPayload {
  referenceCode: string;
  customerName: string;
  customerEmail: string;
  amountNpr: number;
  newBalance?: number;
  transactionRef?: string;
  reason?: string;
}

export async function sendWalletNotificationEmail(
  eventType:
    | 'NEW_DEPOSIT'
    | 'DEPOSIT_APPROVED'
    | 'DEPOSIT_REJECTED'
    | 'WALLET_REFUND'
    | 'WALLET_ADJUSTMENT',
  payload: WalletEmailPayload
): Promise<{ status: 'sent' | 'logged_unconfigured' | 'failed'; errorMessage: string | null }> {
  const adminRecipient = process.env.NOTIFY_EMAIL?.trim() || 'sulokpokhrel12@gmail.com';
  const recipient = eventType === 'NEW_DEPOSIT' ? adminRecipient : payload.customerEmail;

  const titles: Record<typeof eventType, string> = {
    NEW_DEPOSIT: 'New Wallet Deposit Request',
    DEPOSIT_APPROVED: 'Wallet Deposit Approved',
    DEPOSIT_REJECTED: 'Wallet Deposit Rejected',
    WALLET_REFUND: 'Order Refund Credited to Wallet',
    WALLET_ADJUSTMENT: 'Wallet Balance Updated',
  };

  const subject = `[SULOK GAMES HUB] ${titles[eventType]} — ${payload.referenceCode}`;
  const text = [
    `SULOK GAMES HUB — ${titles[eventType]}`,
    `Reference: ${payload.referenceCode}`,
    `Customer: ${payload.customerName} (${payload.customerEmail})`,
    `Amount: Rs. ${payload.amountNpr}`,
    payload.newBalance !== undefined ? `Updated Balance: Rs. ${payload.newBalance}` : null,
    payload.transactionRef ? `eSewa Ref: ${payload.transactionRef}` : null,
    payload.reason ? `Details: ${payload.reason}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  const html = `
    <div style="font-family: 'Plus Jakarta Sans', Arial, sans-serif; background:#060913; color:#f1f5f9; padding:24px; border-radius:12px;">
      <h2 style="margin:0 0 8px; color:#f59e0b;">SULOK GAMES HUB — ${escapeHtml(titles[eventType])}</h2>
      <p style="margin:0 0 18px; color:#94a3b8; font-size:13px;">YOUR GAME. YOUR POWER. YOUR HUB.</p>
      <table style="width:100%; border-collapse:collapse; background:#0d1326; border:1px solid #1e293b;">
        <tr><td style="padding:10px 14px; color:#94a3b8; border-bottom:1px solid #1e293b;">Reference</td><td style="padding:10px 14px; font-weight:700; border-bottom:1px solid #1e293b;">${escapeHtml(payload.referenceCode)}</td></tr>
        <tr><td style="padding:10px 14px; color:#94a3b8; border-bottom:1px solid #1e293b;">Customer</td><td style="padding:10px 14px; border-bottom:1px solid #1e293b;">${escapeHtml(payload.customerName)} (${escapeHtml(payload.customerEmail)})</td></tr>
        <tr><td style="padding:10px 14px; color:#94a3b8; border-bottom:1px solid #1e293b;">Amount</td><td style="padding:10px 14px; font-weight:700; color:#f59e0b; border-bottom:1px solid #1e293b;">Rs. ${payload.amountNpr}</td></tr>
        ${
          payload.newBalance !== undefined
            ? `<tr><td style="padding:10px 14px; color:#94a3b8; border-bottom:1px solid #1e293b;">Wallet Balance</td><td style="padding:10px 14px; font-weight:700; color:#34d399; border-bottom:1px solid #1e293b;">Rs. ${payload.newBalance}</td></tr>`
            : ''
        }
        ${
          payload.transactionRef
            ? `<tr><td style="padding:10px 14px; color:#94a3b8; border-bottom:1px solid #1e293b;">eSewa Ref</td><td style="padding:10px 14px; font-family:monospace; border-bottom:1px solid #1e293b;">${escapeHtml(payload.transactionRef)}</td></tr>`
            : ''
        }
        ${
          payload.reason
            ? `<tr><td style="padding:10px 14px; color:#94a3b8;">Note / Reason</td><td style="padding:10px 14px;">${escapeHtml(payload.reason)}</td></tr>`
            : ''
        }
      </table>
    </div>
  `;

  const now = new Date().toISOString();
  const transporter = getTransporter();
  if (!transporter) {
    const errMsg =
      'Set GMAIL_USER and GMAIL_APP_PASSWORD in Secrets to enable live SMTP delivery.';
    db.prepare(`
      INSERT INTO email_logs (order_code, recipient, subject, event_type, status, error_message, created_at)
      VALUES (?, ?, ?, ?, 'logged_unconfigured', ?, ?)
    `).run(payload.referenceCode, recipient, subject, eventType, errMsg, now);
    return { status: 'logged_unconfigured', errorMessage: errMsg };
  }

  try {
    await transporter.sendMail({
      from: `"SULOK GAMES HUB" <${process.env.GMAIL_USER?.trim()}>`,
      to: recipient,
      subject,
      text,
      html,
    });
    db.prepare(`
      INSERT INTO email_logs (order_code, recipient, subject, event_type, status, error_message, created_at)
      VALUES (?, ?, ?, ?, 'sent', NULL, ?)
    `).run(payload.referenceCode, recipient, subject, eventType, now);
    return { status: 'sent', errorMessage: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'SMTP send failed';
    db.prepare(`
      INSERT INTO email_logs (order_code, recipient, subject, event_type, status, error_message, created_at)
      VALUES (?, ?, ?, ?, 'failed', ?, ?)
    `).run(payload.referenceCode, recipient, subject, eventType, msg, now);
    db.prepare(`
      INSERT INTO admin_notifications (type, title, message, order_code, is_read, created_at)
      VALUES ('EMAIL_FAILED', 'Wallet Email Delivery Failed', ?, ?, 0, ?)
    `).run(`Failed to send ${titles[eventType]} email: ${msg}`, payload.referenceCode, now);
    return { status: 'failed', errorMessage: msg };
  }
}
