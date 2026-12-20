"use client";

import { formatHTG, formatUSD } from "@/lib/donations";
import { useSettings } from "@/components/SettingsProvider";
import { ARTIST_SHARE_PERCENT, MIN_PAYOUT_HTG, PAYOUT_WAIT_MONTHS, PLATFORM_FEE_PERCENT } from "@/lib/finance";
import { DONATION_LEVELS, PLAQUE_MIN_DONATIONS_USD, PLAY_LEVELS, formatPlays } from "@/lib/levels";
import { useT } from "@/components/LangProvider";
import { Rich } from "@/components/Rich";

function Block({ icon, title, children }: { icon: string; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4">
      <p className="font-semibold text-white">
        {icon} {title}
      </p>
      <div className="mt-2 space-y-1.5 text-sm text-zinc-300">{children}</div>
    </div>
  );
}

// Tout sa yon atis dwe konnen anvan l enskri: lajan, don, frè, nivo, plak
export function ArtistRules() {
  const { t } = useT();
  const settings = useSettings();
  return (
    <div className="space-y-3">
      <Block icon="💰" title={t("Kijan ou touche")}>
        <p>
          <Rich boldClass="text-white" text={t("Fanatik ou yo voye ou <b>don</b> sou MonCash oswa NatCash, dirèkteman sou chante ou yo oswa sou paj atis ou.")} />
        </p>
        <p>
          <Rich
            boldClass="text-white"
            text={t("Sou chak don: <b>{artist}%</b> pou ou (ak moun ou bay royalties yo), <b>{platform}%</b> pou UpMizik.", { artist: ARTIST_SHARE_PERCENT, platform: PLATFORM_FEE_PERCENT })}
          />
        </p>
        <p>{t("Ou ka bay royalties bay jiska 5 moun ki te travay sou yon chante. UpMizik peye yo dirèkteman.")}</p>
      </Block>

      <Block icon="📅" title={t("Frè ak retrè")}>
        {settings.monthlyFeeUsd > 0 && (
          <p>{t("Chak mwa ou touche: {fee} frè platfòm. Mwa ou pa touche anyen, ou pa peye anyen.", { fee: formatUSD(settings.monthlyFeeUsd) })}</p>
        )}
        <p>{t("Lajan yon mwa vin disponib depi mwa a fini.")}</p>
        <p>
          {t("Premye retrè: {months} mwa apre kont ou apwouve. Apre sa, nenpòt ki lè (minimòm {min}), sou MonCash oswa NatCash, ak PIN ou.", {
            months: PAYOUT_WAIT_MONTHS,
            min: formatHTG(MIN_PAYOUT_HTG),
          })}
        </p>
      </Block>

      <Block icon="🏅" title={t("Nivo ak plak")}>
        <p className="text-zinc-400">{t("Dapre don ou resevwa:")}</p>
        <p>{DONATION_LEVELS.map((l) => `${t(l.name)}${l.threshold ? ` ($${l.threshold})` : ""}`).join(" · ")}</p>
        <p className="pt-1 text-zinc-400">{t("Dapre ekout + stream mizik ou:")}</p>
        <p>
          {PLAY_LEVELS.filter((l) => l.threshold > 0)
            .map((l) => `${t(l.name)} (${formatPlays(l.threshold)})`)
            .join(" · ")}
        </p>
        <p className="pt-1">
          {t("Plak fizik UpMizik pou {levels} ekout + stream, si w gen omwen ${min} don.", {
            levels: PLAY_LEVELS.filter((l) => l.plaque).map((l) => formatPlays(l.threshold)).join(", "),
            min: PLAQUE_MIN_DONATIONS_USD,
          })}
        </p>
      </Block>

      <p className="text-center text-xs text-zinc-500">{t("To: 1 $ = {n} goud", { n: settings.htgPerUsd })}</p>
    </div>
  );
}
