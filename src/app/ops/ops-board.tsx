"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { OperationalOrderDTO, OrderStatus } from "@/modules/orders";
import type { ServiceCallDTO } from "@/modules/service-calls";
import type { DiningTableDTO, TableSessionDTO } from "@/modules/tables";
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

interface HistoryOrderItem {
  readonly id: string;
  readonly tableCode: string;
  readonly tableLabel: string;
  readonly status: OrderStatus;
  readonly totalCents: number;
  readonly updatedAt: string;
}

interface OpsBoardProps {
  initialOrders: OperationalOrderDTO[];
  initialCalls: ServiceCallDTO[];
  initialTables: DiningTableDTO[];
  initialSessions: TableSessionDTO[];
  initialHistory: HistoryOrderItem[];
}

function formatWaitMinutes(isoDate: string, nowMs: number): string {
  const diffMin = Math.max(
    0,
    Math.floor((nowMs - new Date(isoDate).getTime()) / 60_000),
  );
  if (diffMin === 0) return "agora";
  return `há ${diffMin} min`;
}

function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {
    // Ignora bloqueio de áudio do navegador
  }
}

export function OpsBoard({
  initialOrders,
  initialCalls,
  initialTables,
  initialSessions,
  initialHistory,
}: OpsBoardProps) {
  const [orders, setOrders] = useState(initialOrders);
  const [calls, setCalls] = useState(initialCalls);
  const [sessions, setSessions] = useState(initialSessions);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [connectionState, setConnectionState] = useState<
    "connected" | "offline" | "reconnecting"
  >("connected");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const prevPendingRef = useRef(
    initialOrders.filter((o) => o.status === "pending_confirmation").length +
      initialCalls.filter((c) => c.status === "open").length,
  );

  const refreshAll = useCallback(async () => {
    if (!navigator.onLine) {
      setConnectionState("offline");
      return;
    }
    try {
      const [ordersRes, callsRes, sessionsRes] = await Promise.all([
        fetch("/api/v1/ops/orders", { cache: "no-store" }),
        fetch("/api/v1/ops/service-calls", { cache: "no-store" }),
        fetch("/api/v1/ops/table-sessions", { cache: "no-store" }),
      ]);

      if (!ordersRes.ok || !callsRes.ok || !sessionsRes.ok) {
        setConnectionState("reconnecting");
        return;
      }

      const ordersData = (await ordersRes.json()) as {
        orders: OperationalOrderDTO[];
      };
      const callsData = (await callsRes.json()) as { calls: ServiceCallDTO[] };
      const sessionsData = (await sessionsRes.json()) as {
        sessions: TableSessionDTO[];
      };

      const nextPending =
        ordersData.orders.filter((o) => o.status === "pending_confirmation")
          .length + callsData.calls.filter((c) => c.status === "open").length;

      if (soundEnabled && nextPending > prevPendingRef.current) {
        playNotificationChime();
      }
      prevPendingRef.current = nextPending;

      setOrders(ordersData.orders);
      setCalls(callsData.calls);
      setSessions(sessionsData.sessions);
      setNowMs(Date.now());
      setConnectionState("connected");
    } catch {
      setConnectionState("reconnecting");
    }
  }, [soundEnabled]);

  // Polling adaptativo: 5s aba visível, 20s aba em segundo plano, pausa offline e recupera ao reconectar
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;

    function schedule() {
      if (timer) clearInterval(timer);
      const intervalMs = document.hidden ? 20_000 : 5_000;
      timer = setInterval(() => {
        void refreshAll();
      }, intervalMs);
    }

    const onVisibility = () => {
      if (!document.hidden) void refreshAll();
      schedule();
    };
    const onOnline = () => {
      setConnectionState("reconnecting");
      void refreshAll();
    };
    const onOffline = () => setConnectionState("offline");

    schedule();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [refreshAll]);

  async function openSession(tableId: string) {
    setBusyId(tableId);
    setFeedback(null);
    try {
      const res = await fetch("/api/v1/ops/table-sessions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tableId, ttlMinutes: 180 }),
      });
      if (res.ok) {
        setFeedback("Sessão de atendimento aberta para a mesa.");
        await refreshAll();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function closeSession(sessionId: string) {
    setBusyId(sessionId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/ops/table-sessions/${sessionId}`, {
        method: "PATCH",
      });
      if (res.ok) {
        setFeedback("Sessão da mesa encerrada. Novos pedidos bloqueados.");
        await refreshAll();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function updateOrder(
    orderId: string,
    status: "confirmed" | "preparing" | "ready" | "delivered" | "cancelled",
  ) {
    setBusyId(orderId);
    setFeedback(null);
    try {
      const body =
        status === "cancelled"
          ? { status, cancellationReason: "Cancelado pela equipe no salão" }
          : { status };
      const res = await fetch(`/api/v1/ops/orders/${orderId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        setFeedback(`Pedido atualizado para '${status}'.`);
        await refreshAll();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function updateCall(
    callId: string,
    status: "acknowledged" | "resolved" | "cancelled",
  ) {
    setBusyId(callId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/ops/service-calls/${callId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        setFeedback(`Chamado atualizado para '${status}'.`);
        await refreshAll();
      }
    } finally {
      setBusyId(null);
    }
  }

  const pendingOrdersCount = orders.filter(
    (o) => o.status === "pending_confirmation",
  ).length;
  const openCallsCount = calls.filter((c) => c.status === "open").length;
  const freeTablesCount = Math.max(0, initialTables.length - sessions.length);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-950">
              Painel Operacional de Salão
            </h1>
            <Badge
              variant={
                connectionState === "connected" ? "success" : "warning"
              }
            >
              {connectionState === "connected"
                ? "Conectado"
                : connectionState === "offline"
                  ? "Offline"
                  : "Reconectando..."}
            </Badge>
          </div>
          <p className="text-sm text-slate-600">
            Atualização automática adaptativa · Confirme pedidos internos e
            atenda chamados.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => setSoundEnabled((prev) => !prev)}
          >
            Som: {soundEnabled ? "Ligado" : "Desligado"}
          </Button>
          <Button variant="outline" onClick={() => void refreshAll()}>
            Atualizar agora
          </Button>
        </div>
      </div>

      <section
        aria-label="Indicadores operacionais"
        className="grid grid-cols-2 gap-3 sm:grid-cols-4"
      >
        <Card>
          <CardHeader className="p-4">
            <CardDescription>Mesas abertas / livres</CardDescription>
            <CardTitle className="text-xl">
              {sessions.length} / {freeTablesCount}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className={pendingOrdersCount > 0 ? "border-amber-400 bg-amber-50/40" : ""}>
          <CardHeader className="p-4">
            <CardDescription>Aguardando confirmação</CardDescription>
            <CardTitle className="text-xl">{pendingOrdersCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card className={openCallsCount > 0 ? "border-amber-400 bg-amber-50/40" : ""}>
          <CardHeader className="p-4">
            <CardDescription>Chamados pendentes</CardDescription>
            <CardTitle className="text-xl">{openCallsCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="p-4">
            <CardDescription>Pedidos ativos totais</CardDescription>
            <CardTitle className="text-xl">{orders.length}</CardTitle>
          </CardHeader>
        </Card>
      </section>

      <div aria-live="polite">
        {feedback ? (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-950">
            {feedback}
          </p>
        ) : null}
      </div>

      <section aria-labelledby="ops-sessions-heading" className="space-y-3">
        <h2
          id="ops-sessions-heading"
          className="text-lg font-semibold text-slate-950"
        >
          Visão Geral das Mesas ({sessions.length} aberta(s) · {freeTablesCount}{" "}
          livre(s))
        </h2>
        {initialTables.length === 0 ? (
          <p className="text-sm text-slate-600">
            Cadastre mesas em /admin para controlar sessões de atendimento.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {initialTables.map((table) => {
              const activeSession = sessions.find(
                (s) => s.tableId === table.id,
              );
              return (
                <Card key={table.id}>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle>
                        {table.label} ({table.code})
                      </CardTitle>
                      <Badge variant={activeSession ? "success" : "secondary"}>
                        {activeSession ? "Aberta" : "Livre"}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {activeSession ? (
                      <>
                        <p className="rounded-md bg-slate-100 px-2.5 py-1.5 font-mono text-xs text-slate-900">
                          Código:{" "}
                          <strong>{activeSession.confirmationCode}</strong>
                        </p>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === activeSession.id}
                          onClick={() => closeSession(activeSession.id)}
                        >
                          Encerrar Mesa
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        disabled={busyId === table.id || !table.isActive}
                        onClick={() => openSession(table.id)}
                      >
                        Abrir Mesa
                      </Button>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <section aria-labelledby="ops-calls-heading" className="space-y-3">
        <h2
          id="ops-calls-heading"
          className="text-lg font-semibold text-slate-950"
        >
          Solicitações de Atendimento ({calls.length})
        </h2>
        {calls.length === 0 ? (
          <p className="text-sm text-slate-600">Nenhum chamado em aberto.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {calls.map((call) => (
              <Card
                key={call.id}
                className={
                  call.status === "open"
                    ? "border-amber-400 bg-amber-50/40"
                    : ""
                }
              >
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle>
                      {call.tableLabel} ({call.tableCode})
                    </CardTitle>
                    <Badge variant="warning">
                      {call.callType} ·{" "}
                      {formatWaitMinutes(call.createdAt, nowMs)}
                    </Badge>
                  </div>
                  <CardDescription>
                    Status: {call.status}
                    {call.note ? ` · ${call.note}` : ""}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex gap-2">
                  {call.status === "open" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === call.id}
                      onClick={() => updateCall(call.id, "acknowledged")}
                    >
                      Assumir
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    disabled={busyId === call.id}
                    onClick={() => updateCall(call.id, "resolved")}
                  >
                    Concluir
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="ops-orders-heading" className="space-y-3">
        <h2
          id="ops-orders-heading"
          className="text-lg font-semibold text-slate-950"
        >
          Pedidos Internos ({orders.length})
        </h2>
        {orders.length === 0 ? (
          <p className="text-sm text-slate-600">Nenhum pedido ativo na fila.</p>
        ) : (
          <div className="grid gap-4">
            {orders.map((order) => (
              <Card
                key={order.id}
                className={
                  order.status === "pending_confirmation"
                    ? "border-amber-400 bg-amber-50/30"
                    : ""
                }
              >
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle>
                      {order.tableLabel} ({order.tableCode}) ·{" "}
                      <span className="text-xs font-normal text-slate-600">
                        {formatWaitMinutes(order.createdAt, nowMs)}
                      </span>
                    </CardTitle>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          order.status === "pending_confirmation"
                            ? "warning"
                            : "success"
                        }
                      >
                        {order.status}
                      </Badge>
                      <Badge variant="secondary">
                        {formatCentsBRL(toCents(order.totalCents))}
                      </Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <ul className="space-y-1 text-sm text-slate-800">
                    {order.items.map((item) => (
                      <li key={item.id}>
                        <span className="font-medium">
                          {item.quantity}x {item.productName}
                        </span>
                        {item.addons.length > 0 ? (
                          <span className="text-slate-600">
                            {" "}
                            (+ {item.addons.map((a) => a.name).join(", ")})
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap gap-2">
                    {order.status === "pending_confirmation" ? (
                      <>
                        <Button
                          size="sm"
                          disabled={busyId === order.id}
                          onClick={() => updateOrder(order.id, "confirmed")}
                        >
                          Confirmar Pedido
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === order.id}
                          onClick={() => updateOrder(order.id, "cancelled")}
                        >
                          Recusar / Cancelar
                        </Button>
                      </>
                    ) : null}
                    {order.status === "confirmed" ? (
                      <Button
                        size="sm"
                        disabled={busyId === order.id}
                        onClick={() => updateOrder(order.id, "preparing")}
                      >
                        Iniciar Preparo
                      </Button>
                    ) : null}
                    {order.status === "preparing" ? (
                      <Button
                        size="sm"
                        disabled={busyId === order.id}
                        onClick={() => updateOrder(order.id, "ready")}
                      >
                        Marcar Pronto
                      </Button>
                    ) : null}
                    {order.status === "ready" ? (
                      <Button
                        size="sm"
                        disabled={busyId === order.id}
                        onClick={() => updateOrder(order.id, "delivered")}
                      >
                        Entregue na Mesa
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="ops-history-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2
            id="ops-history-heading"
            className="text-lg font-semibold text-slate-950"
          >
            Histórico Recente de Atendimento ({initialHistory.length})
          </h2>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowHistory((prev) => !prev)}
          >
            {showHistory ? "Ocultar" : "Mostrar histórico"}
          </Button>
        </div>
        {showHistory ? (
          <Card>
            <CardContent className="pt-4">
              {initialHistory.length === 0 ? (
                <p className="text-sm text-slate-600">
                  Nenhum pedido finalizado recentemente.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200 text-sm">
                  {initialHistory.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between py-2"
                    >
                      <span>
                        {item.tableLabel} ({item.tableCode}) ·{" "}
                        {formatCentsBRL(toCents(item.totalCents))}
                      </span>
                      <Badge
                        variant={
                          item.status === "delivered" ? "success" : "warning"
                        }
                      >
                        {item.status}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        ) : null}
      </section>
    </div>
  );
}
