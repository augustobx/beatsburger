"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin-session";

const rewardSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional().nullable(),
  pointsCost: z.number().int().min(1).max(100_000),
  type: z.enum(["PRODUCT", "PERCENT", "AMOUNT", "COMBO", "PROMO"]),
  value: z.number().min(0).max(1_000_000).optional().nullable(),
  productId: z.string().optional().nullable(),
  imageUrl: z.string().optional().nullable(),
  badgeText: z.string().max(30).optional().nullable(),
  isActive: z.boolean().default(true),
  sequence: z.number().int().default(0),
});

export async function fetchAdminRewards() {
  await requireAdmin();
  const [rewards, products, config] = await Promise.all([
    prisma.pointReward.findMany({
      orderBy: [{ sequence: "asc" }, { createdAt: "desc" }],
      include: {
        product: { select: { id: true, name: true, basePrice: true, imageUrl: true } },
        _count: { select: { redemptions: true } },
      },
    }),
    prisma.product.findMany({
      where: { isActive: true },
      select: { id: true, name: true, basePrice: true, isCombo: true },
      orderBy: { name: "asc" },
    }),
    prisma.systemConfig.findFirst({
      select: { id: true, isPointsCatalogActive: true },
    }),
  ]);

  return {
    rewards,
    products,
    isPointsCatalogActive: config?.isPointsCatalogActive ?? true,
  };
}

export async function savePointReward(input: unknown) {
  await requireAdmin();
  const parsed = rewardSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || "Datos inválidos." };
  }

  const data = parsed.data;

  try {
    if (data.id) {
      await prisma.pointReward.update({
        where: { id: data.id },
        data: {
          name: data.name,
          description: data.description || null,
          pointsCost: data.pointsCost,
          type: data.type,
          value: data.type === "PERCENT" || data.type === "AMOUNT" ? data.value : null,
          productId: data.type === "PRODUCT" || data.type === "COMBO" ? data.productId : null,
          imageUrl: data.imageUrl || null,
          badgeText: data.badgeText || null,
          isActive: data.isActive,
          sequence: data.sequence,
        },
      });
    } else {
      await prisma.pointReward.create({
        data: {
          name: data.name,
          description: data.description || null,
          pointsCost: data.pointsCost,
          type: data.type,
          value: data.type === "PERCENT" || data.type === "AMOUNT" ? data.value : null,
          productId: data.type === "PRODUCT" || data.type === "COMBO" ? data.productId : null,
          imageUrl: data.imageUrl || null,
          badgeText: data.badgeText || null,
          isActive: data.isActive,
          sequence: data.sequence,
        },
      });
    }

    revalidatePath("/admin/games");
    revalidatePath("/admin/rewards");
    revalidatePath("/admin/users");
    revalidatePath("/");
    return { success: true };
  } catch (error) {
    console.error("Error saving point reward:", error);
    return { success: false, error: "No se pudo guardar la recompensa." };
  }
}

export async function togglePointReward(id: string, isActive: boolean) {
  await requireAdmin();
  try {
    await prisma.pointReward.update({
      where: { id },
      data: { isActive },
    });
    revalidatePath("/admin/games");
    revalidatePath("/admin/rewards");
    revalidatePath("/");
    return { success: true };
  } catch (error) {
    return { success: false, error: "Error al cambiar estado." };
  }
}

export async function deletePointReward(id: string) {
  await requireAdmin();
  try {
    await prisma.pointReward.delete({
      where: { id },
    });
    revalidatePath("/admin/games");
    revalidatePath("/admin/rewards");
    revalidatePath("/");
    return { success: true };
  } catch (error) {
    return { success: false, error: "No se pudo eliminar la recompensa." };
  }
}

export async function togglePointsCatalog(isActive: boolean) {
  await requireAdmin();
  try {
    const config = await prisma.systemConfig.findFirst({ select: { id: true } });
    if (!config) return { success: false, error: "Configuración no encontrada." };

    await prisma.systemConfig.update({
      where: { id: config.id },
      data: { isPointsCatalogActive: isActive },
    });
    revalidatePath("/admin/games");
    revalidatePath("/admin/rewards");
    revalidatePath("/");
    return { success: true };
  } catch (error) {
    return { success: false, error: "Error al cambiar estado del catálogo." };
  }
}

export async function adminAssignRewardToClient(clientId: string, rewardId: string) {
  await requireAdmin();
  try {
    const result = await prisma.$transaction(async (tx) => {
      const client = await tx.client.findUnique({ where: { id: clientId } });
      if (!client) throw new Error("CLIENT_NOT_FOUND");

      const reward = await tx.pointReward.findUnique({ where: { id: rewardId } });
      if (!reward) throw new Error("REWARD_NOT_FOUND");

      if (client.points < reward.pointsCost) {
        throw new Error("INSUFFICIENT_POINTS");
      }

      // Descontar puntos al cliente
      const updatedClient = await tx.client.update({
        where: { id: clientId },
        data: { points: { decrement: reward.pointsCost } },
      });

      // Crear redención de beneficio disponible
      const redemption = await tx.pointRedemption.create({
        data: {
          clientId,
          rewardId,
          pointsSpent: reward.pointsCost,
          status: "AVAILABLE",
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 días de validez
        },
        include: { reward: true },
      });

      return { updatedClient, redemption };
    });

    revalidatePath("/admin/users");
    revalidatePath("/admin/games");
    revalidatePath("/");
    return { success: true, newPoints: result.updatedClient.points, redemption: result.redemption };
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "INSUFFICIENT_POINTS") {
      return { success: false, error: "El cliente no tiene suficientes puntos para este premio." };
    }
    if (code === "CLIENT_NOT_FOUND") {
      return { success: false, error: "Cliente no encontrado." };
    }
    if (code === "REWARD_NOT_FOUND") {
      return { success: false, error: "Recompensa no encontrada." };
    }
    console.error("Admin reward assign error:", error);
    return { success: false, error: "No se pudo asignar el premio." };
  }
}

export async function adminAdjustClientPoints(clientId: string, deltaPoints: number, reason?: string) {
  await requireAdmin();
  try {
    const client = await prisma.client.findUnique({ where: { id: clientId } });
    if (!client) return { success: false, error: "Cliente no encontrado." };

    const newPoints = Math.max(0, client.points + deltaPoints);
    const updated = await prisma.client.update({
      where: { id: clientId },
      data: { points: newPoints },
    });

    revalidatePath("/admin/users");
    return { success: true, points: updated.points };
  } catch (error) {
    console.error("Points adjustment error:", error);
    return { success: false, error: "No se pudieron ajustar los puntos." };
  }
}
