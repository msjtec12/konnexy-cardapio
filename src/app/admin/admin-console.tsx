"use client";

import { useState, type FormEvent } from "react";
import type { DiningTableDTO } from "@/modules/tables";
import type { TenantThemeDTO } from "@/modules/tenancy";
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

interface AdminConsoleProps {
  initialTheme: TenantThemeDTO;
  initialTables: DiningTableDTO[];
}

export function AdminConsole({
  initialTheme,
  initialTables,
}: AdminConsoleProps) {
  const [theme, setTheme] = useState(initialTheme);
  const [tables, setTables] = useState(initialTables);
  const [categoryName, setCategoryName] = useState("");
  const [tableCode, setTableCode] = useState("");
  const [tableLabel, setTableLabel] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSaveTheme(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);
    setError(null);
    const res = await fetch("/api/v1/admin/theme", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(theme),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setError(data?.error?.message ?? "Falha ao atualizar tema.");
      return;
    }
    setFeedback("Personalização visual salva com contraste WCAG AA validado.");
  }

  async function handleCreateCategory(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);
    setError(null);
    const res = await fetch("/api/v1/admin/catalog/categories", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: categoryName }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setError(data?.error?.message ?? "Erro ao criar categoria.");
      return;
    }
    setCategoryName("");
    setFeedback("Categoria cadastrada com sucesso.");
  }

  async function handleCreateTable(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);
    setError(null);
    const res = await fetch("/api/v1/admin/tables", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: tableCode, label: tableLabel }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setError(data?.error?.message ?? "Erro ao criar mesa.");
      return;
    }
    const data = (await res.json()) as { table: DiningTableDTO };
    setTables((prev) => [...prev, data.table]);
    setTableCode("");
    setTableLabel("");
    setFeedback(`Mesa ${data.table.code} cadastrada com token QR individual.`);
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-950">
          Painel Administrativo do Estabelecimento
        </h1>
        <p className="text-sm text-slate-600">
          Gerencie catálogo, identidade visual acessível e mesas NFC/QR Code.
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

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Personalização Visual (WCAG AA)</CardTitle>
            <CardDescription>
              Cores validadas no servidor com contraste mínimo 4.5:1.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveTheme} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="primary-color">Cor Primária</Label>
                  <Input
                    id="primary-color"
                    value={theme.primaryColor}
                    onChange={(e) =>
                      setTheme({ ...theme, primaryColor: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="primary-fg">Texto sobre Primária</Label>
                  <Input
                    id="primary-fg"
                    value={theme.primaryForegroundColor}
                    onChange={(e) =>
                      setTheme({
                        ...theme,
                        primaryForegroundColor: e.target.value,
                      })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="surface-color">Fundo</Label>
                  <Input
                    id="surface-color"
                    value={theme.surfaceColor}
                    onChange={(e) =>
                      setTheme({ ...theme, surfaceColor: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="text-color">Texto Principal</Label>
                  <Input
                    id="text-color"
                    value={theme.textColor}
                    onChange={(e) =>
                      setTheme({ ...theme, textColor: e.target.value })
                    }
                  />
                </div>
              </div>
              <Button type="submit">Salvar Tema</Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Nova Categoria do Cardápio</CardTitle>
            <CardDescription>
              Organize cafés, lanches, pratos e sobremesas.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateCategory} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="cat-name">Nome da Categoria</Label>
                <Input
                  id="cat-name"
                  required
                  value={categoryName}
                  onChange={(e) => setCategoryName(e.target.value)}
                  placeholder="Ex.: Cafés Especiais"
                />
              </div>
              <Button type="submit">Cadastrar Categoria</Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Mesas e Identificação QR / NFC ({tables.length})</CardTitle>
          <CardDescription>
            Cada mesa possui token opaco único compatível com QR Code e Konnexy
            Tag.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            onSubmit={handleCreateTable}
            className="grid gap-3 sm:grid-cols-3"
          >
            <div className="space-y-1">
              <Label htmlFor="table-code">Código</Label>
              <Input
                id="table-code"
                required
                value={tableCode}
                onChange={(e) => setTableCode(e.target.value)}
                placeholder="M01"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="table-label">Descrição</Label>
              <Input
                id="table-label"
                required
                value={tableLabel}
                onChange={(e) => setTableLabel(e.target.value)}
                placeholder="Mesa 01 — Varanda"
              />
            </div>
            <div className="flex items-end">
              <Button type="submit" className="w-full">
                Adicionar Mesa
              </Button>
            </div>
          </form>

          <ul className="divide-y divide-slate-200 text-sm">
            {tables.map((table) => (
              <li
                key={table.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div>
                  <span className="font-semibold text-slate-950">
                    {table.label}
                  </span>{" "}
                  <span className="text-slate-600">({table.code})</span>
                </div>
                <Badge variant="secondary">Token: {table.qrToken.slice(0, 10)}…</Badge>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
