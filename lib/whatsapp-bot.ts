import { prisma } from "@/lib/prisma";
import { MercadoPagoConfig, Preference } from "mercadopago";
import { after } from "next/server";
import { calculateOrderRequirements, formatInventoryIssue, getInventoryIssues, type InventoryIssue, type InventoryRequirement } from "@/lib/inventory";
import { dispatchOrderPrint } from "@/lib/printnode";

// Tipos para los mensajes interactivos
interface Button {
  type: "reply";
  reply: {
    id: string;
    title: string;
  };
}

export class WhatsAppBot {
  private config: any;

  constructor(config: any) {
    this.config = config;
  }

  // Enviar mensaje de texto simple
  async sendText(to: string, text: string) {
    return this.sendRequest({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "text",
      text: { preview_url: false, body: text }
    });
  }

  // Enviar botones (Quick Replies, max 3)
  async sendButtons(to: string, text: string, buttons: { id: string; title: string }[]) {
    return this.sendRequest({
      messaging_product: "whatsapp",
      to,
      type: "interactive",
      interactive: {
        type: "button",
        body: { text },
        action: {
          buttons: buttons.map(b => ({
            type: "reply",
            reply: { id: b.id, title: b.title.substring(0, 20) }
          }))
        }
      }
    });
  }

  // Enviar lista (max 10 opciones por sección)
  async sendList(to: string, text: string, buttonText: string, title: string, rows: { id: string; title: string; description?: string }[]) {
    return this.sendRequest({
      messaging_product: "whatsapp",
      to,
      type: "interactive",
      interactive: {
        type: "list",
        header: { type: "text", text: title.substring(0, 60) },
        body: { text: text.substring(0, 1024) },
        action: {
          button: buttonText.substring(0, 20),
          sections: [
            {
              rows: rows.map(r => ({
                id: r.id,
                title: r.title.substring(0, 24),
                description: r.description ? r.description.substring(0, 72) : undefined
              }))
            }
          ]
        }
      }
    });
  }

  private async sendRequest(payload: any) {
    if (!this.config.metaApiToken || !this.config.metaPhoneNumberId) return;

    try {
      const response = await fetch(`https://graph.facebook.com/v19.0/${this.config.metaPhoneNumberId}/messages`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.config.metaApiToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });
      const data = await response.json();
      if (!response.ok) {
        console.error("WhatsApp API Error:", data);
      }
      return data;
    } catch (error) {
      console.error("Fetch error to WhatsApp API:", error);
    }
  }
}

// State machine
export async function handleIncomingMessage(phone: string, message: any) {
  const config = await prisma.systemConfig.findFirst();
  if (!config || !config.whatsappBotEnabled) return;

  const bot = new WhatsAppBot(config);
  if (!config.isStoreOpen) {
    await bot.sendText(phone, config.closedMessage || "El local está cerrado en este momento.");
    return;
  }
  
  // Extraer el texto o ID del botón/lista
  let incomingText = "";
  let payloadId = "";

  if (message.type === "text") {
    incomingText = message.text.body;
  } else if (message.type === "interactive") {
    if (message.interactive.type === "button_reply") {
      payloadId = message.interactive.button_reply.id;
      incomingText = message.interactive.button_reply.title;
    } else if (message.interactive.type === "list_reply") {
      payloadId = message.interactive.list_reply.id;
      incomingText = message.interactive.list_reply.title;
    }
  }

  if (!incomingText && !payloadId) return;

  // Cargar sesión
  let session = await prisma.whatsAppSession.findUnique({ where: { phone } });
  
  if (!session || incomingText.toLowerCase() === "hola" || incomingText.toLowerCase() === "menu") {
    session = await prisma.whatsAppSession.upsert({
      where: { phone },
      update: { state: "GREETING", cart: [], tempData: {} },
      create: { phone, state: "GREETING", cart: [], tempData: {} }
    });
  }

  // Helper para actualizar sesión
  const updateSession = async (state: string, tempData?: any, cart?: any) => {
    await prisma.whatsAppSession.update({
      where: { phone },
      data: {
        state,
        tempData: tempData !== undefined ? tempData : session!.tempData,
        cart: cart !== undefined ? cart : session!.cart
      }
    });
  };

  const state = session.state;
  const cart: any[] = (session.cart as any[]) || [];
  const tempData: any = session.tempData || {};

  try {
    switch (state) {
      case "GREETING":
        const categories = await prisma.category.findMany({ where: { isActive: true }, orderBy: { sequence: 'asc' } });
        if (categories.length === 0) {
          await bot.sendText(phone, "Lo sentimos, el menú no está disponible en este momento.");
          return;
        }
        
        await bot.sendList(
          phone,
          "¡Hola! Bienvenido a " + config.appName + ". Por favor elige una categoría:",
          "Ver Categorías",
          "Menú",
          categories.slice(0, 10).map(c => ({ id: `cat_${c.id}`, title: c.name }))
        );
        await updateSession("BROWSING_CATEGORY");
        break;

      case "BROWSING_CATEGORY":
        if (payloadId.startsWith("cat_")) {
          const categoryId = payloadId.replace("cat_", "");
          const products = await prisma.product.findMany({
            where: { categoryId, isActive: true },
            select: { id: true, name: true, basePrice: true, description: true }
          });

          if (products.length === 0) {
            await bot.sendText(phone, "No hay productos en esta categoría. Escribe 'menu' para volver.");
            return;
          }

          // Meta list can hold max 10 items per section, if more, slice it or use multiple sections.
          await bot.sendList(
            phone,
            "Selecciona un producto para agregarlo:",
            "Ver Productos",
            "Productos",
            products.slice(0, 10).map(p => ({
              id: `prod_${p.id}`,
              title: p.name,
              description: `$${p.basePrice} - ${p.description || ''}`
            }))
          );
          await updateSession("BROWSING_PRODUCT");
        } else {
          await bot.sendText(phone, "Por favor, utiliza el botón 'Ver Categorías' para elegir.");
        }
        break;

      case "BROWSING_PRODUCT":
        if (payloadId.startsWith("prod_")) {
          const productId = payloadId.replace("prod_", "");
          const product = await prisma.product.findUnique({ where: { id: productId } });
          if (!product) {
            await bot.sendText(phone, "Producto no encontrado. Escribe 'menu' para volver.");
            return;
          }
          await bot.sendText(phone, `Elegiste ${product.name} a $${product.basePrice}.\n\nPor favor escribe la CANTIDAD (en números, ej: 1, 2, 3)`);
          await updateSession("AWAITING_QUANTITY", { productId, productName: product.name, price: product.basePrice });
        } else {
          await bot.sendText(phone, "Por favor, utiliza el botón 'Ver Productos' para elegir.");
        }
        break;

      case "AWAITING_QUANTITY":
        const qty = parseInt(incomingText);
        if (isNaN(qty) || qty <= 0) {
          await bot.sendText(phone, "Cantidad inválida. Por favor escribe un número válido (ej: 1).");
          return;
        }
        
        cart.push({
          productId: tempData.productId,
          name: tempData.productName,
          quantity: qty,
          unitPrice: tempData.price,
          subtotal: tempData.price * qty
        });

        await updateSession("ASK_CONTINUE", {}, cart);

        await bot.sendButtons(
          phone,
          `¡Agregado al carrito! Tienes ${cart.length} items.\n¿Deseas pedir algo más?`,
          [
            { id: "continue_shopping", title: "Ver Menú" },
            { id: "checkout", title: "Ir a Pagar" }
          ]
        );
        break;

      case "ASK_CONTINUE":
        if (payloadId === "continue_shopping") {
           // Show categories again
           const cats = await prisma.category.findMany({ where: { isActive: true }, orderBy: { sequence: 'asc' } });
           await bot.sendList(
             phone,
             "Elige otra categoría:",
             "Ver Categorías",
             "Menú",
             cats.slice(0, 10).map(c => ({ id: `cat_${c.id}`, title: c.name }))
           );
           await updateSession("BROWSING_CATEGORY");
        } else if (payloadId === "checkout") {
          const total = cart.reduce((acc, item) => acc + item.subtotal, 0);
          
          let msj = "Tu pedido actual:\n";
          cart.forEach(c => {
             msj += `- ${c.quantity}x ${c.name} ($${c.subtotal})\n`;
          });
          msj += `\nTotal: $${total}\n\n¿Deseas Retirar por el local o Delivery?`;

          await bot.sendButtons(phone, msj, [
            { id: "method_pickup", title: "Retiro por Local" },
            { id: "method_delivery", title: "Delivery" }
          ]);
          await updateSession("AWAITING_DELIVERY_METHOD");
        }
        break;

      case "AWAITING_DELIVERY_METHOD":
        if (payloadId === "method_pickup") {
          const slots = await prisma.deliveryTimeSlot.findMany({ where: { isActive: true, available: { gt: 0 } }, orderBy: { sequence: "asc" }, take: 10 });
          if (!slots.length) return bot.sendText(phone, "No quedan horarios disponibles por el momento.");
          await bot.sendList(phone, "Elegí un horario para retirar:", "Ver horarios", "Horarios", slots.map(slot => ({ id: `slot_${slot.id}`, title: `${slot.time} hs`, description: `${slot.available} lugares` })));
          await updateSession("AWAITING_TIME_SLOT", { needsDelivery: false });
        } else if (payloadId === "method_delivery") {
          await bot.sendText(phone, "Elegiste Delivery. Por favor, escribe tu dirección de entrega:");
          await updateSession("AWAITING_ADDRESS", { needsDelivery: true });
        }
        break;

      case "AWAITING_ADDRESS":
        const address = incomingText.trim();
        if (address.length < 3) {
          await bot.sendText(phone, "La dirección parece muy corta. Por favor escríbela de nuevo:");
          return;
        }
        
        const slots = await prisma.deliveryTimeSlot.findMany({ where: { isActive: true, available: { gt: 0 } }, orderBy: { sequence: "asc" }, take: 10 });
        if (!slots.length) return bot.sendText(phone, "No quedan horarios disponibles por el momento.");
        await bot.sendList(phone, `Dirección guardada: ${address}\n\nElegí un horario:`, "Ver horarios", "Horarios", slots.map(slot => ({ id: `slot_${slot.id}`, title: `${slot.time} hs`, description: `${slot.available} lugares` })));
        await updateSession("AWAITING_TIME_SLOT", { ...tempData, address });
        break;

      case "AWAITING_TIME_SLOT":
        if (!payloadId.startsWith("slot_")) return bot.sendText(phone, "Elegí un horario de la lista.");
        const deliverySlotId = payloadId.replace("slot_", "");
        const selectedSlot = await prisma.deliveryTimeSlot.findFirst({ where: { id: deliverySlotId, isActive: true, available: { gt: 0 } } });
        if (!selectedSlot) return bot.sendText(phone, "Ese horario ya no está disponible. Escribí 'menu' para comenzar nuevamente.");
        const paymentButtons = [];
        if (config.paymentCash) paymentButtons.push({ id: "pay_cash", title: "Efectivo" });
        if (config.paymentMp && config.mpAccessToken) paymentButtons.push({ id: "pay_mp", title: "MercadoPago" });
        if (!paymentButtons.length) return bot.sendText(phone, "No hay medios de pago disponibles.");
        await bot.sendButtons(phone, `Horario: ${selectedSlot.time} hs. ¿Cómo vas a pagar?`, paymentButtons);
        await updateSession("AWAITING_PAYMENT_METHOD", { ...tempData, deliverySlotId, deliveryTime: selectedSlot.time });
        break;

      case "AWAITING_PAYMENT_METHOD":
        if (payloadId !== "pay_cash" && payloadId !== "pay_mp") {
          await bot.sendText(phone, "Usa los botones para elegir un método de pago.");
          return;
        }

        if ((payloadId === "pay_cash" && !config.paymentCash) || (payloadId === "pay_mp" && (!config.paymentMp || !config.mpAccessToken))) {
          return bot.sendText(phone, "Ese medio de pago ya no está disponible.");
        }
        const paymentMethod = payloadId === "pay_cash" ? "CASH" : "MP";
        const currentProducts = await prisma.product.findMany({
          where: { id: { in: cart.map(item => item.productId) }, isActive: true },
          select: {
            id: true,
            basePrice: true,
            isCombo: true,
            ingredients: { include: { ingredient: true } },
            comboItemsConfig: { include: { product: { include: { ingredients: { include: { ingredient: true } } } } } },
          },
        });
        const priceMap = new Map(currentProducts.map(product => [product.id, product.basePrice]));
        if (priceMap.size !== new Set(cart.map(item => item.productId)).size) return bot.sendText(phone, "Uno de los productos ya no está disponible. Escribí 'menu' para comenzar nuevamente.");
        const productMap = new Map(currentProducts.map(product => [product.id, product]));
        const stockMap = new Map<string, InventoryRequirement>();
        const addStock = (usage: any, amount: number) => {
          const current = stockMap.get(usage.ingredientId);
          stockMap.set(usage.ingredientId, {
            ingredientId: usage.ingredientId,
            name: usage.ingredient.name,
            required: (current?.required ?? 0) + amount,
            available: usage.ingredient.stock,
          });
        };
        for (const cartItem of cart) {
          const product = productMap.get(cartItem.productId)!;
          if (product.isCombo) {
            for (const comboItem of product.comboItemsConfig) {
              for (const usage of comboItem.product.ingredients) addStock(usage, usage.quantity * comboItem.quantity * cartItem.quantity);
            }
          } else {
            for (const usage of product.ingredients) addStock(usage, usage.quantity * cartItem.quantity);
          }
        }
        const stockRequirements = [...stockMap.values()];
        const subtotal = cart.reduce((acc, item) => acc + (priceMap.get(item.productId) || 0) * item.quantity, 0);
        const discounted = subtotal * (1 - Math.min(100, Math.max(0, config.globalDiscount)) / 100);
        const totalAmount = Math.round((discounted + (tempData.needsDelivery ? Math.max(0, config.deliveryCost) : 0)) * 100) / 100;

        // CREATE ORDER IN DB
        const order = await prisma.$transaction(async (tx) => {
          const reserved = await tx.deliveryTimeSlot.updateMany({ where: { id: tempData.deliverySlotId, isActive: true, available: { gt: 0 } }, data: { available: { decrement: 1 } } });
          if (reserved.count !== 1) throw new Error("SLOT_UNAVAILABLE");
          const legacyPendingOrders = await tx.order.findMany({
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
          for (const pendingOrder of legacyPendingOrders) {
            for (const requirement of calculateOrderRequirements(pendingOrder.items)) {
              legacyDemand.set(requirement.ingredientId, (legacyDemand.get(requirement.ingredientId) ?? 0) + requirement.required);
            }
          }
          const effectiveRequirements = stockRequirements.map((requirement) => ({
            ...requirement,
            available: Math.max(0, requirement.available - (legacyDemand.get(requirement.ingredientId) ?? 0)),
          }));
          const stockIssues = getInventoryIssues(effectiveRequirements);
          if (stockIssues.length) throw new Error(`STOCK_SHORTAGE:${encodeURIComponent(JSON.stringify(stockIssues))}`);
          for (const requirement of stockRequirements) {
            const stockReserved = await tx.ingredient.updateMany({
              where: { id: requirement.ingredientId, stock: { gte: requirement.required } },
              data: { stock: { decrement: requirement.required } },
            });
            if (stockReserved.count !== 1) {
              const issue: InventoryIssue = { ...requirement, missing: requirement.required };
              throw new Error(`STOCK_SHORTAGE:${encodeURIComponent(JSON.stringify([issue]))}`);
            }
          }
          return tx.order.create({ data: {
            clientName: "Cliente WhatsApp",
            clientPhone: phone,
            needsDelivery: tempData.needsDelivery,
            deliveryAddress: tempData.address,
            deliverySlotId: tempData.deliverySlotId,
            deliveryTime: tempData.deliveryTime,
            paymentMethod,
            total: totalAmount,
            status: "NEW",
            paymentStatus: "PENDING",
            stockCommitted: true,
            items: {
              create: cart.map(item => ({
                productId: item.productId,
                quantity: item.quantity,
                unitPrice: priceMap.get(item.productId) || 0,
                subtotal: (priceMap.get(item.productId) || 0) * item.quantity,
                isHalfAndHalf: false
              }))
            },
            history: {
              create: { status: "NEW" }
            }
          }});
        });

        await updateSession("FINISHED", {}, []);

        if (paymentMethod === "CASH") {
          after(() => dispatchOrderPrint(order.id).catch((error) => console.error("WhatsApp automatic print failed", { orderId: order.id, error })));
          await bot.sendText(phone, `¡Gracias por tu pedido!\nEl número de tu orden es: ${order.id.slice(-6).toUpperCase()}.\nEl total a pagar es $${totalAmount}.\nTe avisaremos cuando esté listo.`);
        } else {
          // If MercadoPago, try to generate link
          let mpInitPoint = "";
          if (config.mpAccessToken) {
            try {
              const client = new MercadoPagoConfig({ accessToken: config.mpAccessToken });
              const preference = new Preference(client);
              const result = await preference.create({
                body: {
                  items: [
                    { id: order.id, title: "Pedido Automático", quantity: 1, unit_price: Number(totalAmount) }
                  ],
                  external_reference: order.id,
                  notification_url: process.env.BASE_URL ? `${process.env.BASE_URL}/api/webhooks/mercadopago` : undefined,
                  back_urls: process.env.BASE_URL ? {
                    success: `${process.env.BASE_URL}/track/${order.id}?status=approved`,
                    failure: `${process.env.BASE_URL}/track/${order.id}?status=failure`,
                    pending: `${process.env.BASE_URL}/track/${order.id}?status=pending`,
                  } : undefined,
                  auto_return: process.env.BASE_URL ? "approved" : undefined
                }
              });
              if (result.init_point) {
                 mpInitPoint = result.init_point;
                 await prisma.order.update({ where: { id: order.id }, data: { mpPreferenceId: result.id } });
              }
            } catch (error) {
              console.error("WhatsApp Mercado Pago preference error:", error);
            }
          }
          
          if (mpInitPoint) {
            await bot.sendText(phone, `¡Gracias por tu pedido!\n\nPor favor, realiza el pago ingresando aquí:\n${mpInitPoint}\n\nTu número de orden es: ${order.id.slice(-6).toUpperCase()}.`);
          } else {
            await prisma.$transaction(async (tx) => {
              await tx.order.update({ where: { id: order.id }, data: { status: "CANCELLED", stockCommitted: false, history: { create: { status: "CANCELLED" } } } });
              await tx.deliveryTimeSlot.update({ where: { id: tempData.deliverySlotId }, data: { available: { increment: 1 } } });
              for (const requirement of stockRequirements) {
                await tx.ingredient.update({ where: { id: requirement.ingredientId }, data: { stock: { increment: requirement.required } } });
              }
            });
            await bot.sendText(phone, "No pudimos generar el link de pago y el pedido fue cancelado sin cargo. Escribí 'menu' para intentarlo nuevamente.");
          }
        }
        break;

      case "FINISHED":
        await bot.sendText(phone, "Tu pedido ya fue registrado. Si deseas hacer uno nuevo, escribe 'menu'.");
        break;

      default:
        await bot.sendText(phone, "Escribe 'hola' o 'menu' para comenzar.");
        break;
    }
  } catch (error) {
    console.error("Error procesando mensaje de bot:", error);
    const code = error instanceof Error ? error.message : "";
    if (code.startsWith("STOCK_SHORTAGE:")) {
      try {
        const issues = JSON.parse(decodeURIComponent(code.slice("STOCK_SHORTAGE:".length))) as InventoryIssue[];
        await bot.sendText(phone, `No queda stock suficiente para completar el pedido. ${issues.map(formatInventoryIssue).join(". ")} Elegí menos unidades o escribí 'menu' para volver a empezar.`);
      } catch {
        await bot.sendText(phone, "Uno de los productos se quedó sin stock. Escribí 'menu' para volver a empezar.");
      }
    }
  }
}
