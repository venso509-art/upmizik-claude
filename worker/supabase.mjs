// Minimal Supabase client for the worker (Auth + RPC + Storage over fetch, no packages).
// The worker signs in as its own Auth account (listed in public.share_workers): it never uses service_role.

const TIMEOUT = 30_000;

export function createClient({ url, anonKey, email, password }) {
  const base = url.replace(/\/+$/, "");
  let session = null; // { access_token, refresh_token, expires_at }

  async function authRequest(grant, body) {
    const res = await fetch(`${base}/auth/v1/token?grant_type=${grant}`, {
      method: "POST",
      headers: { apikey: anonKey, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!res.ok) {
      // Supabase sends a short reason code (e.g. invalid_credentials, email_not_confirmed): log only that, never the body
      const info = await res.json().catch(() => ({}));
      const code = String(info.error_code ?? info.error ?? "").replace(/[^\w.-]/g, "").slice(0, 60);
      throw new Error(`auth ${grant} failed: HTTP ${res.status}${code ? ` (${code})` : ""}`);
    }
    const data = await res.json();
    session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Date.now() + (Number(data.expires_in) || 3600) * 1000,
    };
  }

  async function token() {
    if (session && session.expires_at - Date.now() > 120_000) return session.access_token;
    if (session?.refresh_token) {
      try {
        await authRequest("refresh_token", { refresh_token: session.refresh_token });
        return session.access_token;
      } catch {
        session = null;
      }
    }
    await authRequest("password", { email, password });
    return session.access_token;
  }

  async function headers(extra = {}) {
    return { apikey: anonKey, Authorization: `Bearer ${await token()}`, ...extra };
  }

  async function rpc(fn, args = {}) {
    const res = await fetch(`${base}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: await headers({ "Content-Type": "application/json" }),
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`rpc ${fn}: HTTP ${res.status} ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  }

  // Upload without upsert: a 409 means the same file (same cache key) is already there, which is fine.
  async function upload(bucket, path, body, contentType) {
    const res = await fetch(`${base}/storage/v1/object/${bucket}/${path}`, {
      method: "POST",
      headers: await headers({ "Content-Type": contentType, "Cache-Control": "max-age=31536000" }),
      body,
      signal: AbortSignal.timeout(120_000),
    });
    if (res.ok) return "uploaded";
    const text = await res.text();
    if (res.status === 409 || /already exists|Duplicate/i.test(text)) return "exists";
    throw new Error(`upload: HTTP ${res.status} ${text.slice(0, 200)}`);
  }

  async function remove(bucket, paths) {
    const res = await fetch(`${base}/storage/v1/object/${bucket}`, {
      method: "DELETE",
      headers: await headers({ "Content-Type": "application/json" }),
      body: JSON.stringify({ prefixes: paths }),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!res.ok) throw new Error(`remove: HTTP ${res.status}`);
    const data = await res.json().catch(() => []);
    return Array.isArray(data) ? data.length : 0;
  }

  function publicUrl(bucket, path) {
    return `${base}/storage/v1/object/public/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`;
  }

  return { rpc, upload, remove, publicUrl, token };
}
