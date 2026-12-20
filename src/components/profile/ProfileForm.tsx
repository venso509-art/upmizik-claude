"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useFormState } from "react-dom";
import { updateProfile } from "@/app/pwofil/actions";
import { createClient } from "@/lib/supabase/client";
import { IMAGE_TYPES, fileExtension } from "@/lib/upload";
import { Field, FormMessage, SubmitButton, inputClass } from "@/components/auth/ui";
import { LocationSelect } from "@/components/LocationSelect";
import { ImageCropper } from "@/components/media/ImageCropper";
import { useT } from "@/components/LangProvider";

export type EditableProfile = {
  id: string;
  display_name: string;
  role: string;
  avatar_url: string | null;
  banner_url: string | null;
  location: string | null;
  bio: string | null;
  influences: string | null;
  vision: string | null;
  youtube_url: string | null;
  instagram_url: string | null;
  tiktok_url?: string | null;
  whatsapp_url?: string | null;
};

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const MAX_BANNER_BYTES = 5 * 1024 * 1024;

function Section({ id, title, hint, children }: { id?: string; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset id={id} className="scroll-mt-24 space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
      <legend className="sr-only">{title}</legend>
      <div>
        <h2 className="text-lg font-bold text-white">{title}</h2>
        {hint && <p className="text-sm text-zinc-500">{hint}</p>}
      </div>
      {children}
    </fieldset>
  );
}

function TextArea({ name, defaultValue, max, rows, placeholder }: { name: string; defaultValue: string | null; max: number; rows: number; placeholder: string }) {
  const [length, setLength] = useState(defaultValue?.length ?? 0);
  return (
    <div>
      <textarea
        name={name}
        defaultValue={defaultValue ?? ""}
        maxLength={max}
        rows={rows}
        placeholder={placeholder}
        onChange={(e) => setLength(e.target.value.length)}
        className={`${inputClass} resize-y`}
      />
      <p className="mt-1 text-right text-xs text-zinc-500">
        {length}/{max}
      </p>
    </div>
  );
}

export function ProfileForm({ profile }: { profile: EditableProfile }) {
  const { t } = useT();
  const router = useRouter();
  const [state, formAction] = useFormState(updateProfile, undefined);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string>();
  const isArtist = profile.role === "artist";

  const [bannerUrl, setBannerUrl] = useState(profile.banner_url);
  const [bannerBusy, setBannerBusy] = useState(false);
  const [bannerError, setBannerError] = useState<string>();
  // Foto ki ap santre anvan li monte (pwofil oswa banyè)
  const [cropping, setCropping] = useState<{ file: File; kind: "avatar" | "banner" } | null>(null);

  // Chwazi yon foto: tcheke l, epi louvri zouti pou santre l
  function pickImage(file: File | undefined, kind: "avatar" | "banner") {
    const setError = kind === "avatar" ? setAvatarError : setBannerError;
    setError(undefined);
    if (!file) return;
    if (!IMAGE_TYPES[fileExtension(file)]) return setError("Itilize yon imaj JPG, PNG oswa WebP.");
    if (file.size > 20 * 1024 * 1024) return setError("Foto a twò gwo (maks 20 MB).");
    setCropping({ file, kind });
  }

  // Monte yon imaj nan bucket la, sove lyen an sou pwofil la, epi efase ansyen an
  async function uploadImage(
    file: File | undefined,
    opts: { bucket: "avatars" | "banners"; column: "avatar_url" | "banner_url"; maxBytes: number; current: string | null },
    setBusy: (b: boolean) => void,
    setError: (e?: string) => void,
    setUrl: (u: string | null) => void,
  ) {
    if (!file) return;
    setError(undefined);
    const ext = fileExtension(file);
    if (!IMAGE_TYPES[ext]) return setError("Itilize yon imaj JPG, PNG oswa WebP.");
    if (file.size > opts.maxBytes) return setError(`Foto a twò gwo. Maksimòm: ${opts.maxBytes / 1024 / 1024} MB.`);

    setBusy(true);
    const supabase = createClient();
    const path = `${profile.id}/${Date.now()}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from(opts.bucket)
      .upload(path, file, { contentType: IMAGE_TYPES[ext], upsert: false });

    if (uploadError) {
      setBusy(false);
      return setError(`Foto a pa monte: ${uploadError.message}`);
    }

    const newUrl = supabase.storage.from(opts.bucket).getPublicUrl(path).data.publicUrl;
    const { error: updateError } = await supabase.from("profiles").update({ [opts.column]: newUrl }).eq("id", profile.id);
    if (updateError) {
      await supabase.storage.from(opts.bucket).remove([path]);
      setBusy(false);
      return setError(`Foto a pa sove: ${updateError.message}`);
    }

    // Efase ansyen foto a pou l pa pran plas
    const oldPath = opts.current?.split(`/${opts.bucket}/`)[1];
    if (oldPath) await supabase.storage.from(opts.bucket).remove([decodeURIComponent(oldPath)]);

    setUrl(newUrl);
    setBusy(false);
    router.refresh();
  }

  const changeAvatar = (file: File | undefined) =>
    uploadImage(file, { bucket: "avatars", column: "avatar_url", maxBytes: MAX_AVATAR_BYTES, current: avatarUrl }, setAvatarBusy, setAvatarError, setAvatarUrl);
  const changeBanner = (file: File | undefined) =>
    uploadImage(file, { bucket: "banners", column: "banner_url", maxBytes: MAX_BANNER_BYTES, current: bannerUrl }, setBannerBusy, setBannerError, setBannerUrl);

  async function removeBanner() {
    if (!bannerUrl || !confirm("Retire banyè a?")) return;
    setBannerBusy(true);
    setBannerError(undefined);
    const supabase = createClient();
    const { error } = await supabase.from("profiles").update({ banner_url: null }).eq("id", profile.id);
    if (error) {
      setBannerBusy(false);
      return setBannerError(`Banyè a pa retire: ${error.message}`);
    }
    const oldPath = bannerUrl.split("/banners/")[1];
    if (oldPath) await supabase.storage.from("banners").remove([decodeURIComponent(oldPath)]);
    setBannerUrl(null);
    setBannerBusy(false);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {cropping && (
        <ImageCropper
          file={cropping.file}
          options={
            cropping.kind === "avatar"
              ? { aspect: 1, outputWidth: 600, round: true, title: t("Santre foto pwofil ou") }
              : { aspect: 3, outputWidth: 1500, title: t("Santre banyè a") }
          }
          onCancel={() => setCropping(null)}
          onDone={(f) => {
            const kind = cropping.kind;
            setCropping(null);
            void (kind === "avatar" ? changeAvatar(f) : changeBanner(f));
          }}
        />
      )}
      {/* ===== FOTO ===== */}
      <Section id="foto" title={t("Foto pwofil")}>
        <div className="flex items-center gap-5">
          <div className="h-24 w-24 shrink-0 overflow-hidden rounded-full bg-gradient-to-br from-fuchsia-500 to-violet-700">
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarUrl} alt={t("Foto pwofil")} className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full items-center justify-center text-3xl font-extrabold text-white">
                {profile.display_name.charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          <div>
            <label className={`inline-block cursor-pointer rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white ${avatarBusy ? "pointer-events-none opacity-60" : ""}`}>
              {avatarBusy ? t("Ap monte...") : t("Chanje foto")}
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.webp"
                className="sr-only"
                onChange={(e) => {
                  pickImage(e.target.files?.[0], "avatar");
                  e.target.value = "";
                }}
              />
            </label>
            <p className="mt-2 text-xs text-zinc-500">{t("JPG, PNG oswa WebP · w ap ka santre l")}</p>
          </div>
        </div>
        <FormMessage error={avatarError} />
      </Section>

      {/* ===== BANYÈ (atis sèlman) ===== */}
      {isArtist && (
        <Section id="kouveti" title={t("Foto kouvèti (banyè)")} hint={t("Gwo foto ki parèt anlè paj atis ou. Pi bon fòma a: 1500 × 500 (laj).")}>
          <div className="relative aspect-[3/1] w-full overflow-hidden rounded-xl bg-gradient-to-br from-fuchsia-900/60 via-violet-950/50 to-zinc-900">
            {bannerUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={bannerUrl} alt={t("Banyè")} className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full items-center justify-center text-sm text-zinc-400">{t("Ou poko gen banyè")}</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className={`inline-block cursor-pointer rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white ${bannerBusy ? "pointer-events-none opacity-60" : ""}`}>
              {bannerBusy ? t("Ap monte...") : bannerUrl ? t("Chanje banyè") : t("Mete yon banyè")}
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.webp"
                className="sr-only"
                onChange={(e) => {
                  pickImage(e.target.files?.[0], "banner");
                  e.target.value = "";
                }}
              />
            </label>
            {bannerUrl && !bannerBusy && (
              <button type="button" onClick={removeBanner} className="rounded-lg px-3 py-2 text-sm text-zinc-400 transition hover:text-red-400">
                {t("Retire")}
              </button>
            )}
            <p className="text-xs text-zinc-500">{t("JPG, PNG oswa WebP · w ap ka santre l")}</p>
          </div>
          <FormMessage error={bannerError} />
        </Section>
      )}

      <form action={formAction} className="space-y-6">
        {/* ===== ENFÒMASYON ===== */}
        <Section id="bio" title={t("Enfòmasyon")}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={isArtist ? t("Non atis") : t("Non")}>
              <input name="display_name" defaultValue={profile.display_name} required maxLength={80} className={inputClass} />
            </Field>
            <Field label={t("Zòn ou (vil, depatman oswa peyi)")}>
              <LocationSelect defaultValue={profile.location} />
            </Field>
          </div>
          <Field label={isArtist ? t("Biyografi") : t("Kèk mo sou ou")}>
            <TextArea
              name="bio"
              defaultValue={profile.bio}
              max={1000}
              rows={5}
              placeholder={isArtist ? t("Rakonte istwa w: kote w soti, kijan w kòmanse fè mizik...") : t("Ki mizik ou renmen?")}
            />
          </Field>
        </Section>

        {isArtist && (
          <>
            {/* ===== MIZIK MWEN ===== */}
            <Section id="mizik" title={t("Mizik mwen")} hint={t("Ede fanatik ou yo konprann kiyès ou ye kòm atis.")}>
              <Field label={t("Atis ki enspire m")}>
                <TextArea
                  name="influences"
                  defaultValue={profile.influences}
                  max={500}
                  rows={3}
                  placeholder={t("Egz: Boukman Eksperyans, Tabou Combo, Wyclef Jean...")}
                />
              </Field>
              <Field label={t("Vizyon mwen pou mizik")}>
                <TextArea
                  name="vision"
                  defaultValue={profile.vision}
                  max={1000}
                  rows={4}
                  placeholder={t("Kisa w vle mizik ou pote bay moun? Ki rèv ou genyen?")}
                />
              </Field>
            </Section>

            {/* ===== LYEN ===== */}
            <Section id="lyen" title={t("Lyen")} hint={t("Lyen sa yo ap parèt sou paj atis ou ak sou kat chante ou yo.")}>
              <Field label={t("Chanèl YouTube")}>
                <input name="youtube_url" defaultValue={profile.youtube_url ?? ""} placeholder={t("youtube.com/@non-ou")} className={inputClass} />
              </Field>
              <Field label={t("Instagram")}>
                <input name="instagram_url" defaultValue={profile.instagram_url ?? ""} placeholder={t("instagram.com/non-ou")} className={inputClass} />
              </Field>
              <Field label={t("TikTok")}>
                <input name="tiktok_url" defaultValue={profile.tiktok_url ?? ""} placeholder={t("tiktok.com/@non-ou")} className={inputClass} />
              </Field>
              <Field label={t("WhatsApp (nimewo)")}>
                <input
                  name="whatsapp_url"
                  inputMode="tel"
                  defaultValue={profile.whatsapp_url ? `+${profile.whatsapp_url.replace("https://wa.me/", "")}` : ""}
                  placeholder="+509 3891 2317"
                  className={inputClass}
                />
              </Field>
            </Section>
          </>
        )}

        <FormMessage error={state?.error} message={state?.message} />
        <SubmitButton>{t("Sove pwofil la")}</SubmitButton>
      </form>
    </div>
  );
}
