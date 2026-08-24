import { getLoggedClient } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { 
  ArrowLeft, 
  Star, 
  Package, 
  MapPinIcon, 
  CheckCircle2, 
  Clock, 
  CalendarDays, 
  Flame, 
  Truck,
  ChevronRight
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { LogoutButton } from "./LogoutButton";

function isSameDayDate(d1?: string | Date | null, d2: Date = new Date()) {
  if (!d1) return false;
  const a = new Date(d1);
  return a.getFullYear() === d2.getFullYear() && a.getMonth() === d2.getMonth() && a.getDate() === d2.getDate();
}

function formatScheduledDateLabel(order: any): { label: string; isToday: boolean; isTomorrow: boolean } {
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);

  if (order.orderType === "SCHEDULED_TOMORROW") {
    return { label: "Mañana", isToday: false, isTomorrow: true };
  }

  if (!order.scheduledDate) {
    return { label: "Hoy", isToday: true, isTomorrow: false };
  }

  const target = new Date(order.scheduledDate);
  const isToday = isSameDayDate(target, now);
  const isTomorrow = isSameDayDate(target, tomorrow);

  if (isToday) return { label: "Hoy", isToday: true, isTomorrow: false };
  if (isTomorrow) return { label: "Mañana", isToday: false, isTomorrow: true };

  const dayNames = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
  const monthNames = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

  return {
    label: `${dayNames[target.getDay()]} ${target.getDate()} ${monthNames[target.getMonth()]}`,
    isToday: false,
    isTomorrow: false,
  };
}

export default async function ProfilePage() {
  const client = await getLoggedClient();
  
  if (!client) {
    redirect("/");
  }

  const orders = await prisma.order.findMany({
    where: { clientId: client.id },
    orderBy: [
      { scheduledDate: "asc" },
      { createdAt: "desc" },
    ],
    include: {
      items: { include: { product: true } }
    }
  });

  const activeOrders = orders.filter(o => o.status !== "DELIVERED" && o.status !== "CANCELLED");
  const pastOrders = orders.filter(o => o.status === "DELIVERED" || o.status === "CANCELLED");

  // Split active orders into TODAY vs FUTURE SCHEDULED
  const todayActiveOrders = activeOrders.filter(o => {
    if (o.orderType === "SCHEDULED_TOMORROW") return false;
    if (o.orderType === "CUSTOM_DATE" && !isSameDayDate(o.scheduledDate, new Date())) return false;
    return true;
  });

  const futureScheduledOrders = activeOrders.filter(o => {
    if (o.orderType === "SCHEDULED_TOMORROW") return true;
    if (o.orderType === "CUSTOM_DATE" && !isSameDayDate(o.scheduledDate, new Date())) return true;
    return false;
  });

  return (
    <div className="profile-page max-w-2xl mx-auto pb-24 px-4 sm:px-0">
      {/* Header */}
      <div className="flex items-center gap-4 mb-8 text-slate-800">
         <Link href="/">
           <button className="w-10 h-10 bg-white border shadow-sm rounded-full flex items-center justify-center hover:bg-slate-50 transition-colors">
              <ArrowLeft className="w-5 h-5 text-slate-600" />
           </button>
         </Link>
         <div className="flex-1">
           <span className="text-xs font-black uppercase tracking-wider text-orange-600">Tu espacio</span>
           <h1 className="text-3xl font-black tracking-tight text-slate-900">Mi Perfil</h1>
           <p className="text-muted-foreground text-sm font-medium">Hola, {client.name || client.phone}!</p>
         </div>
         <LogoutButton />
      </div>

      {/* Points Card */}
      <div className="points-card bg-gradient-to-br from-orange-500 to-yellow-500 rounded-[2rem] p-8 text-white shadow-lg mb-8 relative overflow-hidden">
        <Star className="absolute -right-8 -bottom-8 w-48 h-48 text-yellow-300 opacity-20" />
        <div className="relative z-10">
          <h2 className="text-xl font-bold opacity-90 mb-1">Tus Puntos Acumulados</h2>
          <div className="text-6xl font-black tracking-tighter drop-shadow-sm flex items-end gap-2">
            {client.points} <span className="text-2xl font-bold opacity-80 mb-2 tracking-tight">pts</span>
          </div>
          <p className="text-sm font-medium opacity-90 mt-2 bg-white/20 inline-block px-3 py-1 rounded-full backdrop-blur-sm">¡Con cada pedido sumás más puntos y premios!</p>
        </div>
      </div>

      {/* 1. SECCIÓN: PEDIDOS EN CURSO PARA HOY */}
      {todayActiveOrders.length > 0 && (
        <div className="mb-8 space-y-3">
          <div className="flex items-center gap-2">
            <Flame className="w-5 h-5 text-orange-600" />
            <h3 className="text-xl font-black text-slate-900">Entregas de Hoy ({todayActiveOrders.length})</h3>
          </div>
          <div className="space-y-3">
            {todayActiveOrders.map(order => (
              <Link href={`/track/${order.id}`} key={order.id} className="block">
                <div className="bg-white border border-orange-200 rounded-2xl p-5 shadow-xs hover:shadow-md transition-all relative overflow-hidden group">
                   <div className="absolute top-0 left-0 w-2.5 h-full bg-orange-500" />
                   <div className="flex justify-between items-start mb-2">
                     <div>
                       <span className="font-black text-slate-900 text-base">Orden #{order.id.slice(-6).toUpperCase()}</span>
                       <span className="block text-[11px] font-bold text-orange-600">⚡ Para recibir o retirar hoy</span>
                     </div>
                     <span className="bg-orange-100 text-orange-800 text-xs font-black px-2.5 py-1 rounded-xl flex items-center gap-1">
                       {order.status === 'IN_PROCESS' && <Clock className="w-3.5 h-3.5"/>}
                       {order.status === 'OUT_FOR_DELIVERY' && <Truck className="w-3.5 h-3.5"/>}
                       {order.status === 'FINISHED' && <MapPinIcon className="w-3.5 h-3.5"/>}
                       {order.status === 'NEW' && <Package className="w-3.5 h-3.5"/>}
                       {order.status === 'IN_PROCESS' ? 'En Cocina' : order.status === 'OUT_FOR_DELIVERY' ? 'En Viaje' : order.status === 'FINISHED' ? 'Listo Retiro' : 'Recibido'}
                     </span>
                   </div>
                   <p className="text-xs text-slate-600 font-medium line-clamp-1 mt-1">
                     {order.items.map(i => `${i.quantity}x ${i.product.name}`).join(", ")}
                   </p>
                   <div className="mt-3 pt-2 border-t border-slate-100 flex justify-between items-center text-xs">
                     <span className="text-slate-500 font-medium">Franja: {order.scheduledTime ? `${order.scheduledTime} hs` : "Lo antes posible"}</span>
                     <div className="flex items-center gap-2">
                       <span className="font-black text-slate-900 text-sm">${order.total.toLocaleString('es-AR')}</span>
                       <span className="text-orange-600 font-black text-xs group-hover:translate-x-0.5 transition-transform flex items-center">Seguimiento <ChevronRight className="w-3.5 h-3.5" /></span>
                     </div>
                   </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* 2. SECCIÓN: PEDIDOS Y PLANES AGENDADOS PARA DÍAS FUTUROS */}
      {futureScheduledOrders.length > 0 && (
        <div className="mb-8 space-y-3">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-purple-600" />
            <h3 className="text-xl font-black text-slate-900">Entregas Agendadas ({futureScheduledOrders.length})</h3>
          </div>
          <div className="space-y-3">
            {futureScheduledOrders.map(order => {
              const dateInfo = formatScheduledDateLabel(order);
              return (
                <Link href={`/track/${order.id}`} key={order.id} className="block">
                  <div className="bg-white border border-purple-200 rounded-2xl p-5 shadow-xs hover:shadow-md transition-all relative overflow-hidden group">
                     <div className="absolute top-0 left-0 w-2.5 h-full bg-purple-600" />
                     <div className="flex justify-between items-start mb-2">
                       <div>
                         <span className="font-black text-slate-900 text-base">Orden #{order.id.slice(-6).toUpperCase()}</span>
                         <span className="block text-xs font-black text-purple-700 mt-0.5">
                           📅 Programado para el {dateInfo.label}
                         </span>
                       </div>
                       <span className="bg-purple-100 text-purple-800 text-xs font-black px-2.5 py-1 rounded-xl flex items-center gap-1">
                         <CalendarDays className="w-3.5 h-3.5" /> Agendado
                       </span>
                     </div>
                     <p className="text-xs text-slate-600 font-medium line-clamp-1 mt-1">
                       {order.items.map(i => `${i.quantity}x ${i.product.name}`).join(", ")}
                     </p>
                     <div className="mt-3 pt-2 border-t border-slate-100 flex justify-between items-center text-xs">
                       <span className="text-slate-500 font-medium">Franja: {order.scheduledTime ? `${order.scheduledTime} hs` : "Horario de entrega"}</span>
                       <div className="flex items-center gap-2">
                         <span className="font-black text-slate-900 text-sm">${order.total.toLocaleString('es-AR')}</span>
                         <span className="text-purple-600 font-black text-xs group-hover:translate-x-0.5 transition-transform flex items-center">Ver detalle <ChevronRight className="w-3.5 h-3.5" /></span>
                       </div>
                     </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. SECCIÓN: HISTORIAL DE COMPRAS PASADAS */}
      <div>
        <h3 className="text-xl font-black text-slate-900 mb-4">Historial de Compras</h3>
        {pastOrders.length === 0 ? (
           <div className="text-center p-8 bg-slate-50 rounded-2xl border text-slate-500 text-xs font-medium">Aún no hay compras pasadas.</div>
        ) : (
          <div className="space-y-3">
            {pastOrders.map(order => (
              <div key={order.id} className="bg-white/80 border rounded-2xl p-4 flex items-center justify-between shadow-2xs">
                 <div>
                   <span className="font-bold text-slate-800 block text-sm">
                     #{order.id.slice(-6).toUpperCase()} 
                     {order.status === "CANCELLED" && <span className="text-red-500 text-xs ml-2 font-black">(Cancelado)</span>}
                     {order.status === "DELIVERED" && <span className="text-emerald-600 text-xs ml-2 font-black">✓ Entregado</span>}
                   </span>
                   <span className="text-xs text-slate-500">{new Date(order.createdAt).toLocaleDateString()}</span>
                 </div>
                 <div className="text-right">
                   <span className="font-black text-slate-900 block text-sm">${order.total.toLocaleString('es-AR')}</span>
                   {order.earnedPoints > 0 && <span className="text-xs font-black text-yellow-600 block">+{order.earnedPoints} pts</span>}
                 </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
