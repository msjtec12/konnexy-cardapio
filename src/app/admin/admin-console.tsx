"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import type { AdminCatalogDTO } from "@/modules/catalog";
import type { DiningTableWithTagsDTO } from "@/modules/tables";
import type {
  OnboardingStateDTO,
  TeamMemberDTO,
  TenantThemeDTO,
} from "@/modules/tenancy";
import { formatCentsBRL, toCents } from "@/shared/domain/money";
import type { TenantRole } from "@/shared/security/tenant-context";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/ui/card";
import { Input, Label, Textarea } from "@/shared/ui/form-controls";

type AdminTab =
  | "onboarding"
  | "products"
  | "categories"
  | "addons"
  | "tables"
  | "team"
  | "theme";

const ONBOARDING_STEPS = [
  { step: 1, title: "1. Dados do estabelecimento", target: "onboarding" as const },
  { step: 2, title: "2. Identidade visual", target: "theme" as const },
  { step: 3, title: "3. Categorias", target: "categories" as const },
  { step: 4, title: "4. Produtos", target: "products" as const },
  { step: 5, title: "5. Mesas e QR Code", target: "tables" as const },
  { step: 6, title: "6. Funcionários", target: "team" as const },
  { step: 7, title: "7. Prévia e publicação", target: "theme" as const },
];

interface AdminConsoleProps {
  initialTheme: TenantThemeDTO;
  initialTables: DiningTableWithTagsDTO[];
  initialCatalog: AdminCatalogDTO;
  initialTeam: TeamMemberDTO[];
  initialOnboarding: OnboardingStateDTO;
  currentUserRole: TenantRole;
}

export function AdminConsole({
  initialTheme,
  initialTables,
  initialCatalog,
  initialTeam,
  initialOnboarding,
  currentUserRole,
}: AdminConsoleProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>(
    initialOnboarding.onboardingCompletedAt ? "products" : "onboarding",
  );
  const [theme, setTheme] = useState(initialTheme);
  const [tables, setTables] = useState(initialTables);
  const [catalog, setCatalog] = useState(initialCatalog);
  const [team, setTeam] = useState(initialTeam);
  const [onboarding, setOnboarding] = useState(initialOnboarding);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Filters for products
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategoryId, setFilterCategoryId] = useState("all");
  const [showArchived, setShowArchived] = useState(false);

  // New category
  const [categoryName, setCategoryName] = useState("");
  const [categoryOrder, setCategoryOrder] = useState("0");

  // New product
  const [prodName, setProdName] = useState("");
  const [prodDesc, setProdDesc] = useState("");
  const [prodCategoryId, setProdCategoryId] = useState(
    initialCatalog.categories[0]?.id ?? "",
  );
  const [prodPriceReais, setProdPriceReais] = useState("15.00");
  const [prodImageUrl, setProdImageUrl] = useState("");

  // New addon group
  const [addonGroupName, setAddonGroupName] = useState("");
  const [addonRequired, setAddonRequired] = useState(false);
  const [addonMin, setAddonMin] = useState("0");
  const [addonMax, setAddonMax] = useState("2");
  const [addonOptionName, setAddonOptionName] = useState("");
  const [addonOptionPrice, setAddonOptionPrice] = useState("3.00");

  // New table
  const [tableCode, setTableCode] = useState("");
  const [tableLabel, setTableLabel] = useState("");

  // Team invite
  const [inviteUserId, setInviteUserId] = useState("");
  const [inviteRole, setInviteRole] = useState<TenantRole>("staff");

  // Onboarding establishment name
  const [storeName, setStoreName] = useState(initialOnboarding.name);

  function notify(msg: string) {
    setError(null);
    setFeedback(msg);
  }

  function notifyError(msg: string) {
    setFeedback(null);
    setError(msg);
  }

  async function refreshCatalog() {
    const res = await fetch("/api/v1/admin/catalog", { cache: "no-store" });
    if (res.ok) {
      setCatalog((await res.json()) as AdminCatalogDTO);
    }
  }

  async function refreshTeam() {
    const res = await fetch("/api/v1/admin/team", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { members: TeamMemberDTO[] };
      setTeam(data.members);
    }
  }

  async function handleSaveOnboarding(step: number, completed = false) {
    const res = await fetch("/api/v1/admin/onboarding", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: storeName,
        onboardingStep: step,
        ...(completed ? { completed: true } : {}),
      }),
    });
    if (!res.ok) {
      notifyError("Não foi possível salvar o progresso do onboarding.");
      return;
    }
    const data = (await res.json()) as { onboarding: OnboardingStateDTO };
    setOnboarding(data.onboarding);
    notify(
      completed
        ? "Onboarding concluído! Seu cardápio está pronto para publicação."
        : `Progresso salvo na etapa ${step} de 7.`,
    );
  }

  async function handleCreateCategory(event: FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/v1/admin/catalog/categories", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: categoryName,
        sortOrder: Number(categoryOrder) || 0,
      }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      notifyError(data?.error?.message ?? "Erro ao criar categoria.");
      return;
    }
    setCategoryName("");
    await refreshCatalog();
    notify("Categoria cadastrada.");
  }

  async function handleToggleCategory(
    id: string,
    patch: { isActive?: boolean; isArchived?: boolean },
  ) {
    const res = await fetch(`/api/v1/admin/catalog/categories/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      notifyError(data?.error?.message ?? "Não foi possível atualizar categoria.");
      return;
    }
    await refreshCatalog();
    notify("Categoria atualizada.");
  }

  async function handleCreateProduct(event: FormEvent) {
    event.preventDefault();
    const priceCents = Math.round(
      Number(prodPriceReais.replace(",", ".")) * 100,
    );
    const res = await fetch("/api/v1/admin/catalog/products", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        categoryId: prodCategoryId || catalog.categories[0]?.id,
        name: prodName,
        description: prodDesc || null,
        imageUrl: prodImageUrl || null,
        priceCents,
      }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      notifyError(data?.error?.message ?? "Erro ao cadastrar produto.");
      return;
    }
    setProdName("");
    setProdDesc("");
    setProdImageUrl("");
    await refreshCatalog();
    notify("Produto cadastrado em centavos.");
  }

  async function handlePatchProduct(
    id: string,
    patch: {
      isAvailable?: boolean;
      isArchived?: boolean;
      priceCents?: number;
      sortOrder?: number;
    },
  ) {
    const res = await fetch(`/api/v1/admin/catalog/products/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      notifyError("Falha ao atualizar produto.");
      return;
    }
    await refreshCatalog();
    notify("Produto atualizado.");
  }

  async function handleDuplicateProduct(id: string) {
    const res = await fetch(`/api/v1/admin/catalog/products/${id}/duplicate`, {
      method: "POST",
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      notifyError(data?.error?.message ?? "Erro ao duplicar produto.");
      return;
    }
    await refreshCatalog();
    notify("Produto duplicado (inativo para revisão).");
  }

  async function handleCreateAddonGroup(event: FormEvent) {
    event.preventDefault();
    const optionCents = Math.round(
      Number(addonOptionPrice.replace(",", ".")) * 100,
    );
    const res = await fetch("/api/v1/admin/catalog/addon-groups", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: addonGroupName,
        isRequired: addonRequired,
        minSelections: addonRequired ? Math.max(1, Number(addonMin) || 1) : Number(addonMin) || 0,
        maxSelections: Math.max(1, Number(addonMax) || 1),
        addons: [{ name: addonOptionName, priceCents: optionCents }],
      }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      notifyError(data?.error?.message ?? "Erro ao criar grupo de adicionais.");
      return;
    }
    setAddonGroupName("");
    setAddonOptionName("");
    await refreshCatalog();
    notify("Grupo de adicionais criado.");
  }

  async function handleCreateTable(event: FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/v1/admin/tables", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: tableCode, label: tableLabel }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      notifyError(data?.error?.message ?? "Erro ao criar mesa.");
      return;
    }
    const data = (await res.json()) as { table: DiningTableWithTagsDTO };
    setTables((prev) => [...prev, { ...data.table, tagBindings: [] }]);
    setTableCode("");
    setTableLabel("");
    notify(`Mesa ${data.table.code} cadastrada com QR Code pronto.`);
  }

  async function handleInviteMember(event: FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/v1/admin/team", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: inviteUserId, role: inviteRole }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      notifyError(data?.error?.message ?? "Erro ao vincular funcionário.");
      return;
    }
    setInviteUserId("");
    await refreshTeam();
    notify("Funcionário vinculado com auditoria.");
  }

  async function handleUpdateMember(
    id: string,
    patch: { role?: TenantRole; isActive?: boolean },
  ) {
    const res = await fetch(`/api/v1/admin/team/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      notifyError(data?.error?.message ?? "Não foi possível alterar permissão.");
      return;
    }
    await refreshTeam();
    notify("Permissão atualizada com sucesso.");
  }

  async function handleSaveTheme(event: FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/v1/admin/theme", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(theme),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      notifyError(data?.error?.message ?? "Falha ao atualizar tema.");
      return;
    }
    notify("Personalização visual salva com contraste WCAG AA validado.");
  }

  const filteredProducts = useMemo(() => {
    return catalog.products.filter((p) => {
      if (!showArchived && p.isArchived) return false;
      if (filterCategoryId !== "all" && p.categoryId !== filterCategoryId)
        return false;
      if (
        searchQuery.trim() &&
        !p.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [catalog.products, filterCategoryId, searchQuery, showArchived]);

  const tabs: Array<{ id: AdminTab; label: string }> = [
    { id: "onboarding", label: "Onboarding" },
    { id: "products", label: `Produtos (${catalog.products.filter((p) => !p.isArchived).length})` },
    { id: "categories", label: `Categorias (${catalog.categories.filter((c) => !c.isArchived).length})` },
    { id: "addons", label: `Adicionais (${catalog.addonGroups.length})` },
    { id: "tables", label: `Mesas & QR (${tables.length})` },
    { id: "team", label: `Equipe (${team.filter((m) => m.isActive).length})` },
    { id: "theme", label: "Personalização" },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">
            Painel Administrativo — {onboarding.name}
          </h1>
          <p className="text-sm text-slate-600">
            Cardápio público: <code>/m/{onboarding.slug}</code> · Papel:{" "}
            <Badge variant="secondary">{currentUserRole}</Badge>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/m/${encodeURIComponent(onboarding.slug)}`}
            className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-900 hover:bg-slate-100"
          >
            Ver Cardápio
          </Link>
          <Link
            href="/ops"
            className="inline-flex min-h-11 items-center rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800"
          >
            Painel Salão (/ops)
          </Link>
        </div>
      </header>

      <nav
        aria-label="Seções administrativas"
        className="flex flex-wrap gap-2"
        role="tablist"
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-11 rounded-lg px-3.5 text-sm font-medium transition-colors ${
              activeTab === tab.id
                ? "bg-slate-900 text-white"
                : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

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

      {activeTab === "onboarding" ? (
        <Card>
          <CardHeader>
            <CardTitle>Assistente de Configuração Inicial (7 Etapas)</CardTitle>
            <CardDescription>
              Etapa atual salva: {onboarding.onboardingStep}/7
              {onboarding.onboardingCompletedAt ? " · Concluído" : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="max-w-md space-y-1.5">
              <Label htmlFor="onboarding-store-name">
                1. Nome do estabelecimento
              </Label>
              <div className="flex gap-2">
                <Input
                  id="onboarding-store-name"
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                />
                <Button onClick={() => handleSaveOnboarding(1)}>Salvar</Button>
              </div>
            </div>
            <ol className="grid gap-2 sm:grid-cols-2">
              {ONBOARDING_STEPS.map((item) => (
                <li
                  key={item.step}
                  className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-sm"
                >
                  <span className="font-medium text-slate-900">
                    {item.title}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        void handleSaveOnboarding(item.step);
                        setActiveTab(item.target);
                      }}
                    >
                      Abrir
                    </Button>
                  </div>
                </li>
              ))}
            </ol>
            <Button onClick={() => handleSaveOnboarding(7, true)}>
              Concluir Onboarding e Publicar Cardápio
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {activeTab === "products" ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Cadastrar Produto</CardTitle>
              <CardDescription>
                Preços convertidos e armazenados exclusivamente em centavos.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleCreateProduct}
                className="grid gap-3 sm:grid-cols-2"
              >
                <div className="space-y-1">
                  <Label htmlFor="prod-name">Nome do Produto</Label>
                  <Input
                    id="prod-name"
                    required
                    value={prodName}
                    onChange={(e) => setProdName(e.target.value)}
                    placeholder="Cappuccino Cremoso"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="prod-cat">Categoria</Label>
                  <select
                    id="prod-cat"
                    value={prodCategoryId}
                    onChange={(e) => setProdCategoryId(e.target.value)}
                    className="flex min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-950"
                  >
                    {catalog.categories
                      .filter((c) => !c.isArchived)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="prod-price">Preço (R$)</Label>
                  <Input
                    id="prod-price"
                    required
                    value={prodPriceReais}
                    onChange={(e) => setProdPriceReais(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="prod-img">URL da Foto (HTTPS opcional)</Label>
                  <Input
                    id="prod-img"
                    value={prodImageUrl}
                    onChange={(e) => setProdImageUrl(e.target.value)}
                    placeholder="https://..."
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="prod-desc">Descrição</Label>
                  <Textarea
                    id="prod-desc"
                    value={prodDesc}
                    onChange={(e) => setProdDesc(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit">Cadastrar Produto</Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Catálogo de Produtos</CardTitle>
              <CardDescription>
                Pesquise, altere disponibilidade, duplique ou arquive sem perder
                histórico de pedidos.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-3">
                <Input
                  aria-label="Pesquisar produtos"
                  placeholder="Buscar produto..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="max-w-xs"
                />
                <select
                  aria-label="Filtrar por categoria"
                  value={filterCategoryId}
                  onChange={(e) => setFilterCategoryId(e.target.value)}
                  className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="all">Todas as categorias</option>
                  {catalog.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={showArchived}
                    onChange={(e) => setShowArchived(e.target.checked)}
                  />
                  Mostrar arquivados
                </label>
              </div>

              <ul className="divide-y divide-slate-200">
                {filteredProducts.map((p) => (
                  <li
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-slate-950">
                        {p.name}{" "}
                        <Badge
                          variant={
                            p.isArchived
                              ? "warning"
                              : p.isAvailable
                                ? "success"
                                : "secondary"
                          }
                        >
                          {p.isArchived
                            ? "Arquivado"
                            : p.isAvailable
                              ? "Disponível"
                              : "Pausado"}
                        </Badge>
                      </p>
                      <p className="text-slate-600">
                        {formatCentsBRL(toCents(p.priceCents))} · Ordem{" "}
                        {p.sortOrder}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          handlePatchProduct(p.id, {
                            isAvailable: !p.isAvailable,
                          })
                        }
                      >
                        {p.isAvailable ? "Desativar" : "Ativar"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleDuplicateProduct(p.id)}
                      >
                        Duplicar
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          handlePatchProduct(p.id, {
                            isArchived: !p.isArchived,
                          })
                        }
                      >
                        {p.isArchived ? "Restaurar" : "Arquivar"}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {activeTab === "categories" ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Nova Categoria</CardTitle>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleCreateCategory}
                className="grid gap-3 sm:grid-cols-3"
              >
                <div className="space-y-1">
                  <Label htmlFor="cat-name">Nome</Label>
                  <Input
                    id="cat-name"
                    required
                    value={categoryName}
                    onChange={(e) => setCategoryName(e.target.value)}
                    placeholder="Cafés Especiais"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="cat-order">Ordem</Label>
                  <Input
                    id="cat-order"
                    type="number"
                    value={categoryOrder}
                    onChange={(e) => setCategoryOrder(e.target.value)}
                  />
                </div>
                <div className="flex items-end">
                  <Button type="submit" className="w-full">
                    Cadastrar Categoria
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Categorias Cadastradas</CardTitle>
              <CardDescription>
                Arquivamento bloqueado automaticamente se houver produtos ativos
                vinculados.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="divide-y divide-slate-200 text-sm">
                {catalog.categories.map((cat) => (
                  <li
                    key={cat.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3"
                  >
                    <div>
                      <span className="font-semibold text-slate-950">
                        {cat.name}
                      </span>{" "}
                      <span className="text-slate-600">
                        ({cat.activeProductCount} produto(s) ativo(s))
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          handleToggleCategory(cat.id, {
                            isActive: !cat.isActive,
                          })
                        }
                      >
                        {cat.isActive ? "Desativar" : "Ativar"}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          handleToggleCategory(cat.id, {
                            isArchived: !cat.isArchived,
                          })
                        }
                      >
                        {cat.isArchived ? "Restaurar" : "Arquivar"}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {activeTab === "addons" ? (
        <Card>
          <CardHeader>
            <CardTitle>Grupos de Adicionais</CardTitle>
            <CardDescription>
              Configure adicionais obrigatórios ou opcionais com mínimo, máximo
              e preços em centavos.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <form
              onSubmit={handleCreateAddonGroup}
              className="grid gap-3 sm:grid-cols-3"
            >
              <div className="space-y-1">
                <Label htmlFor="ag-name">Nome do Grupo</Label>
                <Input
                  id="ag-name"
                  required
                  value={addonGroupName}
                  onChange={(e) => setAddonGroupName(e.target.value)}
                  placeholder="Extras"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ag-opt">Primeira Opção</Label>
                <Input
                  id="ag-opt"
                  required
                  value={addonOptionName}
                  onChange={(e) => setAddonOptionName(e.target.value)}
                  placeholder="Chantilly"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ag-price">Preço Adicional (R$)</Label>
                <Input
                  id="ag-price"
                  required
                  value={addonOptionPrice}
                  onChange={(e) => setAddonOptionPrice(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ag-min">Mínimo</Label>
                <Input
                  id="ag-min"
                  type="number"
                  value={addonMin}
                  onChange={(e) => setAddonMin(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ag-max">Máximo</Label>
                <Input
                  id="ag-max"
                  type="number"
                  value={addonMax}
                  onChange={(e) => setAddonMax(e.target.value)}
                />
              </div>
              <div className="flex items-end gap-3">
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={addonRequired}
                    onChange={(e) => setAddonRequired(e.target.checked)}
                  />
                  Obrigatório
                </label>
                <Button type="submit">Criar Grupo</Button>
              </div>
            </form>

            <ul className="divide-y divide-slate-200 text-sm">
              {catalog.addonGroups.map((g) => (
                <li key={g.id} className="py-2.5">
                  <p className="font-semibold text-slate-950">
                    {g.name} ({g.isRequired ? "Obrigatório" : "Opcional"} ·{" "}
                    {g.minSelections}–{g.maxSelections})
                  </p>
                  <p className="text-slate-600">
                    {g.addons
                      .map(
                        (a) =>
                          `${a.name} (+${formatCentsBRL(toCents(a.priceCents))})`,
                      )
                      .join(", ")}
                  </p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {activeTab === "tables" ? (
        <Card>
          <CardHeader>
            <CardTitle>Mesas, QR Codes e Konnexy Tag</CardTitle>
            <CardDescription>
              Tokens existentes são preservados; baixe em PNG/SVG ou imprima o
              display da mesa.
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
                <Label htmlFor="table-label">Identificação</Label>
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
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                >
                  <div>
                    <p className="font-semibold text-slate-950">
                      {table.label} ({table.code})
                    </p>
                    <p className="text-xs text-slate-600">
                      Tags Konnexy:{" "}
                      {table.tagBindings.length > 0
                        ? table.tagBindings
                            .map((b) => `${b.externalTagId} [${b.status}]`)
                            .join(", ")
                        : "nenhuma vinculada"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`/api/v1/admin/tables/${table.id}/qr?format=svg`}
                      className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-900 hover:bg-slate-100"
                    >
                      QR SVG
                    </a>
                    <a
                      href={`/api/v1/admin/tables/${table.id}/qr?format=png`}
                      className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-900 hover:bg-slate-100"
                    >
                      QR PNG
                    </a>
                    <Link
                      href={`/admin/tables/${table.id}/print`}
                      target="_blank"
                      className="inline-flex min-h-10 items-center rounded-lg bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800"
                    >
                      Imprimir
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {activeTab === "team" ? (
        <Card>
          <CardHeader>
            <CardTitle>Funcionários e Permissões</CardTitle>
            <CardDescription>
              Gerencie roles owner, manager e staff com proteção contra remoção
              do último owner.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {currentUserRole === "owner" ? (
              <form
                onSubmit={handleInviteMember}
                className="grid gap-3 sm:grid-cols-3"
              >
                <div className="space-y-1">
                  <Label htmlFor="invite-uid">User ID (Neon Auth)</Label>
                  <Input
                    id="invite-uid"
                    required
                    value={inviteUserId}
                    onChange={(e) => setInviteUserId(e.target.value)}
                    placeholder="UUID do usuário Neon Auth"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="invite-role">Papel</Label>
                  <select
                    id="invite-role"
                    value={inviteRole}
                    onChange={(e) =>
                      setInviteRole(e.target.value as TenantRole)
                    }
                    className="flex min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="staff">staff (Salão / Pedidos)</option>
                    <option value="manager">manager (Catálogo / Mesas)</option>
                    <option value="owner">owner (Controle Total)</option>
                  </select>
                </div>
                <div className="flex items-end">
                  <Button type="submit" className="w-full">
                    Vincular Usuário
                  </Button>
                </div>
              </form>
            ) : (
              <p className="text-sm text-slate-600">
                Apenas proprietários (owner) podem convidar ou revogar acessos.
              </p>
            )}

            <ul className="divide-y divide-slate-200 text-sm">
              {team.map((m) => (
                <li
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                >
                  <div>
                    <code className="font-mono text-xs text-slate-900">
                      {m.userId}
                    </code>{" "}
                    <Badge variant={m.isActive ? "success" : "warning"}>
                      {m.role} · {m.isActive ? "Ativo" : "Revogado"}
                    </Badge>
                  </div>
                  {currentUserRole === "owner" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        handleUpdateMember(m.id, { isActive: !m.isActive })
                      }
                    >
                      {m.isActive ? "Revogar Acesso" : "Reativar"}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {activeTab === "theme" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Personalização Visual (WCAG 2.2 AA)</CardTitle>
              <CardDescription>
                Contraste mínimo 4.5:1 validado no servidor.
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
                <div className="space-y-1">
                  <Label htmlFor="layout-mode">Layout do Cardápio</Label>
                  <select
                    id="layout-mode"
                    value={theme.layoutMode}
                    onChange={(e) =>
                      setTheme({
                        ...theme,
                        layoutMode: e.target.value as "compact" | "photographic",
                      })
                    }
                    className="flex min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="photographic">Fotográfico</option>
                    <option value="compact">Compacto</option>
                  </select>
                </div>
                <Button type="submit">Salvar Tema</Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Prévia Mobile</CardTitle>
              <CardDescription>
                Visualização aproximada no celular do cliente ({theme.layoutMode}
                ).
              </CardDescription>
            </CardHeader>
            <CardContent className="flex justify-center">
              <div
                style={{
                  backgroundColor: theme.surfaceColor,
                  color: theme.textColor,
                }}
                className="w-72 rounded-3xl border-4 border-slate-900 p-4 shadow-md"
              >
                <p className="text-base font-bold">{onboarding.name}</p>
                <p className="text-xs opacity-75">Mesa 01 · Atendimento interno</p>
                <div className="mt-4 space-y-2">
                  <div className="rounded-lg border border-slate-200 bg-white/80 p-3 text-slate-950">
                    <p className="text-sm font-semibold">Café Especial</p>
                    <p className="text-xs text-slate-600">R$ 12,50</p>
                    <span
                      style={{
                        backgroundColor: theme.primaryColor,
                        color: theme.primaryForegroundColor,
                      }}
                      className="mt-2 inline-block rounded-md px-3 py-1 text-xs font-medium"
                    >
                      Adicionar
                    </span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
