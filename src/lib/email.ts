// Server-only: voye yon imèl otomatik pa Resend (noreply@upmizik.com).
// Env (Coolify): RESEND_API_KEY — menm kalite kle "Sending access" ki nan Resend → API Keys.

const FROM = "UpMizik <noreply@upmizik.com>";

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Tèks la (ak liy li yo) tounen yon ti imèl HTML pwòp; lyen yo vin klikab
function toHtml(text: string) {
  const body = escapeHtml(text)
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#b8860b">$1</a>')
    .replace(/\n/g, "<br>");
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#111;max-width:560px">
<p style="font-size:20px;font-weight:bold;margin:0 0 16px">UpMizik</p>
${body}
</div>`;
}

export async function sendEmail(to: string, subject: string, text: string): Promise<{ error?: string }> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return { error: "RESEND_API_KEY pa nan Coolify: imèl la pa t ka pati." };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, to: [to], subject, text, html: toHtml(text) }),
      cache: "no-store",
    });
    if (!res.ok) {
      const d = (await res.json().catch(() => null)) as { message?: string } | null;
      return { error: `Resend refize imèl la: ${d?.message ?? res.status}` };
    }
    return {};
  } catch {
    return { error: "Nou pa rive kontakte Resend. Eseye ankò." };
  }
}
