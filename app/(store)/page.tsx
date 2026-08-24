import { prisma } from "@/lib/prisma";
import { StorefrontClient } from "./StorefrontClient";
import { getLoggedClient } from "@/lib/auth";
import { calculateOrderRequirements } from "@/lib/inventory";

export default async function StorePage() {
  const config = await prisma.systemConfig.findFirst();
  const loggedClient = await getLoggedClient();
  
  const allowsFutureOrders = Boolean(config?.allowScheduledTomorrow || config?.allowAdvanceOrders);

  if (config && !config.isStoreOpen && !allowsFutureOrders) {
    const isNexo = config.storeTheme === "NEXO";
    return (
      <div className={`closed-store flex flex-col items-center justify-center min-h-[70vh] text-center space-y-4 px-4 ${isNexo ? "rounded-[2rem] bg-slate-950 text-white shadow-2xl" : "bg-slate-50"}`}>
        <div className={`w-24 h-24 rounded-full flex items-center justify-center mb-4 text-4xl ${isNexo ? "bg-white/10" : "bg-slate-200"}`}>🌙</div>
        {isNexo && <span className="text-xs font-black uppercase tracking-[.2em] text-orange-300">Estamos descansando</span>}
        <h1 className={`text-3xl md:text-5xl font-black tracking-tight ${isNexo ? "text-white" : "text-slate-800"}`}>Cerrado por el momento</h1>
        <p className={`text-lg max-w-md ${isNexo ? "text-slate-300" : "text-muted-foreground"}`}>{config.closedMessage || "Volvé pronto para hacer tu pedido o revisá nuestros horarios comerciales."}</p>
      </div>
    );
  }

  const categories = await prisma.category.findMany({
    where: { isActive: true },
    orderBy: { sequence: 'asc' },
    include: {
      products: {
        where: { isActive: true, isCombo: false },
        include: {
          ingredients: { include: { ingredient: true } },
          extras: { include: { extra: true } }
        }
      }
    }
  });

  const combos = await prisma.product.findMany({
    where: { isActive: true, isCombo: true },
    orderBy: { basePrice: 'asc' },
    include: {
      comboItemsConfig: { include: { product: { include: { ingredients: { include: { ingredient: true } } } } } }
    }
  });

  // Los pedidos antiguos que todavía no pudieron reservar inventario también
  // reducen la disponibilidad pública para no vender esas unidades dos veces.
  const legacyPendingOrders = await prisma.order.findMany({
    where: { status: "NEW", stockCommitted: false },
    include: {
      items: {
        include: {
          removedIngredients: true,
          product: { include: { ingredients: { include: { ingredient: true } } } },
          secondHalfProduct: { include: { ingredients: { include: { ingredient: true } } } },
          comboItems: { include: { removedIngredients: true, product: { include: { ingredients: { include: { ingredient: true } } } } } },
        },
      },
    },
  });
  const legacyDemand = new Map<string, number>();
  for (const order of legacyPendingOrders) {
    for (const requirement of calculateOrderRequirements(order.items)) {
      legacyDemand.set(requirement.ingredientId, (legacyDemand.get(requirement.ingredientId) ?? 0) + requirement.required);
    }
  }
  const applyLegacyDemand = (usage: any) => ({
    ...usage,
    ingredient: {
      ...usage.ingredient,
      stock: Math.max(0, usage.ingredient.stock - (legacyDemand.get(usage.ingredientId) ?? 0)),
    },
  });
  for (const category of categories) {
    for (const product of category.products) product.ingredients = product.ingredients.map(applyLegacyDemand);
  }
  for (const combo of combos) {
    for (const comboItem of combo.comboItemsConfig) comboItem.product.ingredients = comboItem.product.ingredients.map(applyLegacyDemand);
  }

  const prizes = await prisma.roulettePrize.findMany({
    include: { product: true }
  });

  // Safe client without password
  const safeClient = loggedClient ? { id: loggedClient.id, name: loggedClient.name, phone: loggedClient.phone, points: loggedClient.points } : null;

  return (
    <StorefrontClient categories={categories} combos={combos} loggedClient={safeClient} config={config} prizes={prizes} />
  );
}
