import { requireAdmin } from "@/lib/admin-session";
import { fetchAdminRewards } from "@/app/actions/admin-rewards";
import { prisma } from "@/lib/prisma";
import { RewardsClient } from "./RewardsClient";

export const dynamic = "force-dynamic";

export default async function AdminRewardsPage() {
  await requireAdmin();
  const { rewards, products, isPointsCatalogActive } = await fetchAdminRewards();

  const clients = await prisma.client.findMany({
    select: { id: true, name: true, phone: true, points: true },
    orderBy: { points: "desc" },
    take: 100,
  });

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div>
        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-orange-600">
          <span className="h-2 w-2 rounded-full bg-orange-500 animate-pulse" /> Fidelización & Fidelidad
        </div>
        <h1 className="text-3xl font-black tracking-tight text-slate-950">Catálogo de Canjes por Puntos</h1>
        <p className="text-muted-foreground text-sm">
          Configurá los premios, combos y descuentos que tus clientes pueden canjear en la PWA con sus puntos acumulados.
        </p>
      </div>

      <RewardsClient
        initialRewards={rewards}
        products={products}
        isPointsCatalogActive={isPointsCatalogActive}
        clients={clients}
      />
    </div>
  );
}
