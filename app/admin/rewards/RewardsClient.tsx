"use client";

import { useState } from "react";
import {
  Gift,
  PlusCircle,
  Trash2,
  Edit2,
  CheckCircle2,
  Sparkles,
  Percent,
  DollarSign,
  Package,
  UserCheck,
  Coins,
  Loader2,
  Power,
  PowerOff
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import {
  savePointReward,
  deletePointReward,
  togglePointReward,
  togglePointsCatalog,
  adminAssignRewardToClient,
  adminAdjustClientPoints
} from "@/app/actions/admin-rewards";

interface RewardsClientProps {
  initialRewards: any[];
  products: any[];
  isPointsCatalogActive: boolean;
  clients: any[];
}

export function RewardsClient({
  initialRewards,
  products,
  isPointsCatalogActive,
  clients: initialClients,
}: RewardsClientProps) {
  const [rewards, setRewards] = useState<any[]>(initialRewards);
  const [clients, setClients] = useState<any[]>(initialClients);
  const [isCatalogActive, setIsCatalogActive] = useState(isPointsCatalogActive);
  const [isUpdatingCatalog, setIsUpdatingCatalog] = useState(false);

  // Modal Crear / Editar Recompensa
  const [isRewardModalOpen, setIsRewardModalOpen] = useState(false);
  const [editingReward, setEditingReward] = useState<any | null>(null);
  const [isSavingReward, setIsSavingReward] = useState(false);

  // Formulario Recompensa
  const [formData, setFormData] = useState({
    id: "",
    name: "",
    description: "",
    pointsCost: 100,
    type: "PERCENT" as "PRODUCT" | "PERCENT" | "AMOUNT" | "COMBO" | "PROMO",
    value: 10,
    productId: "",
    badgeText: "",
    isActive: true,
    sequence: 1,
  });

  // Modal Asignar Premio a Cliente
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState("");
  const [selectedRewardId, setSelectedRewardId] = useState("");
  const [isAssigning, setIsAssigning] = useState(false);

  // Modal Ajustar Puntos Manual
  const [isPointsModalOpen, setIsPointsModalOpen] = useState(false);
  const [adjustClientId, setAdjustClientId] = useState("");
  const [pointsDelta, setPointsDelta] = useState(100);
  const [isAdjusting, setIsAdjusting] = useState(false);

  const handleToggleCatalog = async () => {
    setIsUpdatingCatalog(true);
    const nextState = !isCatalogActive;
    try {
      const res = await togglePointsCatalog(nextState);
      if (res.success) {
        setIsCatalogActive(nextState);
        toast.success(nextState ? "Catálogo de Canjes ACTIVADO en la PWA" : "Catálogo de Canjes DESACTIVADO en la PWA");
      } else {
        toast.error("Error", { description: res.error });
      }
    } finally {
      setIsUpdatingCatalog(false);
    }
  };

  const openCreateReward = () => {
    setEditingReward(null);
    setFormData({
      id: "",
      name: "",
      description: "",
      pointsCost: 100,
      type: "PERCENT",
      value: 10,
      productId: products[0]?.id || "",
      badgeText: "POPULAR",
      isActive: true,
      sequence: rewards.length + 1,
    });
    setIsRewardModalOpen(true);
  };

  const openEditReward = (reward: any) => {
    setEditingReward(reward);
    setFormData({
      id: reward.id,
      name: reward.name,
      description: reward.description || "",
      pointsCost: reward.pointsCost,
      type: reward.type,
      value: reward.value || 0,
      productId: reward.productId || "",
      badgeText: reward.badgeText || "",
      isActive: reward.isActive,
      sequence: reward.sequence || 1,
    });
    setIsRewardModalOpen(true);
  };

  const handleSaveReward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error("Ingresá un nombre para la recompensa");
      return;
    }
    if (formData.pointsCost < 1) {
      toast.error("El costo en puntos debe ser mayor a 0");
      return;
    }

    setIsSavingReward(true);
    try {
      const res = await savePointReward({
        ...formData,
        id: editingReward ? editingReward.id : undefined,
        value: formData.type === "PERCENT" || formData.type === "AMOUNT" ? Number(formData.value) : null,
        productId: formData.type === "PRODUCT" || formData.type === "COMBO" ? formData.productId || null : null,
        pointsCost: Number(formData.pointsCost),
        sequence: Number(formData.sequence) || 1,
      });

      if (res.success) {
        toast.success(editingReward ? "Recompensa actualizada" : "Recompensa creada con éxito");
        setIsRewardModalOpen(false);
        window.location.reload();
      } else {
        toast.error("Error al guardar", { description: res.error });
      }
    } finally {
      setIsSavingReward(false);
    }
  };

  const handleToggleRewardActive = async (id: string, current: boolean) => {
    const next = !current;
    setRewards((prev) => prev.map((r) => (r.id === id ? { ...r, isActive: next } : r)));
    const res = await togglePointReward(id, next);
    if (!res.success) {
      toast.error("No se pudo actualizar estado");
      setRewards((prev) => prev.map((r) => (r.id === id ? { ...r, isActive: current } : r)));
    }
  };

  const handleDeleteReward = async (id: string, name: string) => {
    if (!confirm(`¿Eliminar la recompensa "${name}"?`)) return;
    const res = await deletePointReward(id);
    if (res.success) {
      toast.success("Recompensa eliminada");
      setRewards((prev) => prev.filter((r) => r.id !== id));
    } else {
      toast.error("Error al eliminar", { description: res.error });
    }
  };

  // Asignar Premio a Cliente con Descuento de Puntos
  const handleAssignToClient = async () => {
    if (!selectedClientId || !selectedRewardId) {
      toast.error("Seleccioná un cliente y una recompensa");
      return;
    }

    const client = clients.find((c) => c.id === selectedClientId);
    const reward = rewards.find((r) => r.id === selectedRewardId);

    if (!client || !reward) return;

    if (client.points < reward.pointsCost) {
      toast.error(`Puntos insuficientes: el cliente tiene ${client.points} pts y la recompensa cuesta ${reward.pointsCost} pts.`);
      return;
    }

    setIsAssigning(true);
    try {
      const res = await adminAssignRewardToClient(selectedClientId, selectedRewardId);
      if (res.success) {
        toast.success(`¡Premio "${reward.name}" asignado con éxito!`, {
          description: `Se descontaron ${reward.pointsCost} puntos. Nuevo saldo: ${res.newPoints} pts.`,
        });
        setClients((prev) => prev.map((c) => (c.id === selectedClientId ? { ...c, points: res.newPoints } : c)));
        setIsAssignModalOpen(false);
        setSelectedRewardId("");
      } else {
        toast.error("Error al asignar premio", { description: res.error });
      }
    } finally {
      setIsAssigning(false);
    }
  };

  // Ajustar Puntos Manual
  const handleAdjustPoints = async () => {
    if (!adjustClientId) return;
    setIsAdjusting(true);
    try {
      const res = await adminAdjustClientPoints(adjustClientId, pointsDelta);
      if (res.success) {
        toast.success("Puntos actualizados", { description: `Nuevo saldo: ${res.points} pts.` });
        setClients((prev) => prev.map((c) => (c.id === adjustClientId ? { ...c, points: res.points } : c)));
        setIsPointsModalOpen(false);
      } else {
        toast.error("Error al ajustar puntos", { description: res.error });
      }
    } finally {
      setIsAdjusting(false);
    }
  };

  const selectedClient = clients.find((c) => c.id === selectedClientId);
  const selectedReward = rewards.find((r) => r.id === selectedRewardId);

  return (
    <div className="space-y-6">
      {/* Barra de Control Principal */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-5 rounded-3xl border border-slate-200 shadow-sm">
        <div className="space-y-1">
          <span className="text-xs font-black uppercase tracking-wider text-slate-500 block">
            Disponibilidad en Tienda (PWA)
          </span>
          <div className="flex items-center gap-3">
            <h3 className="text-xl font-black text-slate-900">Catálogo de Canjes Públicos</h3>
            <Badge className={isCatalogActive ? "bg-emerald-500 text-white font-bold" : "bg-red-500 text-white font-bold"}>
              {isCatalogActive ? "VISIBLE & ACTIVO" : "DESACTIVADO"}
            </Badge>
          </div>
          <p className="text-xs text-slate-500">
            Controla si los clientes ven el botón y la ventana de canjes por puntos en la tienda online.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            onClick={handleToggleCatalog}
            disabled={isUpdatingCatalog}
            variant="outline"
            className={`font-black text-xs h-10 px-4 rounded-xl border ${
              isCatalogActive
                ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                : "border-red-300 bg-red-50 text-red-700 hover:bg-red-100"
            }`}
          >
            {isUpdatingCatalog ? (
              <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
            ) : isCatalogActive ? (
              <Power className="w-4 h-4 mr-1.5 text-emerald-600" />
            ) : (
              <PowerOff className="w-4 h-4 mr-1.5 text-red-600" />
            )}
            {isCatalogActive ? "Pausar Catálogo PWA" : "Activar Catálogo PWA"}
          </Button>

          <Button
            onClick={() => {
              setSelectedClientId(clients[0]?.id || "");
              setIsAssignModalOpen(true);
            }}
            variant="outline"
            className="font-bold text-xs h-10 px-4 rounded-xl border-purple-300 bg-purple-50 text-purple-900 hover:bg-purple-100"
          >
            <UserCheck className="w-4 h-4 mr-1.5 text-purple-600" /> Canjear / Asignar a Cliente
          </Button>

          <Button
            onClick={openCreateReward}
            className="bg-orange-600 hover:bg-orange-700 font-black text-xs h-10 px-4 rounded-xl text-white shadow-md shadow-orange-600/20"
          >
            <PlusCircle className="w-4 h-4 mr-1.5" /> Nueva Recompensa
          </Button>
        </div>
      </div>

      {/* Grilla de Recompensas Configurada */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {rewards.map((reward) => (
          <Card
            key={reward.id}
            className={`rounded-3xl border transition-all hover:shadow-md ${
              reward.isActive ? "border-slate-200/90 bg-white" : "border-slate-200/50 bg-slate-50 opacity-70"
            }`}
          >
            <CardHeader className="p-5 pb-3">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge className="bg-amber-500 hover:bg-amber-600 text-white font-black text-xs py-0.5 px-2 rounded-lg gap-1">
                      <Coins className="w-3.5 h-3.5" /> {reward.pointsCost} Pts
                    </Badge>
                    {reward.badgeText && (
                      <Badge variant="outline" className="text-[10px] font-black uppercase text-orange-600 border-orange-200 bg-orange-50">
                        {reward.badgeText}
                      </Badge>
                    )}
                    <Badge variant="outline" className="text-[10px] font-bold text-slate-500">
                      {reward.type === "PERCENT"
                        ? `${reward.value}% OFF`
                        : reward.type === "AMOUNT"
                        ? `$${reward.value?.toLocaleString("es-AR")} OFF`
                        : reward.type === "PRODUCT"
                        ? "Producto Gratis"
                        : reward.type === "COMBO"
                        ? "Combo"
                        : "Promo"}
                    </Badge>
                  </div>
                  <CardTitle className="text-lg font-black text-slate-900 leading-tight pt-1">
                    {reward.name}
                  </CardTitle>
                </div>

                <Switch
                  checked={reward.isActive}
                  onCheckedChange={() => handleToggleRewardActive(reward.id, reward.isActive)}
                />
              </div>

              {reward.description && (
                <CardDescription className="text-xs text-slate-500 line-clamp-2 mt-1">
                  {reward.description}
                </CardDescription>
              )}
            </CardHeader>

            <CardContent className="p-5 pt-0 space-y-3">
              {/* Producto Asociado si corresponde */}
              {reward.product && (
                <div className="p-2.5 bg-slate-50 border border-slate-100 rounded-xl text-xs flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <Package className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="font-bold text-slate-700 truncate">{reward.product.name}</span>
                  </div>
                  <span className="font-black text-slate-900 text-xs">
                    ${reward.product.basePrice.toLocaleString("es-AR")}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs text-slate-400">
                <span>Canjeado {reward._count?.redemptions || 0} veces</span>
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => openEditReward(reward)}
                    className="h-8 w-8 p-0 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleDeleteReward(reward.id, reward.name)}
                    className="h-8 w-8 p-0 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-lg"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}

        {rewards.length === 0 && (
          <div className="col-span-full p-12 bg-white rounded-3xl border border-dashed border-slate-300 text-center space-y-3">
            <Gift className="w-10 h-10 text-slate-300 mx-auto" />
            <h4 className="text-base font-black text-slate-700">No hay recompensas configuradas</h4>
            <p className="text-xs text-slate-500">
              Creá productos de regalo, combos o cupones de descuento para que tus clientes canjeen con sus puntos.
            </p>
            <Button onClick={openCreateReward} className="bg-orange-600 text-white font-bold text-xs rounded-xl">
              <PlusCircle className="w-4 h-4 mr-1.5" /> Crear primera recompensa
            </Button>
          </div>
        )}
      </div>

      {/* MODAL CREAR / EDITAR RECOMPENSA */}
      <Dialog open={isRewardModalOpen} onOpenChange={setIsRewardModalOpen}>
        <DialogContent className="max-w-md rounded-3xl p-6 bg-white">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-slate-900 flex items-center gap-2">
              <Gift className="w-5 h-5 text-orange-600" />
              {editingReward ? "Editar Recompensa" : "Nueva Recompensa por Puntos"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Configurá el beneficio que obtendrán tus clientes al canjear sus puntos.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveReward} className="space-y-4 pt-2">
            <div>
              <Label className="text-xs font-bold text-slate-700">Nombre de la recompensa *</Label>
              <Input
                required
                placeholder="Ej. Papas Rústicas Gratis o 15% OFF"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="h-10 rounded-xl font-bold mt-1"
              />
            </div>

            <div>
              <Label className="text-xs font-bold text-slate-700">Descripción / Detalles</Label>
              <Textarea
                placeholder="Ej. Porción completa con cheddar y lluvia de bacon crocante."
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                className="rounded-xl text-xs mt-1 h-16"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-bold text-slate-700">Costo en Puntos (🪙) *</Label>
                <Input
                  type="number"
                  required
                  min={1}
                  max={50000}
                  value={formData.pointsCost}
                  onChange={(e) => setFormData({ ...formData, pointsCost: Number(e.target.value) })}
                  className="h-10 rounded-xl font-black text-amber-700 mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-bold text-slate-700">Badge Destacado</Label>
                <Input
                  placeholder="Ej. POPULAR, DUO, HOT"
                  value={formData.badgeText}
                  onChange={(e) => setFormData({ ...formData, badgeText: e.target.value })}
                  className="h-10 rounded-xl font-bold uppercase mt-1"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs font-bold text-slate-700">Tipo de Recompensa</Label>
              <Select
                value={formData.type}
                onValueChange={(val: any) => setFormData({ ...formData, type: val })}
              >
                <SelectTrigger className="h-10 rounded-xl font-bold mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PERCENT">Descuento Porcentual (% OFF en el pedido)</SelectItem>
                  <SelectItem value="AMOUNT">Descuento en Dinero ($ Fijo de descuento)</SelectItem>
                  <SelectItem value="PRODUCT">Producto de Regalo del Catálogo ($0)</SelectItem>
                  <SelectItem value="COMBO">Combo Especial de Regalo</SelectItem>
                  <SelectItem value="PROMO">Promoción / Beneficio Especial</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Campos condicionales según tipo */}
            {formData.type === "PERCENT" && (
              <div>
                <Label className="text-xs font-bold text-slate-700">Porcentaje de Descuento (%)</Label>
                <div className="relative mt-1">
                  <Input
                    type="number"
                    min={1}
                    max={100}
                    value={formData.value}
                    onChange={(e) => setFormData({ ...formData, value: Number(e.target.value) })}
                    className="h-10 rounded-xl font-black pr-8"
                  />
                  <Percent className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
                </div>
              </div>
            )}

            {formData.type === "AMOUNT" && (
              <div>
                <Label className="text-xs font-bold text-slate-700">Monto de Descuento ($ ARS)</Label>
                <div className="relative mt-1">
                  <Input
                    type="number"
                    min={100}
                    step={100}
                    value={formData.value}
                    onChange={(e) => setFormData({ ...formData, value: Number(e.target.value) })}
                    className="h-10 rounded-xl font-black pr-8"
                  />
                  <DollarSign className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
                </div>
              </div>
            )}

            {(formData.type === "PRODUCT" || formData.type === "COMBO") && (
              <div>
                <Label className="text-xs font-bold text-slate-700">Producto o Combo a Entregar Gratis</Label>
                <Select
                  value={formData.productId}
                  onValueChange={(val) => setFormData({ ...formData, productId: val ?? "" })}
                >
                  <SelectTrigger className="h-10 rounded-xl font-bold mt-1">
                    <SelectValue placeholder="Seleccionar producto..." />
                  </SelectTrigger>
                  <SelectContent>
                    {products.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} (${p.basePrice.toLocaleString("es-AR")})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <DialogFooter className="pt-3 gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsRewardModalOpen(false)}
                className="rounded-xl font-bold"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={isSavingReward}
                className="bg-orange-600 hover:bg-orange-700 text-white font-black rounded-xl"
              >
                {isSavingReward ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <CheckCircle2 className="w-4 h-4 mr-1.5" />}
                {editingReward ? "Guardar Cambios" : "Crear Recompensa"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL ASIGNAR PREMIO A CLIENTE DESDE ADMIN */}
      <Dialog open={isAssignModalOpen} onOpenChange={setIsAssignModalOpen}>
        <DialogContent className="max-w-md rounded-3xl p-6 bg-white">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-slate-900 flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-purple-600" />
              Canjear / Asignar Premio a Cliente
            </DialogTitle>
            <DialogDescription className="text-xs">
              Seleccioná un cliente y la recompensa a otorgar. El sistema descontará automáticamente los puntos correspondientes y le dejará el cupón disponible para su próximo pedido.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div>
              <Label className="text-xs font-bold text-slate-700">1. Seleccionar Cliente</Label>
              <Select value={selectedClientId} onValueChange={(val) => setSelectedClientId(val ?? "")}>
                <SelectTrigger className="h-11 rounded-xl font-bold mt-1">
                  <SelectValue placeholder="Elegir cliente..." />
                </SelectTrigger>
                <SelectContent>
                  {clients.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name || "Sin nombre"} ({c.phone}) — 🪙 {c.points} pts
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {selectedClient && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1">
                <div className="flex justify-between font-bold">
                  <span className="text-slate-500">Saldo actual del cliente:</span>
                  <span className="text-amber-700 font-black text-sm">🪙 {selectedClient.points} Puntos</span>
                </div>
              </div>
            )}

            <div>
              <Label className="text-xs font-bold text-slate-700">2. Seleccionar Recompensa a Canjear</Label>
              <Select value={selectedRewardId} onValueChange={(val) => setSelectedRewardId(val ?? "")}>
                <SelectTrigger className="h-11 rounded-xl font-bold mt-1">
                  <SelectValue placeholder="Elegir recompensa..." />
                </SelectTrigger>
                <SelectContent>
                  {rewards.filter((r) => r.isActive).map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name} — Cuesta 🪙 {r.pointsCost} pts
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {selectedReward && selectedClient && (
              <div className="p-3 bg-purple-50 border border-purple-200 rounded-xl text-xs space-y-1.5">
                <div className="flex justify-between font-bold text-purple-900">
                  <span>Costo de la recompensa:</span>
                  <span>- {selectedReward.pointsCost} pts</span>
                </div>
                <div className="flex justify-between font-black text-sm pt-1 border-t border-purple-200">
                  <span>Saldo restante tras canje:</span>
                  <span className={selectedClient.points >= selectedReward.pointsCost ? "text-emerald-700" : "text-red-600"}>
                    {selectedClient.points - selectedReward.pointsCost} pts
                  </span>
                </div>
                {selectedClient.points < selectedReward.pointsCost && (
                  <p className="text-[11px] font-bold text-red-600 pt-1">
                    ⚠️ El cliente no tiene suficientes puntos para este canje.
                  </p>
                )}
              </div>
            )}

            <DialogFooter className="pt-3 gap-2">
              <Button
                variant="outline"
                onClick={() => setIsAssignModalOpen(false)}
                className="rounded-xl font-bold"
              >
                Cancelar
              </Button>
              <Button
                disabled={
                  isAssigning ||
                  !selectedClientId ||
                  !selectedRewardId ||
                  (selectedClient && selectedReward && selectedClient.points < selectedReward.pointsCost)
                }
                onClick={handleAssignToClient}
                className="bg-purple-600 hover:bg-purple-700 text-white font-black rounded-xl"
              >
                {isAssigning ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <CheckCircle2 className="w-4 h-4 mr-1.5" />}
                Confirmar y Descontar Puntos
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
