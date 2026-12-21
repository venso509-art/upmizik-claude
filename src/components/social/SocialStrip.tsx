import Link from "next/link";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { Avatar, LinkCard, PostImage } from "@/components/social/PostCard";
import { timeAgo, type FeedPost } from "@/lib/posts";
import { getT } from "@/lib/i18n/server";

// Dènye pòs Sosyal yo sou paj akèy la: kat ki woule de goch a dwat
export async function SocialStrip({ posts, now }: { posts: FeedPost[]; now: number }) {
  const t = await getT();
  return (
    <section className="mx-auto max-w-6xl px-4 pb-20" aria-labelledby="sosyal-titre">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="sosyal-titre" className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
            {t("Sosyal")}
          </h2>
          <p className="mt-1 text-sm text-zinc-400">{t("Dènye nouvèl atis yo")}</p>
        </div>
        <Link
          href="/sosyal"
          className="text-sm font-semibold text-zinc-400 transition hover:text-white hover:underline"
        >
          {t("Wè tout")}
        </Link>
      </div>

      {posts.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-zinc-800 px-6 py-12 text-center">
          <p className="font-semibold text-white">{t("Poko gen pòs")}</p>
        </div>
      ) : (
        <ul className="-mx-4 mt-6 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto scroll-smooth px-4 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {posts.map((p) => (
            <li key={p.id} className="w-[78vw] max-w-[19rem] shrink-0 snap-start sm:w-72">
              <article className="flex h-full flex-col rounded-lg bg-zinc-900 p-4 transition hover:bg-zinc-800">
                <header className="flex items-center gap-2.5">
                  <Link href={`/atis/${p.artist_id}`} className="shrink-0">
                    <Avatar name={p.artist_name} url={p.artist_avatar} size="h-9 w-9" verified={p.artist_verified} />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link href={`/atis/${p.artist_id}`} className="flex items-center text-sm font-semibold text-white hover:underline">
                      <span className="truncate">{p.artist_name}</span>
                      {p.artist_verified && <VerifiedBadge />}
                    </Link>
                    <p className="text-[11px] text-zinc-500">
                      {timeAgo(p.created_at, now, t)}
                    </p>
                  </div>
                </header>

                <div className="mt-3">
                  {p.image_url ? <PostImage src={p.image_url} alt={t("Pòs {name}", { name: p.artist_name })} /> : p.link_url ? <LinkCard url={p.link_url} compact /> : null}
                </div>

                <p className="mt-3 line-clamp-3 flex-1 whitespace-pre-line break-words text-sm text-zinc-300">{p.content}</p>
                <Link href={`/sosyal/${p.id}`} className="mt-3 text-xs font-semibold text-zinc-400 hover:text-white hover:underline">
                  {t("Li plis")}
                </Link>
              </article>
            </li>
          ))}
          {/* Dènye kat la: mennen sou paj Sosyal la */}
          <li className="w-44 shrink-0 snap-start">
            <Link
              href="/sosyal"
              className="flex h-full min-h-48 flex-col items-center justify-center gap-2 rounded-lg bg-zinc-900 p-4 text-center text-sm font-semibold text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
            >
              {t("Wè tout pòs yo")}
            </Link>
          </li>
        </ul>
      )}
    </section>
  );
}
