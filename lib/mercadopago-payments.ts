import "server-only";

import { MercadoPagoConfig, Payment } from "mercadopago";
import { prisma } from "@/lib/prisma";

function localPaymentStatus(status?: string) {
  if (status === "approved") return "PAID";
  if (status === "refunded" || status === "charged_back") return "REFUNDED";
  if (status === "rejected" || status === "cancelled") return "FAILED";
  return "PENDING";
}

export async function reconcileMercadoPagoPayment(paymentId: string, expectedOrderId?: string) {
  if (!/^\d{1,32}$/.test(paymentId)) throw new Error("INVALID_PAYMENT_ID");
  const config = await prisma.systemConfig.findFirst({ select: { mpAccessToken: true } });
  if (!config?.mpAccessToken) throw new Error("MP_NOT_CONFIGURED");

  const paymentInfo = await new Payment(new MercadoPagoConfig({ accessToken: config.mpAccessToken, options: { timeout: 8000 } })).get({ id: paymentId });
  const orderId = paymentInfo.external_reference;
  if (!orderId || (expectedOrderId && orderId !== expectedOrderId)) throw new Error("PAYMENT_ORDER_MISMATCH");
  if (paymentInfo.transaction_amount === undefined || !paymentInfo.currency_id) throw new Error("PAYMENT_INCOMPLETE");

  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order || order.paymentMethod !== "MP") throw new Error("ORDER_NOT_FOUND");
  const amount = Number(paymentInfo.transaction_amount);
  if (Math.abs(amount - order.total) > 0.01 || paymentInfo.currency_id !== "ARS") throw new Error("PAYMENT_AMOUNT_MISMATCH");

  const paymentStatus = localPaymentStatus(paymentInfo.status);
  const transitionedToPaid = await prisma.$transaction(async (tx) => {
    await tx.paymentRecord.upsert({
      where: { providerPaymentId: paymentId },
      create: { providerPaymentId: paymentId, orderId, status: paymentStatus, amount, currency: paymentInfo.currency_id! },
      update: { status: paymentStatus, amount, currency: paymentInfo.currency_id! },
    });

    if (paymentStatus === "REFUNDED" && order.clientId && order.pointsAwarded) {
      const reversed = await tx.order.updateMany({ where: { id: orderId, pointsAwarded: true }, data: { pointsAwarded: false } });
      if (reversed.count === 1) {
        await tx.$executeRaw`UPDATE \`Client\` SET points = GREATEST(0, points - ${order.earnedPoints}) WHERE id = ${order.clientId}`;
      }
    }

    if (paymentStatus === "PAID") {
      const transition = await tx.order.updateMany({ where: { id: orderId, paymentStatus: { not: "PAID" } }, data: { paymentStatus: "PAID" } });
      if (order.mpPreferenceId) {
        await tx.order.updateMany({
          where: { mpPreferenceId: order.mpPreferenceId, paymentStatus: { not: "PAID" } },
          data: { paymentStatus: "PAID" }
        });
      }
      return transition.count === 1;
    }
    if (paymentStatus === "REFUNDED") {
      await tx.order.update({ where: { id: orderId }, data: { paymentStatus: "REFUNDED" } });
    } else {
      await tx.order.updateMany({ where: { id: orderId, paymentStatus: { not: "PAID" } }, data: { paymentStatus } });
    }
    return false;
  });

  return { orderId, paymentStatus, transitionedToPaid };
}

export async function findAndReconcileMercadoPagoOrder(orderId: string) {
  const config = await prisma.systemConfig.findFirst({ select: { mpAccessToken: true } });
  if (!config?.mpAccessToken) throw new Error("MP_NOT_CONFIGURED");
  const payments = await new Payment(new MercadoPagoConfig({ accessToken: config.mpAccessToken, options: { timeout: 8000 } })).search({
    options: { external_reference: orderId, sort: "date_last_updated", criteria: "desc", limit: 10 },
  });
  const candidate = payments.results?.find((payment) => payment.status === "approved") || payments.results?.[0];
  if (!candidate?.id) return { orderId, paymentStatus: "PENDING", transitionedToPaid: false };
  return reconcileMercadoPagoPayment(String(candidate.id), orderId);
}
