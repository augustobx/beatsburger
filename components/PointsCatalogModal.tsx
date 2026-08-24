"use client";

import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Gift,
  Coins,
  Sparkles,
  Percent,
  DollarSign,
  Package,
  CheckCircle2,
  Lock,
  Loader2,
  Ticket,
  ChevronRight,
  ArrowRight
} from "lucide-react";
import { toast } from "sonner";
import { fetchPublicRewards, redeemReward } from "@/app/actions/client-rewards";

interface PointsCatalogModalProps {
  isOpen: boolean;
  onClose: () => void;
  loggedClient: any | null;
  onOpenAuth: () => void;
  onPointsUpdate?: (newPoints: number) => void;
}

export function PointsCatalogModal({
  isOpen,
  onClose,
  loggedClient,
  onOpenAuth,
  onPointsUpdate,
}: PointsCatalogModalProps) {
  const [rewards, setRewards] = useState<any[]>([]);
  const [redemptions, setRedemptions] = useState<any[]>([]);
  const [currentPoints, setCurrentPoints] = useState(loggedClient?.points || 0);
  const [loading, setLoading] = useState(false);
  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"CATALOG" | "COUPONS">("CATALOG");

  useEffect(() => {
    if (isOpen) {
      setLoading(true);
      fetchPublicRewards()
        .then((res) => {
          setRewards(res.rewards || []);
          setRedemptions(res.redemptions || []);
          if (res.loggedClient) {
            setCurrentPoints(res.loggedClient.points);
            if (onPointsUpdate) onPointsUpdate(res.loggedClient.points);
          }
        })
        .finally(() => setLoading(false));
    }
  }, [isOpen, loggedClient?.id]);

  const handleRedeem = async (reward: any) => {
    if (!loggedClient) {
      toast.info("Iniciá sesión con tu teléfono para canjear puntos");
      onOpenAuth();
      return;
    }

    if (currentPoints < reward.pointsCost) {
      toast.error(`Te faltan ${reward.pointsCost - currentPoints} puntos para este beneficio.`);
      return;
    }

    setRedeemingId(reward.id);
    try {
      const res = await redeemReward(reward.id);
      if (res.success) {
        toast.success(`¡Canjeaste "${reward.name}" con éxito!`, {
          description: "Podrás aplicarlo en tu próximo pedido en el checkout.",
        });
        if (res.newPoints !== undefined) {
          setCurrentPoints(res.newPoints);
          if (onPointsUpdate) onPointsUpdate(res.newPoints);
        }
        if (res.redemption) {
          setRedemptions((prev) => [res.redemption, ...prev]);
        }
        setActiveTab("COUPONS");
      } else {
        toast.error("No se pudo canjear", { description: res.error });
      }
    } finally {
      setRedeemingId(null);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto p-0 rounded-3xl border border-slate-200 shadow-2xl bg-slate-50">
        {/* Header con gradiente de marca */}
        <div className="bg-gradient-to-r from-orange-600 via-amber-600 to-orange-500 text-white p-6 rounded-t-3xl relative overflow-hidden">
          <div className="relative z-10 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-widest text-amber-200 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> Club BeatsBurgers
              </span>
              {loggedClient ? (
                <div className="bg-black/30 backdrop-blur-md px-3.5 py-1.5 rounded-2xl flex items-center gap-1.5 border border-white/20">
                  <Coins className="w-4 h-4 text-yellow-300 fill-yellow-300" />
                  <span className="text-xs text-white font-bold">Tus Puntos:</span>
                  <span className="text-sm font-black text-yellow-200">{currentPoints} pts</span>
                </div>
              ) : (
                <Button
                  size="sm"
                  onClick={() => {
                    onClose();
                    onOpenAuth();
                  }}
                  className="bg-white text-orange-700 hover:bg-white/90 font-black text-xs h-8 rounded-xl"
                >
                  Ingresar con Teléfono
                </Button>
              )}
            </div>

            <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              Canje de Puntos & Beneficios
            </h2>
            <p className="text-xs sm:text-sm text-orange-100 font-medium">
              Acumulá puntos con cada pedido y canjealos por hamburguesas, papas, combos o descuentos directos.
            </p>
          </div>
        </div>

        {/* Pestañas Catálogo / Mis Cupones */}
        <div className="px-6 pt-4 flex gap-2 border-b bg-white">
          <button
            type="button"
            onClick={() => setActiveTab("CATALOG")}
            className={`pb-3 font-black text-xs uppercase tracking-wider transition-all border-b-2 flex items-center gap-1.5 ${
              activeTab === "CATALOG"
                ? "border-orange-600 text-orange-600"
                : "border-transparent text-slate-400 hover:text-slate-700"
            }`}
          >
            <Gift className="w-4 h-4" /> Catálogo de Premios ({rewards.length})
          </button>

          {loggedClient && (
            <button
              type="button"
              onClick={() => setActiveTab("COUPONS")}
              className={`pb-3 font-black text-xs uppercase tracking-wider transition-all border-b-2 flex items-center gap-1.5 ${
                activeTab === "COUPONS"
                  ? "border-orange-600 text-orange-600"
                  : "border-transparent text-slate-400 hover:text-slate-700"
              }`}
            >
              <Ticket className="w-4 h-4" /> Mis Cupones Listos ({redemptions.length})
            </button>
          )}
        </div>

        {/* Contenido Principal */}
        <div className="p-5 sm:p-6 space-y-4">
          {loading ? (
            <div className="py-12 text-center text-slate-400 space-y-2">
              <Loader2 className="w-8 h-8 mx-auto animate-spin text-orange-600" />
              <p className="text-xs font-bold">Cargando catálogo de beneficios...</p>
            </div>
          ) : activeTab === "CATALOG" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {rewards.map((reward) => {
                const canAfford = loggedClient && currentPoints >= reward.pointsCost;
                const isRedeeming = redeemingId === reward.id;

                return (
                  <div
                    key={reward.id}
                    className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-sm flex flex-col justify-between space-y-3 hover:border-orange-300 transition-all"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-1.5">
                        <Badge className="bg-amber-500 text-white font-black text-xs py-0.5 px-2.5 rounded-xl gap-1">
                          <Coins className="w-3.5 h-3.5" /> {reward.pointsCost} pts
                        </Badge>
                        {reward.badgeText && (
                          <Badge variant="outline" className="text-[10px] font-black uppercase text-orange-600 border-orange-200 bg-orange-50">
                            {reward.badgeText}
                          </Badge>
                        )}
                      </div>

                      <div>
                        <h4 className="font-black text-base text-slate-900 leading-tight">
                          {reward.name}
                        </h4>
                        {reward.description && (
                          <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                            {reward.description}
                          </p>
                        )}
                      </div>

                      {reward.product && (
                        <div className="p-2 bg-slate-50 border border-slate-100 rounded-xl text-[11px] font-bold text-slate-600 flex items-center justify-between">
                          <span className="truncate">{reward.product.name}</span>
                          <span className="font-black text-slate-900 ml-1">Gratis</span>
                        </div>
                      )}
                    </div>

                    <Button
                      onClick={() => handleRedeem(reward)}
                      disabled={isRedeeming}
                      className={`w-full h-10 rounded-xl font-black text-xs transition-all ${
                        !loggedClient
                          ? "bg-slate-900 hover:bg-slate-800 text-white"
                          : canAfford
                          ? "bg-orange-600 hover:bg-orange-700 text-white shadow-md shadow-orange-600/20"
                          : "bg-slate-100 hover:bg-slate-200 text-slate-400 border border-slate-200"
                      }`}
                    >
                      {isRedeeming ? (
                        <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                      ) : !loggedClient ? (
                        "Ingresar para Canjear"
                      ) : canAfford ? (
                        <span className="flex items-center gap-1">Canjear por {reward.pointsCost} Pts</span>
                      ) : (
                        <span className="flex items-center gap-1">
                          <Lock className="w-3.5 h-3.5" /> Te faltan {reward.pointsCost - currentPoints} pts
                        </span>
                      )}
                    </Button>
                  </div>
                );
              })}

              {rewards.length === 0 && (
                <div className="col-span-full py-12 text-center text-slate-400 space-y-2">
                  <Gift className="w-10 h-10 mx-auto text-slate-300" />
                  <p className="text-sm font-bold text-slate-600">Pronto sumaremos nuevos premios para canjear.</p>
                </div>
              )}
            </div>
          ) : (
            /* Pestaña Mis Cupones Disponibles */
            <div className="space-y-3">
              {redemptions.map((redemption) => (
                <div
                  key={redemption.id}
                  className="bg-white rounded-2xl border border-emerald-200/90 p-4 shadow-sm flex items-center justify-between gap-3 bg-gradient-to-r from-emerald-50/40 to-white"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge className="bg-emerald-600 text-white font-black text-[10px]">
                        CUPÓN ACTIVO
                      </Badge>
                      <span className="text-[11px] text-slate-400 font-medium">
                        Vence en 30 días
                      </span>
                    </div>
                    <h4 className="font-black text-sm text-slate-900 truncate">
                      {redemption.reward?.name || "Beneficio Canjeado"}
                    </h4>
                    <p className="text-xs text-slate-500">
                      Canjeado por {redemption.pointsSpent} pts. Listo para usar en el checkout.
                    </p>
                  </div>

                  <Button
                    size="sm"
                    onClick={onClose}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl shrink-0 h-9"
                  >
                    Usar al Pagar
                  </Button>
                </div>
              ))}

              {redemptions.length === 0 && (
                <div className="py-12 text-center text-slate-400 space-y-2">
                  <Ticket className="w-10 h-10 mx-auto text-slate-300" />
                  <p className="text-sm font-bold text-slate-600">No tenés cupones canjeados pendientes.</p>
                  <p className="text-xs text-slate-400">Canjeá tus puntos por cualquiera de los premios del catálogo.</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-white border-t border-slate-200 rounded-b-3xl flex justify-between items-center">
          <span className="text-xs text-slate-500 font-medium">
            💡 Cada compra suma puntos automáticamente a tu cuenta.
          </span>
          <Button size="sm" onClick={onClose} variant="ghost" className="font-bold text-xs">
            Cerrar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
