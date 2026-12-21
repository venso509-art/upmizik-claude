import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAdmin } from "@/lib/admin";
import { microToUsdInput } from "@/lib/money";

export const dynamic = "force-dynamic";

// CSV exports for the finance admin pages. Data comes from the same admin RPCs as
// the pages, with the admin's own session, so the database rules apply (phone
// numbers stay masked for admins without the finance role).

type Cell = string | number | boolean | null | undefined;

function csvCell(v: Cell): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  // never let a spreadsheet run a cell as a formula
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(header: string[], rows: Cell[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

const usd = (micro: number | string | null | undefined) => (micro === null || micro === undefined ? "" : microToUsdInput(BigInt(micro)));

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await isAdmin(supabase, user.id))) return new NextResponse("Forbidden", { status: 403 });

  const type = req.nextUrl.searchParams.get("type");
  let csv: string;

  if (type === "withdrawals") {
    const { data, error } = await supabase.rpc("admin_withdrawals", { p_limit: 500 });
    if (error) return new NextResponse(error.message, { status: 500 });
    csv = toCsv(
      ["requested_at", "artist", "amount_usd", "method", "phone", "status", "htg_per_usd", "amount_htg", "reference", "note", "closed_at"],
      (data ?? []).map((w: Record<string, Cell>) => [
        w.requested_at, w.artist_name, usd(w.amount_micro as number), w.method, w.phone, w.status,
        w.htg_per_usd, w.amount_htg, w.reference, w.admin_note, w.closed_at,
      ]),
    );
  } else if (type === "closes") {
    const { data, error } = await supabase.rpc("admin_stream_closes", { p_limit: 36 });
    if (error) return new NextResponse(error.message, { status: 500 });
    const closes = ((data as { closes?: Record<string, Cell>[] } | null)?.closes ?? []);
    csv = toCsv(
      ["month", "status", "streams", "owed_usd", "budget_usd", "factor", "artists_usd", "collaborators_usd", "confirmed_at", "confirmed_by"],
      closes.map((c) => [
        c.month, c.status, c.streams, usd(c.owed_micro as number), usd(c.budget_micro as number), c.factor,
        usd(c.artists_net_micro as number), usd(c.collaborators_net_micro as number), c.confirmed_at, c.confirmed_by,
      ]),
    );
  } else if (type === "collaborators") {
    const [dues, paid] = await Promise.all([
      supabase.rpc("admin_collaborator_stream_dues"),
      supabase.rpc("admin_collaborator_stream_payouts", { p_limit: 500 }),
    ]);
    if (dues.error || paid.error) return new NextResponse((dues.error ?? paid.error)!.message, { status: 500 });
    csv = toCsv(
      ["kind", "date", "collaborator", "artist", "amount_usd", "method", "phone", "htg_per_usd", "amount_htg", "reference"],
      [
        ...(dues.data ?? []).map((d: Record<string, Cell>) => ["due", "", d.name, d.owner_name, usd(d.due_micro as number), d.method, d.phone, "", "", ""]),
        ...(paid.data ?? []).map((p: Record<string, Cell>) => [
          "paid", p.paid_at, p.name, p.owner_name, usd(p.amount_micro as number), p.method, "", p.htg_per_usd, p.amount_htg, p.reference,
        ]),
      ],
    );
  } else {
    return new NextResponse("Unknown export", { status: 400 });
  }

  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse("\uFEFF" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="upmizik-${type}-${day}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
