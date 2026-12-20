"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/LangProvider";
import { LineIcon } from "@/components/LineIcon";

// Telefòn, moun ki pa konekte: yon ikòn moun ki louvri "Konekte" ak "Kreye kont"
export function GuestMenu() {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={t("Kont")}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`flex h-10 w-10 items-center justify-center rounded-full transition ${open ? "bg-zinc-800 text-white" : "text-zinc-200 hover:bg-zinc-800"}`}
      >
        <LineIcon name="user" className="h-[22px] w-[22px]" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-2 w-56 rounded-xl bg-zinc-800 p-2 shadow-[0_16px_32px_rgba(0,0,0,0.5)]">
          <Link href="/konekte" role="menuitem" className="block rounded-lg px-3 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700">
            {t("Konekte")}
          </Link>
          <Link href="/enskri" role="menuitem" className="btn-primary mt-1 block rounded-lg px-3 py-2.5 text-center text-sm">
            {t("Kreye kont")}
          </Link>
          <p className="px-3 pt-2 text-xs text-zinc-400">{t("Gratis pou koute, like ak kòmante.")}</p>
        </div>
      )}
    </div>
  );
}
