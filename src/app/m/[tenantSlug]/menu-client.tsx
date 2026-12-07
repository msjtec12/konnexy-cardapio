"use client";

import { useEffect, useMemo, useState } from "react";
import type { PublicCategoryDTO, PublicProductDTO } from "@/modules/catalog";
import type { LayoutMode } from "@/modules/tenancy";
import { formatCentsBRL, toCents } from "@/shared/domain/money";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/ui/card";
import { Input } from "@/shared/ui/form-controls";

interface CartItem {
  readonly lineKey: string;
  readonly productId: string;
  readonly productName: string;
  readonly unitPriceCents: number;
  readonly addonIds: string[];
  readonly addonNames: string[];
  readonly addonTotalCents: number;
  readonly quantity: number;
}

interface SubmittedOrderReceipt {
  readonly id: string;
  readonly totalCents: number;
  readonly status: string;
}

interface MenuClientProps {
  tenantSlug: string;
  tenantName: string;
  logoUrl: string | null;
  bannerUrl: string | null;
  layoutMode: LayoutMode;
  tableLabel: string | null;
  qrToken: string | null;
  hasOpenSession: boolean;
  categories: PublicCategoryDTO[];
}

export function MenuClient({
  tenantSlug,
  tenantName,
  logoUrl,
  bannerUrl,
  layoutMode,
  tableLabel,
  qrToken,
  hasOpenSession,
  categories,
}: MenuClientProps) {
  const storageKey = `konnexy_cart:${tenantSlug}:${qrToken ?? "public"}`;
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartHydrated, setCartHydrated] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [confirmationCode, setConfirmationCode] = useState("");
  const [selectedProduct, setSelectedProduct] =
    useState<PublicProductDTO | null>(null);
  const [selectedAddons, setSelectedAddons] = useState<Record<string, boolean>>(
    {},
  );
  const [customerNote, setCustomerNote] = useState("");
  const [lastOrder, setLastOrder] = useState<SubmittedOrderReceipt | null>(
    null,
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [isOnline, setIsOnline] = useState(true);

  const canTransact = Boolean(qrToken && sessionToken);

  // Persiste carrinho na sessão do navegador para evitar perda em recarregamentos
  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as CartItem[];
        if (Array.isArray(parsed)) {
          setCart(parsed);
        }
      }
    } catch {
      // Ignora erro de storage indisponível
    } finally {
      setCartHydrated(true);
    }
  }, [storageKey]);

  useEffect(() => {
    if (!cartHydrated) return;
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify(cart));
    } catch {
      // Ignora quota/storage indisponível
    }
  }, [cart, cartHydrated, storageKey]);

  // Monitora conexão com o servidor
  useEffect(() => {
    setIsOnline(navigator.onLine);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return categories;
    return categories
      .map((cat) => ({
        ...cat,
        products: cat.products.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            (p.description?.toLowerCase().includes(q) ?? false),
        ),
      }))
      .filter((cat) => cat.products.length > 0);
  }, [categories, searchQuery]);

  const cartTotalCents = useMemo(() => {
    return cart.reduce(
      (sum, item) =>
        sum + (item.unitPriceCents + item.addonTotalCents) * item.quantity,
      0,
    );
  }, [cart]);

  function openProduct(product: PublicProductDTO) {
    if (product.addonGroups.length === 0) {
      addToCart(product, []);
      return;
    }
    setSelectedAddons({});
    setSelectedProduct(product);
  }

  function addToCart(
    product: PublicProductDTO,
    chosenAddons: Array<{ id: string; name: string; priceCents: number }>,
  ) {
    const sortedIds = chosenAddons.map((a) => a.id).sort();
    const lineKey = `${product.id}:${sortedIds.join(",")}`;
    const addonTotalCents = chosenAddons.reduce(
      (sum, a) => sum + a.priceCents,
      0,
    );

    setCart((prev) => {
      const existing = prev.find((item) => item.lineKey === lineKey);
      if (existing) {
        return prev.map((item) =>
          item.lineKey === lineKey
            ? { ...item, quantity: item.quantity + 1 }
            : item,
        );
      }
      return [
        ...prev,
        {
          lineKey,
          productId: product.id,
          productName: product.name,
          unitPriceCents: product.priceCents,
          addonIds: sortedIds,
          addonNames: chosenAddons.map((a) => a.name),
          addonTotalCents,
          quantity: 1,
        },
      ];
    });
    setSelectedProduct(null);
    setStatusMessage(`${product.name} adicionado ao pedido.`);
  }

  function updateQuantity(lineKey: string, delta: number) {
    setCart((prev) =>
      prev
        .map((item) =>
          item.lineKey === lineKey
            ? { ...item, quantity: item.quantity + delta }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  }

  function confirmAddonSelection() {
    if (!selectedProduct) return;
    const chosen: Array<{ id: string; name: string; priceCents: number }> = [];
    for (const group of selectedProduct.addonGroups) {
      const groupChosen = group.addons.filter((a) => selectedAddons[a.id]);
      if (
        group.isRequired &&
        groupChosen.length < Math.max(1, group.minSelections)
      ) {
        setErrorMessage(
          `Selecione ao menos ${Math.max(1, group.minSelections)} opção em "${group.name}".`,
        );
        return;
      }
      if (groupChosen.length > group.maxSelections) {
        setErrorMessage(
          `Selecione no máximo ${group.maxSelections} opções em "${group.name}".`,
        );
        return;
      }
      chosen.push(...groupChosen);
    }
    setErrorMessage(null);
    addToCart(selectedProduct, chosen);
  }

  async function claimSession() {
    if (!qrToken) return;
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const response = await fetch("/api/v1/public/table-sessions/claim", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenantSlug,
          qrToken,
          confirmationCode: confirmationCode.trim(),
        }),
      });
      const data = (await response.json().catch(() => null)) as {
        sessionToken?: string;
        error?: { message?: string };
      } | null;
      if (!response.ok || !data?.sessionToken) {
        setErrorMessage(
          data?.error?.message ?? "Código de confirmação da mesa inválido.",
        );
        return;
      }
      setSessionToken(data.sessionToken);
      setConfirmationCode("");
      setStatusMessage(
        "Mesa autorizada! Você já pode fazer pedidos e chamar atendimento.",
      );
    } catch {
      setErrorMessage("Sem conexão com o servidor. Verifique sua internet.");
    } finally {
      setBusy(false);
    }
  }

  async function requestService(callType: "waiter" | "bill") {
    if (!qrToken || !sessionToken) {
      setErrorMessage(
        "A mesa precisa estar aberta e confirmada para solicitar atendimento.",
      );
      return;
    }
    setBusy(true);
    setErrorMessage(null);
    try {
      const response = await fetch("/api/v1/public/service-calls", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": `call-${crypto.randomUUID()}`,
        },
        body: JSON.stringify({ tenantSlug, qrToken, sessionToken, callType }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setErrorMessage(
          data?.error?.message ?? "Não foi possível chamar atendimento.",
        );
        return;
      }
      setStatusMessage(
        callType === "bill"
          ? "Solicitação da conta enviada para a equipe."
          : "Atendente chamado para sua mesa.",
      );
    } catch {
      setErrorMessage("Falha de conexão ao enviar chamado.");
    } finally {
      setBusy(false);
    }
  }

  async function submitOrder() {
    if (!qrToken || !sessionToken || cart.length === 0) return;
    setBusy(true);
    setErrorMessage(null);
    try {
      const response = await fetch("/api/v1/public/orders", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": `order-${crypto.randomUUID()}`,
        },
        body: JSON.stringify({
          tenantSlug,
          qrToken,
          sessionToken,
          customerNote: customerNote.trim() || null,
          items: cart.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            addonIds: item.addonIds,
          })),
        }),
      });

      const data = (await response.json().catch(() => null)) as {
        id?: string;
        totalCents?: number;
        status?: string;
        error?: { message?: string };
      } | null;

      if (!response.ok || !data?.id) {
        setErrorMessage(data?.error?.message ?? "Erro ao enviar pedido.");
        return;
      }

      setCart([]);
      setCustomerNote("");
      setCartOpen(false);
      setLastOrder({
        id: data.id,
        totalCents: data.totalCents ?? cartTotalCents,
        status: data.status ?? "pending_confirmation",
      });
      setStatusMessage(
        "Pedido enviado! Aguarde a confirmação de um funcionário na mesa.",
      );
    } catch {
      setErrorMessage("Sem conexão com o servidor. Seu carrinho foi preservado.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pb-32 pt-4">
      {bannerUrl ? (
        <div className="mb-4 overflow-hidden rounded-xl border border-slate-200">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={bannerUrl}
            alt={`Capa de ${tenantName}`}
            className="h-32 w-full object-cover sm:h-40"
            loading="eager"
          />
        </div>
      ) : null}

      <header className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-3">
          {logoUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={logoUrl}
              alt={`Logo ${tenantName}`}
              className="h-12 w-12 rounded-xl border border-slate-200 object-cover"
            />
          ) : null}
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold sm:text-2xl">{tenantName}</h1>
              <Badge variant={isOnline ? "success" : "warning"}>
                {isOnline ? "Online" : "Offline"}
              </Badge>
            </div>
            <p className="text-sm opacity-80">
              {tableLabel && canTransact
                ? `Atendimento aberto · ${tableLabel}`
                : tableLabel
                  ? `${tableLabel} — modo consulta`
                  : "Modo consulta do cardápio"}
            </p>
          </div>
        </div>
        {canTransact ? (
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={busy || !isOnline}
              onClick={() => requestService("waiter")}
            >
              Chamar Garçom
            </Button>
            <Button
              variant="secondary"
              disabled={busy || !isOnline}
              onClick={() => requestService("bill")}
            >
              Pedir Conta
            </Button>
          </div>
        ) : null}
      </header>

      <div className="sticky top-0 z-20 -mx-4 mb-4 space-y-2 border-b border-slate-200/80 bg-white/95 px-4 py-3 backdrop-blur-xs">
        <Input
          type="search"
          aria-label="Pesquisar no cardápio"
          placeholder="Buscar produto ou ingrediente..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        {categories.length > 1 ? (
          <nav
            aria-label="Navegação rápida por categorias"
            className="flex gap-2 overflow-x-auto pb-1"
          >
            {categories.map((cat) => (
              <a
                key={cat.id}
                href={`#cat-${cat.id}`}
                className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-900 hover:bg-slate-100"
              >
                {cat.name}
              </a>
            ))}
          </nav>
        ) : null}
      </div>

      <div aria-live="polite" className="mb-4 space-y-2">
        {!isOnline ? (
          <p
            role="alert"
            className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950"
          >
            Você está sem conexão. O cardápio e seu carrinho permanecem salvos;
            reconecte para enviar pedidos.
          </p>
        ) : null}

        {qrToken && hasOpenSession && !sessionToken ? (
          <div className="rounded-xl border border-slate-300 bg-white p-4 text-slate-950 shadow-xs">
            <p className="text-sm font-semibold">
              Desbloquear pedidos desta mesa
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Você pode consultar o cardápio livremente. Para enviar pedidos ou
              chamar atendimento, informe o código de 6 dígitos fornecido pelo
              atendente.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                aria-label="Código de confirmação da mesa"
                placeholder="000000"
                value={confirmationCode}
                onChange={(e) => setConfirmationCode(e.target.value)}
                className="min-h-11 w-36 rounded-lg border border-slate-300 px-3 font-mono text-base tracking-widest text-slate-950"
              />
              <Button
                disabled={
                  busy || !isOnline || confirmationCode.trim().length !== 6
                }
                onClick={claimSession}
              >
                Confirmar mesa
              </Button>
            </div>
          </div>
        ) : null}

        {lastOrder ? (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-emerald-950">
            <p className="text-sm font-semibold">
              Pedido #{lastOrder.id.slice(0, 8)} recebido!
            </p>
            <p className="text-xs">
              Total: {formatCentsBRL(toCents(lastOrder.totalCents))} · Status:
              Aguardando confirmação do funcionário.
            </p>
          </div>
        ) : null}

        {statusMessage ? (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-950">
            {statusMessage}
          </p>
        ) : null}
        {errorMessage ? (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-950"
          >
            {errorMessage}
          </p>
        ) : null}
      </div>

      <main id="conteudo-principal" className="space-y-8">
        {filteredCategories.length === 0 ? (
          <p className="rounded-lg border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
            Nenhum item encontrado para a busca atual.
          </p>
        ) : (
          filteredCategories.map((category) => (
            <section
              key={category.id}
              aria-labelledby={`cat-${category.id}`}
              className="scroll-mt-32 space-y-3"
            >
              <h2 id={`cat-${category.id}`} className="text-lg font-semibold">
                {category.name}
              </h2>
              <div className="grid gap-3">
                {category.products.map((product) =>
                  layoutMode === "compact" ? (
                    <div
                      key={product.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-slate-950"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">
                          {product.name}
                        </p>
                        {product.description ? (
                          <p className="line-clamp-1 text-xs text-slate-600">
                            {product.description}
                          </p>
                        ) : null}
                        <p className="mt-1 text-sm font-bold">
                          {formatCentsBRL(toCents(product.priceCents))}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        disabled={!canTransact || busy || !isOnline}
                        onClick={() => openProduct(product)}
                        style={{
                          backgroundColor: "var(--brand-primary)",
                          color: "var(--brand-primary-foreground)",
                        }}
                      >
                        {product.addonGroups.length > 0 ? "Opções" : "+ Add"}
                      </Button>
                    </div>
                  ) : (
                    <Card key={product.id} className="overflow-hidden">
                      <div className="flex flex-col sm:flex-row">
                        {product.imageUrl ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={product.imageUrl}
                            alt={product.name}
                            loading="lazy"
                            className="h-40 w-full object-cover sm:h-auto sm:w-36"
                          />
                        ) : null}
                        <div className="flex flex-1 flex-col justify-between">
                          <CardHeader className="pb-2">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <CardTitle>{product.name}</CardTitle>
                                {product.description ? (
                                  <CardDescription>
                                    {product.description}
                                  </CardDescription>
                                ) : null}
                              </div>
                              <Badge variant="secondary">
                                {formatCentsBRL(toCents(product.priceCents))}
                              </Badge>
                            </div>
                          </CardHeader>
                          <CardContent className="flex justify-end">
                            <Button
                              disabled={!canTransact || busy || !isOnline}
                              onClick={() => openProduct(product)}
                              style={{
                                backgroundColor: "var(--brand-primary)",
                                color: "var(--brand-primary-foreground)",
                              }}
                            >
                              {product.addonGroups.length > 0
                                ? "Escolher adicionais"
                                : "Adicionar"}
                            </Button>
                          </CardContent>
                        </div>
                      </div>
                    </Card>
                  ),
                )}
              </div>
            </section>
          ))
        )}
      </main>

      {selectedProduct ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-addons-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-4 sm:items-center"
        >
          <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-5 text-slate-950 shadow-lg">
            <h2 id="modal-addons-title" className="text-lg font-bold">
              {selectedProduct.name}
            </h2>
            <div className="mt-4 space-y-4">
              {selectedProduct.addonGroups.map((group) => (
                <fieldset key={group.id} className="space-y-2">
                  <legend className="text-sm font-semibold">
                    {group.name}{" "}
                    {group.isRequired ? "(Obrigatório)" : "(Opcional)"}
                  </legend>
                  {group.addons.map((addon) => (
                    <label
                      key={addon.id}
                      className="flex min-h-11 cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedAddons[addon.id])}
                          onChange={(e) =>
                            setSelectedAddons((prev) => ({
                              ...prev,
                              [addon.id]: e.target.checked,
                            }))
                          }
                        />
                        {addon.name}
                      </span>
                      <span className="font-medium">
                        + {formatCentsBRL(toCents(addon.priceCents))}
                      </span>
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setSelectedProduct(null)}
              >
                Cancelar
              </Button>
              <Button onClick={confirmAddonSelection}>
                Adicionar ao pedido
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {cart.length > 0 && canTransact ? (
        <aside
          aria-label="Resumo do pedido interno"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white p-4 text-slate-950 shadow-lg"
        >
          <div className="mx-auto max-w-2xl space-y-3">
            {cartOpen ? (
              <div className="max-h-60 space-y-2 overflow-y-auto border-b border-slate-200 pb-3">
                {cart.map((item) => (
                  <div
                    key={item.lineKey}
                    className="flex items-center justify-between gap-2 text-sm"
                  >
                    <div>
                      <p className="font-medium">{item.productName}</p>
                      {item.addonNames.length > 0 ? (
                        <p className="text-xs text-slate-600">
                          + {item.addonNames.join(", ")}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label={`Diminuir ${item.productName}`}
                        onClick={() => updateQuantity(item.lineKey, -1)}
                      >
                        −
                      </Button>
                      <span className="w-5 text-center font-medium">
                        {item.quantity}
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label={`Aumentar ${item.productName}`}
                        onClick={() => updateQuantity(item.lineKey, 1)}
                      >
                        +
                      </Button>
                    </div>
                  </div>
                ))}
                <Input
                  aria-label="Observação do pedido"
                  placeholder="Observação para a cozinha (opcional)"
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                />
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setCartOpen((prev) => !prev)}
                className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
              >
                <p className="text-sm font-semibold">
                  {cart.reduce((sum, i) => sum + i.quantity, 0)} item(ns) ·{" "}
                  {formatCentsBRL(toCents(cartTotalCents))}
                </p>
                <p className="text-xs text-slate-600">
                  {cartOpen ? "Ocultar detalhes" : "Revisar itens"} ·
                  Confirmação obrigatória pelo funcionário
                </p>
              </button>
              <Button disabled={busy || !isOnline} onClick={submitOrder}>
                {busy ? "Enviando..." : "Enviar pedido"}
              </Button>
            </div>
          </div>
        </aside>
      ) : null}
    </div>
  );
}
