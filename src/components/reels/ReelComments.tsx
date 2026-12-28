"use client";

import { useEffect, useState } from "react";
import { useT } from "@/components/LangProvider";
import { createClient } from "@/lib/supabase/client";
import { Sheet } from "@/components/reels/ReelsFeed";
import type { Reel } from "@/lib/reels";

type Comment = {
  id: string;
  body: string;
  created_at: string;
  user_id: string;
  profiles: { display_name: string; avatar_url: string | null } | null;
};

export function ReelComments({
  reel,
  userId,
  isAdmin,
  onClose,
  onCount,
}: {
  reel: Reel;
  userId: string | null;
  isAdmin: boolean;
  onClose: () => void;
  onCount: (n: number) => void;
}) {
  const { t } = useT();
  const [list, setList] = useState<Comment[] | null>(null);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    createClient()
      .from("reel_comments")
      .select("id, body, created_at, user_id, profiles!reel_comments_user_id_fkey(display_name, avatar_url)")
      .eq("reel_id", reel.id)
      .order("created_at", { ascending: false })
      .limit(100)
      .returns<Comment[]>()
      .then(({ data }) => setList(data ?? []));
  }, [reel.id]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = body.trim();
    if (!text || !userId) return;
    setBusy(true);
    setError(null);
    const { data, error: err } = await createClient()
      .from("reel_comments")
      .insert({ reel_id: reel.id, user_id: userId, body: text.slice(0, 1000) })
      .select("id, body, created_at, user_id, profiles!reel_comments_user_id_fkey(display_name, avatar_url)")
      .single<Comment>();
    setBusy(false);
    if (err || !data) return setError(t("Nou pa rive voye kòmantè a. Eseye ankò."));
    const next = [data, ...(list ?? [])];
    setList(next);
    setBody("");
    onCount(reel.commentCount + 1);
  }

  async function remove(c: Comment) {
    const { error: err } = await createClient().from("reel_comments").delete().eq("id", c.id);
    if (err) return;
    setList((l) => (l ?? []).filter((x) => x.id !== c.id));
    onCount(Math.max(0, reel.commentCount - 1));
  }

  return (
    <Sheet onClose={onClose}>
      <div className="flex max-h-[70dvh] flex-col">
        <h2 className="border-b border-zinc-800 px-5 py-4 text-center text-sm font-semibold text-white">
          {t("{n} kòmantè", { n: list?.length ?? reel.commentCount })}
        </h2>
        <ul className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {list === null && <li className="text-sm text-zinc-500">{t("Chajman...")}</li>}
          {list?.length === 0 && <li className="text-sm text-zinc-500">{t("Poko gen kòmantè. Ekri premye a.")}</li>}
          {list?.map((c) => (
            <li key={c.id} className="flex gap-3">
              <span className="h-8 w-8 shrink-0 overflow-hidden rounded-full bg-zinc-800">
                {c.profiles?.avatar_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.profiles.avatar_url} alt="" className="h-full w-full object-cover" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-zinc-400">{c.profiles?.display_name ?? t("Fanatik")}</p>
                <p className="whitespace-pre-wrap break-words text-sm text-white">{c.body}</p>
              </div>
              {(c.user_id === userId || reel.artistId === userId || isAdmin) && (
                <button type="button" onClick={() => remove(c)} className="self-start text-xs text-zinc-500 hover:text-red-400">
                  {t("Efase")}
                </button>
              )}
            </li>
          ))}
        </ul>
        {userId ? (
          <form onSubmit={send} className="flex gap-2 border-t border-zinc-800 p-3">
            <label className="sr-only" htmlFor="reel-comment">
              {t("Ekri yon kòmantè")}
            </label>
            <input
              id="reel-comment"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={1000}
              placeholder={t("Ekri yon kòmantè")}
              className="min-w-0 flex-1 rounded-full bg-zinc-800 px-4 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-citron-400"
            />
            <button type="submit" disabled={busy || !body.trim()} className="btn-primary rounded-full px-4 text-sm disabled:opacity-50">
              {t("Voye")}
            </button>
          </form>
        ) : (
          <p className="border-t border-zinc-800 p-4 text-center text-sm text-zinc-400">{t("Konekte pou w kòmante.")}</p>
        )}
        {error && <p className="px-5 pb-3 text-sm text-red-400">{error}</p>}
      </div>
    </Sheet>
  );
}
