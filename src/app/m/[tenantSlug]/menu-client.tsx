"use client";

import { useMemo, useState } from "react";
import type { PublicCategoryDTO, PublicProductDTO } from "@/modules/catalog";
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

interface MenuClientProps {
  tenantSlug: string;
  tenantName: string;
  tableLabel: string | null;
  qrToken: string | null;
  hasOpenSession: boolean;
  categories: PublicCategoryDTO[];
}

export function MenuClient({
  tenantSlug,
  tenantName,
  tableLabel,
  qrToken,
  hasOpenSession,
  categories,
}: MenuClientProps) {
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [confirmationCode, setConfirmationCode] = useState("");
  const canTransact = Boolean(qrToken && sessionToken);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedProduct, setSelectedProduct] =
    useState<PublicProductDTO | null>(null);
  const [selectedAddons, setSelectedAddons] = useState<Record<string, boolean>>(
    {},
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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

  function confirmAddonSelection() {
    if (!selectedProduct) return;
    const chosen: Array<{ id: string; name: string; priceCents: number }> = [];
    for (const group of selectedProduct.addonGroups) {
      const groupChosen = group.addons.filter((a) => selectedAddons[a.id]);
      if (
        group.isRequired &&
        groupChosen.length < Math.max(1, group.minSelections)
      ) {
        setErrorMessage(`Selecione ao menos ${Math.max(1, group.minSelections)} opção em "${group.name}".`);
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
      setStatusMessage("Mesa autorizada! Você já pode fazer pedidos e chamar atendimento.");
    } finally {
      setBusy(false);
    }
  }

  async function requestService(callType: "waiter" | "bill") {
    if (!qrToken || !sessionToken) {
      setErrorMessage(
        "A mesa precisa estar aberta por um funcionário para solicitar atendimento.",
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
        setErrorMessage(data?.error?.message ?? "Não foi possível chamar atendimento.");
        return;
      }
      setStatusMessage(
        callType === "bill"
          ? "Solicitação da conta enviada para a equipe."
          : "Atendente chamado para sua mesa.",
      );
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
          items: cart.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            addonIds: item.addonIds,
          })),
        }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setErrorMessage(data?.error?.message ?? "Erro ao enviar pedido.");
        return;
      }

      setCart([]);
      setStatusMessage(
        "Pedido enviado! Aguarde a confirmação de um funcionário na mesa.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pb-28 pt-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold">{tenantName}</h1>
          <p className="text-sm opacity-80">
            {tableLabel && canTransact
              ? `Atendimento interno aberto · ${tableLabel}`
              : tableLabel
                ? `${tableLabel} — modo consulta (peça a um atendente para abrir a mesa)`
                : "Modo consulta do cardápio (escaneie a mesa aberta para pedir)"}
          </p>
        </div>
        {canTransact ? (
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => requestService("waiter")}
            >
              Chamar Garçom
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => requestService("bill")}
            >
              Pedir Conta
            </Button>
          </div>
        ) : null}
      </header>

      <div aria-live="polite" className="mb-4 space-y-2">
        {qrToken && hasOpenSession && !sessionToken ? (
          <div className="rounded-xl border border-slate-300 bg-white p-4 text-slate-950 shadow-xs">
            <p className="text-sm font-semibold">
              Desbloquear pedidos desta mesa
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Informe o código de 6 dígitos fornecido pelo atendente ao abrir a
              mesa.
            </p>
            <div className="mt-3 flex gap-2">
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
                disabled={busy || confirmationCode.trim().length !== 6}
                onClick={claimSession}
              >
                Confirmar mesa
              </Button>
            </div>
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
        {categories.length === 0 ? (
          <p className="text-sm opacity-80">
            Nenhum item disponível no cardápio no momento.
          </p>
        ) : (
          categories.map((category) => (
            <section
              key={category.id}
              aria-labelledby={`cat-${category.id}`}
              className="space-y-3"
            >
              <h2 id={`cat-${category.id}`} className="text-lg font-semibold">
                {category.name}
              </h2>
              <div className="grid gap-3">
                {category.products.map((product) => (
                  <Card key={product.id}>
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
                        disabled={!canTransact || busy}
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
                  </Card>
                ))}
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
          <div className="w-full max-w-md rounded-xl bg-white p-5 text-slate-950 shadow-lg">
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
          className="fixed inset-x-0 bottom-0 border-t border-slate-200 bg-white p-4 shadow-lg"
        >
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-slate-950">
                {cart.reduce((sum, i) => sum + i.quantity, 0)} item(ns) ·{" "}
                {formatCentsBRL(toCents(cartTotalCents))}
              </p>
              <p className="text-xs text-slate-600">
                Confirmação obrigatória pelo funcionário
              </p>
            </div>
            <Button disabled={busy} onClick={submitOrder}>
              {busy ? "Enviando..." : "Enviar pedido"}
            </Button>
          </div>
        </aside>
      ) : null}
    </div>
  );
}
