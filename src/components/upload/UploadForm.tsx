"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { GenreSelect } from "@/components/GenreSelect";
import { normalizeGenre } from "@/lib/genres";
import {
  AUDIO_TYPES,
  IMAGE_TYPES,
  fileExtension,
  readAudioDuration,
  uploadResumable,
} from "@/lib/upload";
import { Field, FormMessage, inputClass } from "@/components/auth/ui";
import { SplitsEditor } from "@/components/splits/SplitsEditor";
import { FeaturingEditor, featuringTotal, type Featuring } from "@/components/upload/FeaturingEditor";
import { EMPTY_RELEASE, ReleasePicker, type ReleaseValue } from "@/components/upload/ReleasePicker";
import { FeatNamesInput, cleanFeatNames } from "@/components/upload/FeatNamesInput";
import { SalePriceInput, parsePrice } from "@/components/sales/SalePriceInput";
import { RELEASE_LABELS } from "@/lib/releases";
import { normalizeUrl } from "@/lib/links";
import { splitsTotal, validateSplits, type Split } from "@/lib/splits";
import { maxAudioBytes, maxSplits } from "@/lib/pro";
import { ImageCropper } from "@/components/media/ImageCropper";
import { useT } from "@/components/LangProvider";
import { displayTitle } from "@/lib/displayTitle";

type Status = "idle" | "uploading" | "done";

function formatMB(bytes: number) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function ProgressBar({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs text-zinc-400">
        <span>{label}</span>
        <span>{Math.round(value * 100)}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-zinc-800">
        <div
          className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 to-citron-400 transition-all"
          style={{ width: `${value * 100}%` }}
        />
      </div>
    </div>
  );
}

export function UploadForm({ userId, pro = false }: { userId: string; pro?: boolean }) {
  const { t } = useT();
  const maxAudio = maxAudioBytes(pro);
  const router = useRouter();
  const [audio, setAudio] = useState<File | null>(null);
  const [cover, setCover] = useState<File | null>(null);
  const [coverToCrop, setCoverToCrop] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [audioProgress, setAudioProgress] = useState(0);
  const [coverProgress, setCoverProgress] = useState(0);
  const [error, setError] = useState<string>();
  const [splits, setSplits] = useState<Split[]>([]);
  const [featuring, setFeaturing] = useState<Featuring[]>([]);
  const [featNames, setFeatNames] = useState<string[]>([]);
  const [price, setPrice] = useState(""); // "" = pa an vant
  const [release, setRelease] = useState<ReleaseValue>(EMPTY_RELEASE);
  // Featuring + kolaboratè pa ka depase 100% (owner a jwenn sa ki rete a)
  const sharesOver = featuringTotal(featuring) + splitsTotal(splits) > 100;

  // Montre yon apèsi imaj kouvèti a, epi libere memwa a apre
  useEffect(() => {
    if (!cover) return setCoverPreview(null);
    const url = URL.createObjectURL(cover);
    setCoverPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [cover]);

  function pickAudio(file: File | undefined) {
    setError(undefined);
    if (!file) return setAudio(null);
    if (!AUDIO_TYPES[fileExtension(file)]) return setError("Fòma odyo sa a pa aksepte. Itilize MP3, M4A, WAV, OGG oswa FLAC.");
    if (file.size > maxAudio)
      return setError(
        `Fichye odyo a twò gwo (${formatMB(file.size)}). Maksimòm: ${formatMB(maxAudio)}.${pro ? "" : " Atis Pro yo ka voye jiska 100 MB."}`,
      );
    setAudio(file);
  }

  function pickCover(file: File | undefined) {
    setError(undefined);
    if (!file) return setCover(null);
    if (!IMAGE_TYPES[fileExtension(file)]) return setError("Fòma imaj sa a pa aksepte. Itilize JPG, PNG oswa WebP.");
    if (file.size > 20 * 1024 * 1024) return setError(`Imaj la twò gwo (${formatMB(file.size)}). Maksimòm: 20 MB.`);
    setCoverToCrop(file); // atis la santre kouvèti a an kare anvan
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const title = displayTitle(String(form.get("title") ?? ""));
    const genre = normalizeGenre(String(form.get("genre") ?? ""));
    if (genre === undefined) return setError("Jan mizik la pa valid (2 a 40 lèt).");
    const youtubeUrl = normalizeUrl(String(form.get("youtube_url") ?? ""));

    if (!title) return setError("Mete tit chante a.");
    if (!audio) return setError("Chwazi fichye odyo a.");
    if (youtubeUrl === undefined) return setError("Lyen YouTube la pa valid.");
    const splitsError = validateSplits(splits, maxSplits(pro));
    if (splitsError) return setError(splitsError);
    if (sharesOver) return setError("Total pousantaj yo (featuring + kolaboratè) depase 100%.");
    const salePrice = parsePrice(price);
    if (salePrice === undefined) return setError("Pri a dwe ant 10 ak 50 000 kredi.");
    const releaseLabel = RELEASE_LABELS[release.kind].label;
    if (release.kind !== "single" && !release.releaseId && !release.newTitle.trim())
      return setError(`Mete non ${releaseLabel} a, oswa chwazi youn ou te deja kreye.`);

    setError(undefined);
    setStatus("uploading");
    setAudioProgress(0);
    setCoverProgress(0);

    const supabase = createClient();
    const uploaded: { bucket: string; path: string }[] = [];

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Sesyon ou ekspire. Konekte ankò.");

      const duration = await readAudioDuration(audio);

      let coverPath: string | null = null;
      if (cover) {
        const ext = fileExtension(cover);
        coverPath = await uploadResumable({
          bucket: "covers",
          path: `${userId}/${crypto.randomUUID()}.${ext}`,
          file: cover,
          contentType: IMAGE_TYPES[ext],
          accessToken: session.access_token,
          onProgress: setCoverProgress,
        });
        uploaded.push({ bucket: "covers", path: coverPath });
      }

      const audioExt = fileExtension(audio);
      const audioPath = await uploadResumable({
        bucket: "audio",
        path: `${userId}/${crypto.randomUUID()}.${audioExt}`,
        file: audio,
        contentType: AUDIO_TYPES[audioExt],
        accessToken: session.access_token,
        onProgress: setAudioProgress,
      });
      uploaded.push({ bucket: "audio", path: audioPath });

      // EP / Mixtape / Album: itilize piblikasyon an, oswa kreye l si se yon nouvo
      let releaseId: string | null = null;
      let createdRelease = false;
      if (release.kind !== "single") {
        if (release.releaseId) releaseId = release.releaseId;
        else {
          const relTitle = release.newTitle.trim();
          const { data: rel, error: relError } = await supabase
            .from("releases")
            .insert({ artist_id: userId, title: relTitle, kind: release.kind })
            .select("id")
            .single();
          if (rel) {
            releaseId = rel.id;
            createdRelease = true;
          } else {
            // Li deja egziste ak menm non an: pran li
            const { data: same } = await supabase
              .from("releases")
              .select("id")
              .eq("artist_id", userId)
              .eq("kind", release.kind)
              .eq("title", relTitle)
              .maybeSingle();
            if (!same) throw new Error(`${releaseLabel} a pa kreye: ${relError?.message ?? "erè"}`);
            releaseId = same.id;
          }
        }
      }

      const { data: song, error: insertError } = await supabase
        .from("songs")
        .insert({
          artist_id: userId,
          title,
          genre,
          youtube_url: youtubeUrl,
          audio_path: audioPath,
          cover_path: coverPath,
          duration_seconds: duration,
          ...(featNames.length ? { feat_names: cleanFeatNames(featNames) } : {}),
          ...(salePrice ? { sale_price: salePrice } : {}),
          ...(releaseId ? { release_id: releaseId, track_number: release.trackNumber ? Number(release.trackNumber) : null } : {}),
        })
        .select("id")
        .single();
      if (insertError) {
        // Pa kite yon piblikasyon vid si chante a pa pase
        if (createdRelease && releaseId) await supabase.from("releases").delete().eq("id", releaseId);
        throw new Error(insertError.message);
      }

      if (splits.length > 0) {
        const { error: splitsError } = await supabase.rpc("set_song_splits", { p_song_id: song.id, p_splits: splits });
        if (splitsError) {
          // Pa kite yon chante pibliye san akò royalties li
          await supabase.from("songs").delete().eq("id", song.id);
          throw new Error(`Pataj royalties la pa sove: ${splitsError.message}`);
        }
      }

      if (featuring.length > 0) {
        const { error: featError } = await supabase.rpc("set_song_artists", {
          p_song_id: song.id,
          p_artists: featuring.map((f) => ({ artist_id: f.artistId, percentage: f.percentage || 0 })),
        });
        if (featError) {
          // Pa kite yon chante pibliye san featuring li yo
          await supabase.from("songs").delete().eq("id", song.id);
          throw new Error(`Featuring yo pa sove: ${featError.message}`);
        }
      }

      setStatus("done");
      router.refresh();
    } catch (err) {
      // Efase fichye ki te gentan monte yo, pou yo pa rete pou granmesi
      for (const f of uploaded) await supabase.storage.from(f.bucket).remove([f.path]);
      setStatus("idle");
      setError(`Upload la echwe: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (status === "done") {
    return (
      <div className="space-y-6 text-center">
        <p className="text-5xl">🎉</p>
        <FormMessage message={t("Chante w la pibliye! Li parèt sou paj akèy la kounye a.")} />
        <div className="flex justify-center gap-3">
          <Link href="/" className="rounded-lg btn-primary px-4 py-2.5 font-semibold">
            {t("Wè l sou paj akèy la")}
          </Link>
          <button
            onClick={() => {
              setStatus("idle");
              setAudio(null);
              setCover(null);
              setSplits([]);
              setFeaturing([]);
              setFeatNames([]);
              setPrice("");
              setRelease(EMPTY_RELEASE);
            }}
            className="rounded-lg border border-zinc-700 px-4 py-2.5 text-zinc-200 hover:border-zinc-500"
          >
            {t("Upload yon lòt")}
          </button>
        </div>
      </div>
    );
  }

  const busy = status === "uploading";

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {coverToCrop && (
        <ImageCropper
          file={coverToCrop}
          options={{ aspect: 1, outputWidth: 1000, title: t("Santre kouvèti chante a") }}
          onCancel={() => setCoverToCrop(null)}
          onDone={(f) => {
            setCover(f);
            setCoverToCrop(null);
          }}
        />
      )}
      <Field label={t("Tit chante a")}>
        <input name="title" required maxLength={200} disabled={busy} placeholder={t("Egz: Lanmou Lakay")} className={inputClass} />
      </Field>

      <Field label={t("Jan mizik")}>
        <GenreSelect disabled={busy} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-[140px_1fr]">
        {/* Imaj kouvèti */}
        <label className={`relative flex aspect-square cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-zinc-700 bg-zinc-900 text-center transition hover:border-fuchsia-500 ${busy ? "pointer-events-none opacity-60" : ""}`}>
          {coverPreview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={coverPreview} alt={t("Apèsi kouvèti")} className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <>
              <span className="text-3xl">🖼️</span>
              <span className="mt-1 px-2 text-xs text-zinc-400">{t("Imaj kouvèti (opsyonèl)")}</span>
            </>
          )}
          <input
            type="file"
            accept=".jpg,.jpeg,.png,.webp"
            className="sr-only"
            onChange={(e) => {
              pickCover(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>

        {/* Fichye odyo */}
        <label className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-700 bg-zinc-900 p-6 text-center transition hover:border-fuchsia-500 ${busy ? "pointer-events-none opacity-60" : ""}`}>
          <span className="text-3xl">🎵</span>
          {audio ? (
            <>
              <span className="mt-2 max-w-full truncate font-medium text-white">{audio.name}</span>
              <span className="text-xs text-zinc-400">{formatMB(audio.size)} · Klike pou chanje</span>
            </>
          ) : (
            <>
              <span className="mt-2 font-medium text-white">{t("Chwazi fichye odyo a")}</span>
              <span className="text-xs text-zinc-400">MP3, M4A, WAV, OGG, FLAC · Maks {pro ? "100" : "50"} MB</span>
            </>
          )}
          <input type="file" accept=".mp3,.m4a,.wav,.ogg,.flac" className="sr-only" onChange={(e) => pickAudio(e.target.files?.[0])} />
        </label>
      </div>

      {busy && (
        <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
          {cover && <ProgressBar label={t("Imaj kouvèti")} value={coverProgress} />}
          <ProgressBar label={t("Fichye odyo")} value={audioProgress} />
          <p className="text-xs text-zinc-500">
            {t("Pa fèmen paj la. Si koneksyon an koupe, upload la ap kontinye poukont li lè l tounen.")}
          </p>
        </div>
      )}

      <Field label={t("Lyen YouTube (opsyonèl)")}>
        <input name="youtube_url" disabled={busy} placeholder={t("Egz: lyen videyo klip la sou YouTube")} className={inputClass} />
      </Field>

      <FeatNamesInput value={featNames} onChange={setFeatNames} disabled={busy} />

      <SalePriceInput value={price} onChange={setPrice} disabled={busy} />

      <ReleasePicker artistId={userId} value={release} onChange={setRelease} disabled={busy} />

      <FeaturingEditor value={featuring} onChange={setFeaturing} otherTotal={splitsTotal(splits)} disabled={busy} />

      <SplitsEditor splits={splits} onChange={setSplits} disabled={busy} reserved={featuringTotal(featuring)} max={maxSplits(pro)} />

      <FormMessage error={error} />

      <button
        type="submit"
        disabled={busy || sharesOver}
        className="w-full rounded-lg btn-primary px-4 py-3 font-semibold transition disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? t("Upload ap fèt...") : sharesOver ? t("Total pousantaj yo depase 100%") : t("Pibliye chante a")}
      </button>
    </form>
  );
}
