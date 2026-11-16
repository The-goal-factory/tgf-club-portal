import "server-only";
import { STATUS_LABEL, type OrderStatus } from "@/modules/orders/status";

/** Sends a transactional email through the Resend REST API.
 *  Without RESEND_API_KEY (local development) the email is only logged. */
export async function sendEmail(to: string, subject: string, html: string): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.info(`[email:dev] to=${to} subject="${subject}"`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to, subject, html }),
  });
  if (!res.ok) throw new Error(`Resend error ${res.status}: ${await res.text()}`);
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export async function sendOrderStatusEmail(opts: {
  to: string;
  orderNumber: number;
  orderTitle: string;
  status: OrderStatus;
  comment?: string | null;
}): Promise<void> {
  const label = STATUS_LABEL[opts.status];
  const url = `${process.env.NEXT_PUBLIC_SITE_URL}/coach/orders`;
  const html = `
    <p>Your order <strong>TGF-${opts.orderNumber} · ${escapeHtml(opts.orderTitle)}</strong> is now <strong>${label}</strong>.</p>
    ${opts.comment ? `<p>Note from The Goal Factory: ${escapeHtml(opts.comment)}</p>` : ""}
    <p><a href="${url}">Open the TGF Club Portal</a></p>`;
  await sendEmail(opts.to, `TGF-${opts.orderNumber}: ${label}`, html);
}
