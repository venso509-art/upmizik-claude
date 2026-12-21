import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildId3, stripId3 } from "@/lib/id3";
import { siteOrigin } from "@/lib/siteOrigin";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_COVER_BYTES = 2 * 1024 * 1024;

type SongRow = {
  title: string;
  genre: string | null;
  audio_path: string;
  cover_path: string | null;
  track_number: number | null;
  created_at: string;
  profiles: { display_name: string } | { display_name: string }[] | null;
  release: { title: string; created_at: string } | { title: string; created_at: string }[] | null;
};

const one = <T,>(v: T | T[] | null) => (Array.isArray(v) ? v[0] ?? null : v);
const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 150);

// Telechaje yon chante moun nan achte (oswa yon chante ki pa an vant).
// Baz done a verifye dwa a (can_download). Pou MP3 yo, nou mete enfòmasyon yo andedan fichye a:
// tit, atis + feat., album, nimewo, ane, jan, pochèt. Non fichye a: « Atis feat. X - Tit.mp3 ».
export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: "Chante a pa valid" }, { status: 400 });
  const origin = siteOrigin(request);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/konekte", origin));

  const { data: allowed } = await supabase.rpc("can_download", { p_song: params.id });
  if (allowed !== true) return NextResponse.redirect(new URL(`/chante/${params.id}`, origin));

  const [{ data: song }, { data: featArtists }, { data: featNames }] = await Promise.all([
    supabase
      .from("songs")
      .select("title, genre, audio_path, cover_path, track_number, created_at, profiles!songs_artist_id_fkey(display_name), release:releases(title, created_at)")
      .eq("id", params.id)
      .maybeSingle<SongRow>(),
    supabase.rpc("song_featuring", { p_song_ids: [params.id] }),
    supabase.rpc("song_feat_names", { p_song_ids: [params.id] }),
  ]);
  if (!song) return NextResponse.json({ error: "Chante a pa jwenn" }, { status: 404 });

  const artist = one(song.profiles)?.display_name ?? "UpMizik";
  const release = one(song.release);
  const feats = Array.from(
    new Set([
      ...((featArtists ?? []) as { display_name: string }[]).map((f) => f.display_name),
      ...((featNames ?? []) as { name: string }[]).map((f) => f.name),
    ].filter((n) => n && n !== artist)),
  );
  const artistLine = feats.length ? `${artist} feat. ${feats.join(", ")}` : artist;
  const ext = (song.audio_path.split(".").pop() ?? "mp3").toLowerCase();
  const fileName = `${safeName(`${artistLine} - ${song.title}`)}.${ext}`;
  const audioUrl = supabase.storage.from("audio").getPublicUrl(song.audio_path).data.publicUrl;

  const disposition = `attachment; filename="${fileName.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
  const audioRes = await fetch(audioUrl, { cache: "no-store" });
  if (!audioRes.ok || !audioRes.body) return NextResponse.json({ error: "Fichye a pa disponib kounye a. Eseye ankò." }, { status: 502 });

  // Fòma ki pa MP3 (WAV, M4A...): pa gen tag ID3, men fichye a soti sou upmizik.com ak bon non an
  // (moun nan pa janm wè lyen depo a)
  if (ext !== "mp3") {
    const types: Record<string, string> = { wav: "audio/wav", m4a: "audio/mp4", aac: "audio/aac", flac: "audio/flac", ogg: "audio/ogg" };
    const length = audioRes.headers.get("content-length");
    return new NextResponse(audioRes.body, {
      headers: {
        "Content-Type": types[ext] ?? "application/octet-stream",
        ...(length ? { "Content-Length": length } : {}),
        "Content-Disposition": disposition,
        "Cache-Control": "private, no-store",
      },
    });
  }
  const audio = stripId3(new Uint8Array(await audioRes.arrayBuffer()));

  // Pochèt la (si li pa twò gwo)
  let cover: { mime: "image/jpeg" | "image/png"; data: Uint8Array } | undefined;
  if (song.cover_path) {
    try {
      const res = await fetch(supabase.storage.from("covers").getPublicUrl(song.cover_path).data.publicUrl, { cache: "no-store" });
      const type = res.headers.get("content-type") ?? "";
      const mime = type.includes("png") ? "image/png" : type.includes("jpeg") || type.includes("jpg") ? "image/jpeg" : null;
      if (res.ok && mime) {
        const data = new Uint8Array(await res.arrayBuffer());
        if (data.length <= MAX_COVER_BYTES) cover = { mime, data };
      }
    } catch {
      // san pochèt: fichye a rete bon kanmenm
    }
  }

  const tag = buildId3({
    title: song.title,
    artist: artistLine,
    album: release?.title ?? song.title,
    albumArtist: artist,
    track: release ? song.track_number ?? undefined : undefined,
    year: new Date(release?.created_at ?? song.created_at).getFullYear(),
    genre: song.genre ?? undefined,
    comment: "Achte sou UpMizik",
    url: `${origin}/chante/${params.id}`,
    cover,
  });

  const body = new Uint8Array(tag.length + audio.length);
  body.set(tag, 0);
  body.set(audio, tag.length);

  return new NextResponse(body, {
    headers: {
      "Content-Type": "audio/mpeg",
      "Content-Length": String(body.length),
      "Content-Disposition": disposition,
      "Cache-Control": "private, no-store",
    },
  });
}
