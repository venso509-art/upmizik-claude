import { Fragment } from "react";

// Tèks tradui ki gen mo an gra: t("Peze <b>Pataje</b> anba ekran an") → <Rich text={...} />
// Tout fraz la tradui an yon sèl moso (lòd mo yo ka chanje nan lòt lang), epi <b>…</b> vin an gra.
export function Rich({ text, boldClass }: { text: string; boldClass?: string }) {
  const parts = text.split(/(<b>[\s\S]*?<\/b>)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("<b>") ? (
          <strong key={i} className={boldClass}>
            {p.slice(3, -4)}
          </strong>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}
