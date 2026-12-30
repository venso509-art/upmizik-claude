import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { loadReels } from "@/lib/reels";
import { ReelsFeed } from "@/components/reels/ReelsFeed";
import { ReelsBrowse } from "@/components/reels/ReelsBrowse";
import { reelUrls } from "@/lib/bunny";

type Props = { searchParams: Promise<{ r?: string; atis?: string; tag?: string }> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A shared reel link (/reels?r=…) previews with the reel's cover, title and artist
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const base: Metadata = { title: "Reels | UpMizik", description: "Videyo kout atis ayisyen yo sou UpMizik." };
  const { r } = await searchParams;
  if (!r || !UUID_RE.test(r)) return base;
  const supabase = await createClient();
  const { data } = await supabase
    .from("reels")
    .select("title, cover_path, bunny_video_id, profiles!reels_artist_id_fkey(display_name)")
    .eq("id", r)
    .eq("status", "ready")
    .is("hidden_at", null)
    .maybeSingle();
  if (!data) return base;
  const p = data.profiles as { display_name: string } | { display_name: string }[] | null;
  const artist = (Array.isArray(p) ? p[0] : p)?.display_name ?? "UpMizik";
  const image = data.cover_path
    ? supabase.storage.from("covers").getPublicUrl(data.cover_path).data.publicUrl
    : reelUrls(data.bunny_video_id)?.poster;
  const title = `${data.title} – ${artist} | UpMizik`;
  const description = `Gade reel ${artist} sou UpMizik.`;
  const images = [{ url: image ?? "/og.jpg", alt: data.title }];
  return {
    title,
    description,
    openGraph: { type: "video.other", siteName: "UpMizik", title, description, url: `/reels?r=${r}`, images },
    twitter: { card: "summary_large_image", title, description, images: [image ?? "/og.jpg"] },
  };
}

export default async function ReelsPage({ searchParams }: Props) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const [reels, me, admin] = await Promise.all([
    // San ?r= : paj chwazi a (imaj sèlman), ak plis reels. Ak ?r= : lektè a kòmanse sou reel sa a.
    loadReels(supabase, { userId: user?.id ?? null, first: sp.r ?? null, artistId: sp.atis, hashtag: sp.tag, limit: sp.r ? 20 : 48 }),
    user ? supabase.from("profiles").select("role, status").eq("id", user.id).maybeSingle() : Promise.resolve({ data: null }),
    user ? supabase.rpc("is_admin") : Promise.resolve({ data: false }),
  ]);
  const canPost = me.data?.role === "artist" && me.data.status === "approved";

  if (!sp.r) return <ReelsBrowse reels={reels} canPost={canPost} query={{ atis: sp.atis, tag: sp.tag }} />;

  return (
    <>
      <h1 className="sr-only">Reels</h1>
      <ReelsFeed
        initial={reels}
        userId={user?.id ?? null}
        isAdmin={admin.data === true}
        canPost={canPost}
        query={{ atis: sp.atis, tag: sp.tag }}
      />
    </>
  );
}
