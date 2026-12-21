import { NavTabs } from "@/components/NavTabs";
import { getT } from "@/lib/i18n/server";

export async function DashboardTabs() {
  const t = await getT();
  return (
    <div className="mb-8">
      <NavTabs
        tabs={[
          { href: "/dashboard", label: t("Apèsi") },
          { href: "/dashboard/estatistik", label: t("Estatistik") },
          { href: "/dashboard/streams", label: t("Streams ak lajan") },
          { href: "/dashboard/revni", label: t("Revni mwen") },
          { href: "/dashboard/finans", label: t("Revni & Finans") },
          { href: "/dashboard/revni-live", label: t("Revni live") },
          { href: "/dashboard/plan", label: t("Plan mwen") },
        ]}
      />
    </div>
  );
}
