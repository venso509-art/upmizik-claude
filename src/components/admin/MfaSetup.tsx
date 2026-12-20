"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Enrolling = { factorId: string; qr: string; secret: string };

// Aktive / retire 2FA (aplikasyon Authenticator) pou kont admin nan
export function MfaSetup() {
  const [loading, setLoading] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [enrolling, setEnrolling] = useState<Enrolling | null>(null);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data } = await createClient().auth.mfa.listFactors();
    setActiveId(data?.totp[0]?.id ?? null);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function start() {
    setBusy(true);
    setMsg(null);
    const supabase = createClient();
    // Retire ansyen tantativ ki pa t fini (yo bloke yon nouvo)
    const { data } = await supabase.auth.mfa.listFactors();
    for (const f of data?.all ?? []) {
      if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data: e, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "UpMizik admin", issuer: "UpMizik" });
    setBusy(false);
    if (error || !e) {
      setMsg({ ok: false, text: `❌ Nou pa ka kòmanse 2FA: ${error?.message ?? "erè"}. Tcheke si TOTP aktive nan Supabase (Authentication → Multi-Factor).` });
      return;
    }
    setEnrolling({ factorId: e.id, qr: e.totp.qr_code, secret: e.totp.secret });
  }

  async function confirm(ev: React.FormEvent) {
    ev.preventDefault();
    if (!enrolling || code.length !== 6) return;
    setBusy(true);
    const { error } = await createClient().auth.mfa.challengeAndVerify({ factorId: enrolling.factorId, code });
    setBusy(false);
    if (error) {
      setCode("");
      setMsg({ ok: false, text: "❌ Kòd la pa bon. Tape kòd ki parèt kounye a nan aplikasyon an." });
      return;
    }
    setEnrolling(null);
    setCode("");
    setMsg({ ok: true, text: "✅ 2FA aktive! Depi kounye a, chak fwa w konekte, sit la ap mande w kòd la." });
    await load();
  }

  async function remove() {
    if (!activeId) return;
    if (!confirm2()) return;
    setBusy(true);
    const { error } = await createClient().auth.mfa.unenroll({ factorId: activeId });
    setBusy(false);
    if (error) {
      setMsg({ ok: false, text: `❌ Nou pa ka retire 2FA: ${error.message}` });
      return;
    }
    setMsg({ ok: true, text: "2FA retire. Kont admin nan pwoteje ak modpas sèlman kounye a." });
    await load();
  }

  function confirm2() {
    return window.confirm("Ou sèten ou vle RETIRE 2FA? Kont admin nan ap mwens pwoteje.");
  }

  if (loading) return <p className="text-sm text-zinc-500">Chajman…</p>;

  return (
    <div className="space-y-4">
      {msg && (
        <p className={`rounded-xl border px-4 py-3 text-sm ${msg.ok ? "border-emerald-700/50 bg-emerald-950/40 text-emerald-200" : "border-red-900/60 bg-red-950/40 text-red-200"}`}>
          {msg.text}
        </p>
      )}

      {activeId ? (
        <div className="space-y-3">
          <p className="text-emerald-300">✅ 2FA aktive sou kont sa a.</p>
          <button onClick={remove} disabled={busy} className="rounded-full bg-zinc-800 px-4 py-2 text-sm text-red-300 hover:bg-zinc-700 disabled:opacity-50">
            Retire 2FA
          </button>
        </div>
      ) : enrolling ? (
        <form onSubmit={confirm} className="space-y-4">
          <ol className="list-decimal space-y-1 pl-5 text-sm text-zinc-300">
            <li>Louvri Google Authenticator oswa Microsoft Authenticator sou telefòn ou.</li>
            <li>Peye sou <b>+</b> → <b>Eskane yon kòd QR</b>, epi eskane kòd sa a.</li>
            <li>Tape kòd 6 chif ki parèt pou <b>UpMizik</b> la anba a.</li>
          </ol>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={enrolling.qr} alt="Kòd QR 2FA" className="h-48 w-48 rounded-xl bg-white p-2" />
          <p className="text-xs text-zinc-500">
            Ou pa ka eskane? Antre kle sa a ak men nan aplikasyon an: <span className="select-all break-all font-mono text-zinc-300">{enrolling.secret}</span>
          </p>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="000000"
            aria-label="Kòd 6 chif"
            className="w-48 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-3 text-center font-mono text-2xl tracking-[0.4em] text-white focus:border-citron-400 focus:outline-none"
          />
          <div className="flex gap-2">
            <button type="submit" disabled={busy || code.length !== 6} className="btn-primary rounded-full px-5 py-2 font-semibold disabled:opacity-50">
              {busy ? "Verifikasyon…" : "Konfime"}
            </button>
            <button type="button" onClick={() => setEnrolling(null)} className="rounded-full bg-zinc-800 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-700">
              Anile
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-zinc-400">
            Ak 2FA, menm si yon moun jwenn modpas ou, li p ap ka antre nan admin nan san kòd 6 chif ki sou telefòn ou.
          </p>
          <button onClick={start} disabled={busy} className="btn-primary rounded-full px-5 py-2 font-semibold disabled:opacity-50">
            {busy ? "Yon ti moman…" : "🔐 Aktive 2FA"}
          </button>
        </div>
      )}
    </div>
  );
}
