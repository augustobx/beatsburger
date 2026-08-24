import { prisma } from "@/lib/prisma";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { User, Star, Gift } from "lucide-react";
import { UsersTableClient } from "./UsersTableClient";
import { requireAdmin } from "@/lib/admin-session";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  await requireAdmin();
  const [users, rewards] = await Promise.all([
    prisma.client.findMany({
      include: {
        _count: {
          select: { orders: true },
        },
      },
      orderBy: { points: "desc" },
    }),
    prisma.pointReward.findMany({
      where: { isActive: true },
      orderBy: [{ sequence: "asc" }, { pointsCost: "asc" }],
    }),
  ]);

  const totalPointsGiven = users.reduce((acc, u) => acc + u.points, 0);

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-orange-600">
            <span className="h-2 w-2 rounded-full bg-orange-500 animate-pulse" /> Base de Clientes & Puntos
          </div>
          <h2 className="text-3xl font-black tracking-tight text-slate-950">Clientes & Fidelización</h2>
          <p className="text-muted-foreground text-sm">
            Consultá el historial de pedidos y saldo de puntos de cada cliente. Podés asignar premios o ajustar puntos manualmente.
          </p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="rounded-3xl border shadow-sm bg-white">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-black uppercase tracking-wider text-slate-500">Clientes Registrados</CardTitle>
            <User className="h-4 w-4 text-orange-600" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-black text-slate-900">{users.length}</div>
          </CardContent>
        </Card>

        <Card className="rounded-3xl border shadow-sm bg-white">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-black uppercase tracking-wider text-slate-500">Puntos Totales Acumulados</CardTitle>
            <Star className="h-4 w-4 text-amber-500 fill-amber-500" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-black text-amber-700">🪙 {totalPointsGiven.toLocaleString("es-AR")}</div>
          </CardContent>
        </Card>

        <Card className="rounded-3xl border shadow-sm bg-white">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-black uppercase tracking-wider text-slate-500">Premios en Catálogo</CardTitle>
            <Gift className="h-4 w-4 text-purple-600" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-black text-purple-900">{rewards.length} activos</div>
          </CardContent>
        </Card>
      </div>

      <UsersTableClient initialUsers={users} rewards={rewards} />
    </div>
  );
}
