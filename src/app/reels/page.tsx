import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { loadReels } from "@/lib/reels";
import { ReelsFeed } from "@/components/reels/ReelsFeed";

export const metadata: Metadata = {
  title: "Reels | UpMizik",
  description: "Videyo kout atis ayisyen yo sou UpMizik.",
};

type Props = { searchParams: Promise<{ r?: string; atis?: string; tag?: string }> };

export default async function ReelsPage({ searchParams }: Props) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const [reels, me, admin] = await Promise.all([
    loadReels(supabase, { userId: user?.id ?? null, first: sp.r ?? null, artistId: sp.atis, hashtag: sp.tag, limit: 20 }),
    user ? supabase.from("profiles").select("role, status").eq("id", user.id).maybeSingle() : Promise.resolve({ data: null }),
    user ? supabase.rpc("is_admin") : Promise.resolve({ data: false }),
  ]);
  const canPost = me.data?.role === "artist" && me.data.status === "approved";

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
