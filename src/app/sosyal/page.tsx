import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { SearchInput } from "@/components/search/SearchInput";
import { RefreshButton } from "@/components/social/RefreshButton";
import { PostCard } from "@/components/social/PostCard";
import { loadPostLikes, loadPostShares, withImageUrls, type FeedPost } from "@/lib/posts";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: `${t("Sosyal")} | UpMizik`, description: t("Nouvèl, evènman ak nouvo pwojè atis UpMizik yo.") };
}

// Feed la toujou fre (pa gen kach)
export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

export default async function SocialPage(props: { searchParams: Promise<{ q?: string; avan?: string }> }) {
  const searchParams = await props.searchParams;
  const t = await getT();
  const q = (searchParams.q ?? "").trim().slice(0, 100);
  const before = searchParams.avan && !Number.isNaN(Date.parse(searchParams.avan)) ? searchParams.avan : null;
  const supabase = await createClient();

  const [{ data, error }, { data: { user } }] = await Promise.all([
    supabase.rpc("social_feed", { p_q: q || null, p_limit: PAGE_SIZE + 1, p_before: before }),
    supabase.auth.getUser(),
  ]);
  const rows = withImageUrls(supabase, (data ?? []) as FeedPost[]);
  const posts = rows.slice(0, PAGE_SIZE);
  const hasMore = rows.length > PAGE_SIZE;
  const now = Date.now();

  // Vitès: like, pataj, kòmantè ak pwofil moun nan pati ANSANM
  const ids = posts.map((p) => p.id);
  const [postLikes, postShares, { data: cRows }, { data: me }] = await Promise.all([
    loadPostLikes(supabase, ids, user?.id ?? null),
    loadPostShares(supabase, ids),
    // Kantite kòmantè chak pòs (si migration kòmantè pòs yo poko kouri, tout se 0)
    ids.length ? supabase.from("comments").select("post_id").in("post_id", ids).limit(5000) : Promise.resolve({ data: [] }),
    // Atis apwouve yo wè yon lyen pou pibliye
    user ? supabase.from("profiles").select("role, status").eq("id", user.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const commentCounts = new Map<string, number>();
  for (const c of (cRows ?? []) as { post_id: string }[]) commentCounts.set(c.post_id, (commentCounts.get(c.post_id) ?? 0) + 1);

  const canPost = me?.role === "artist" && me.status === "approved";

  const olderHref = posts.length
    ? `/sosyal?${new URLSearchParams({ ...(q ? { q } : {}), avan: posts[posts.length - 1].created_at }).toString()}`
    : null;

  return (
    <div className="relative">
      <div className="relative mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">{t("Sosyal")}</h1>
        <p className="mt-2 text-zinc-400">{t("Nouvèl ak evènman atis yo")}</p>

        {canPost && (
          <Link
            href="/dashboard#nouvo-pos"
            className="mt-6 flex items-center gap-3 rounded-lg bg-zinc-900 px-5 py-4 text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
          >
            <span className="flex-1">{t("Pibliye yon nouvèl pou fanatik ou yo")}</span>
            <span className="btn-primary rounded-full px-4 py-1.5 text-sm">{t("Ekri")}</span>
          </Link>
        )}

        <div className="sticky top-[calc(7.125rem+env(safe-area-inset-top))] z-30 -mx-4 mt-6 flex gap-2 bg-zinc-950 px-4 py-3 lg:top-16">
          <SearchInput initial={q} placeholder={t("Chache nan pòs yo oswa yon atis…")} />
          <RefreshButton />
        </div>

        {error ? (
          <p className="mt-10 rounded-2xl border border-red-500/30 bg-red-500/10 p-5 text-sm text-red-300">Feed la pa chaje: {error.message}</p>
        ) : posts.length === 0 ? (
          <div className="mt-16 text-center">
            <p className="text-lg font-semibold text-white">{q ? t("Pa gen pòs pou « {q} »", { q }) : before ? t("Pa gen lòt pòs ankò") : t("Poko gen pòs")}</p>
            {q && <p className="mt-1 text-sm text-zinc-400">{t("Eseye yon lòt mo.")}</p>}
            {(q || before) && (
              <Link href="/sosyal" className="mt-6 inline-block text-sm font-semibold text-white underline">
                {t("Retounen nan dènye pòs yo")}
              </Link>
            )}
          </div>
        ) : (
          <>
            {q && <p className="mt-4 text-sm text-zinc-400">{posts.length}{hasMore ? "+" : ""} pòs pou « {q} »</p>}
            <div className="mt-4 space-y-4">
              {posts.map((p) => (
                <PostCard
                  key={p.id}
                  post={p}
                  now={now}
                  commentCount={commentCounts.get(p.id) ?? 0}
                  likes={postLikes.get(p.id)}
                  shareCount={postShares.get(p.id) ?? 0}
                  currentUserId={user?.id ?? null}
                />
              ))}
            </div>
            <div className="mt-8 flex justify-center gap-3">
              {before && (
                <Link href={q ? `/sosyal?q=${encodeURIComponent(q)}` : "/sosyal"} className="rounded-full border border-zinc-700 px-5 py-2.5 text-sm text-zinc-300 transition hover:text-white">
                  {t("Pi resan yo")}
                </Link>
              )}
              {hasMore && olderHref && (
                <Link href={olderHref} className="rounded-full bg-zinc-800 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-zinc-700">
                  {t("Pi ansyen yo")}
                </Link>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
