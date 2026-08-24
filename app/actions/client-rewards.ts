"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getLoggedClient } from "@/lib/auth";
import { getPublicConfig } from "@/lib/public-config";

export async function fetchPublicRewards() {
  const config = await getPublicConfig();
  if (!config || config.isPointsCatalogActive === false) {
    return { isActive: false, rewards: [], loggedClient: null, redemptions: [] };
  }

  const client = await getLoggedClient();

  const [rewards, redemptions] = await Promise.all([
    prisma.pointReward.findMany({
      where: { isActive: true },
      orderBy: [{ sequence: "asc" }, { pointsCost: "asc" }],
      include: {
        product: { select: { id: true, name: true, basePrice: true, imageUrl: true } },
      },
    }),
    client
      ? prisma.pointRedemption.findMany({
          where: { clientId: client.id, status: "AVAILABLE" },
          include: {
            reward: {
              include: { product: { select: { id: true, name: true, basePrice: true, imageUrl: true } } },
            },
          },
          orderBy: { createdAt: "desc" },
        })
      : [],
  ]);

  return {
    isActive: true,
    rewards,
    loggedClient: client ? { id: client.id, name: client.name, phone: client.phone, points: client.points } : null,
    redemptions,
  };
}

export async function redeemReward(rewardId: string) {
  const client = await getLoggedClient();
  if (!client) {
    return { success: false, error: "Debes iniciar sesión con tu teléfono para canjear puntos." };
  }

  const config = await prisma.systemConfig.findFirst({ select: { isPointsCatalogActive: true } });
  if (config?.isPointsCatalogActive === false) {
    return { success: false, error: "El catálogo de puntos está desactivado temporalmente." };
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const currentClient = await tx.client.findUnique({ where: { id: client.id } });
      if (!currentClient) throw new Error("CLIENT_NOT_FOUND");

      const reward = await tx.pointReward.findUnique({
        where: { id: rewardId, isActive: true },
        include: { product: true },
      });
      if (!reward) throw new Error("REWARD_NOT_FOUND");

      if (currentClient.points < reward.pointsCost) {
        throw new Error("INSUFFICIENT_POINTS");
      }

      // Descontar puntos
      const updatedClient = await tx.client.update({
        where: { id: client.id },
        data: { points: { decrement: reward.pointsCost } },
      });

      // Crear cupón/beneficio
      const redemption = await tx.pointRedemption.create({
        data: {
          clientId: client.id,
          rewardId,
          pointsSpent: reward.pointsCost,
          status: "AVAILABLE",
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 días
        },
        include: {
          reward: {
            include: { product: true },
          },
        },
      });

      return { updatedClient, redemption };
    });

    revalidatePath("/");
    revalidatePath("/checkout");
    revalidatePath("/profile");

    return {
      success: true,
      newPoints: result.updatedClient.points,
      redemption: result.redemption,
    };
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "INSUFFICIENT_POINTS") {
      return { success: false, error: "No tenés suficientes puntos para canjear este beneficio." };
    }
    if (code === "REWARD_NOT_FOUND") {
      return { success: false, error: "Este beneficio ya no se encuentra disponible." };
    }
    console.error("Client redeem error:", error);
    return { success: false, error: "No se pudo realizar el canje." };
  }
}

export async function fetchClientAvailableCoupons() {
  const client = await getLoggedClient();
  if (!client) return [];

  const coupons = await prisma.pointRedemption.findMany({
    where: {
      clientId: client.id,
      status: "AVAILABLE",
    },
    include: {
      reward: {
        include: { product: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return coupons;
}
