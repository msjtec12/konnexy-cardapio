"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import type {
  MasterTenantSubscriptionDTO,
  SubscriptionStatus,
} from "@/modules/subscriptions";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/ui/card";
import { Input, Label } from "@/shared/ui/form-controls";

interface MasterConsoleProps {
  initialTenants: MasterTenantSubscriptionDTO[];
}

export function MasterConsole({ initialTenants }: MasterConsoleProps) {
  const [tenants, setTenants] = useState(initialTenants);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [ownerUserId, setOwnerUserId] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    const res = await fetch("/api/v1/master/tenants", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as {
        tenants: MasterTenantSubscriptionDTO[];
      };
      setTenants(data.tenants);
    }
  }

  async function handleProvision(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);
    setError(null);
    const res = await fetch("/api/v1/master/tenants", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, slug, ownerUserId }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setError(data?.error?.message ?? "Erro ao provisionar estabelecimento.");
      return;
    }
    setName("");
    setSlug("");
    setOwnerUserId("");
    setFeedback("Estabelecimento e assinatura provisionados com sucesso.");
    await refresh();
  }

  async function updateStatus(tenantId: string, status: SubscriptionStatus) {
    setFeedback(null);
    setError(null);
    const res = await fetch("/api/v1/master/tenants", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tenantId, status }),
    });
    if (!res.ok) {
      setError("Não foi possível atualizar status da assinatura.");
      return;
    }
    setFeedback(`Assinatura atualizada para '${status}'.`);
    await refresh();
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-950">
          Painel Master — Assinaturas e Estabelecimentos
        </h1>
        <p className="text-sm text-slate-600">
          Provisione tenants, controle planos e suspenda operações com
          auditoria.
        </p>
      </div>

      <div aria-live="polite" className="space-y-2">
        {feedback ? (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-950">
            {feedback}
          </p>
        ) : null}
        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-950"
          >
            {error}
          </p>
        ) : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Novo Estabelecimento</CardTitle>
          <CardDescription>
            Peça ao proprietário para entrar por e-mail e copiar o identificador exibido na tela de acesso. O cadastro vincula essa conta ao estabelecimento.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleProvision}
            className="grid gap-3 sm:grid-cols-4"
          >
            <div className="space-y-1">
              <Label htmlFor="tenant-name">Nome</Label>
              <Input
                id="tenant-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Cafeteria Central"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="tenant-slug">Slug</Label>
              <Input
                id="tenant-slug"
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="cafeteria-central"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="tenant-owner">ID da conta do proprietário</Label>
              <Input
                id="tenant-owner"
                required
                value={ownerUserId}
                onChange={(e) => setOwnerUserId(e.target.value)}
                placeholder="ID informado após o login"
              />
            </div>
            <div className="flex items-end">
              <Button type="submit" className="w-full">
                Provisionar
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <section aria-labelledby="master-tenants-list" className="space-y-3">
        <h2
          id="master-tenants-list"
          className="text-lg font-semibold text-slate-950"
        >
          Estabelecimentos Cadastrados ({tenants.length})
        </h2>
        <div className="grid gap-3">
          {tenants.map((tenant) => (
            <Card key={tenant.tenantId}>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>{tenant.name}</CardTitle>
                    <CardDescription>
                      /{tenant.slug} · Plano: {tenant.planCode} · Limites:{" "}
                      {tenant.maxTables} mesas / {tenant.maxProducts} produtos
                    </CardDescription>
                  </div>
                  <Badge
                    variant={
                      tenant.subscriptionStatus === "active" ||
                      tenant.subscriptionStatus === "trial"
                        ? "success"
                        : "warning"
                    }
                  >
                    {tenant.subscriptionStatus}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Link href={`/m/${encodeURIComponent(tenant.slug)}`} className="inline-flex min-h-9 items-center rounded-md border border-slate-300 px-3 text-sm font-medium">Ver cardápio público</Link>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => updateStatus(tenant.tenantId, "active")}
                >
                  Ativar
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => updateStatus(tenant.tenantId, "past_due")}
                >
                  Marcar Atraso
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => updateStatus(tenant.tenantId, "suspended")}
                >
                  Suspender
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
