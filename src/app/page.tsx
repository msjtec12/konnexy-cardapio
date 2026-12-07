import Link from "next/link";
import { Badge } from "@/shared/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/ui/card";

const SYSTEM_AREAS = [
  {
    title: "Cardápio Digital Mobile-First",
    description:
      "Acesso por estabelecimento e mesa via QR Code ou NFC (/m/[slug] e /t/[externalTagId]), com identidade visual WCAG AA.",
    href: "/login",
    cta: "Acessar conta",
  },
  {
    title: "Painel Operacional de Salão",
    description:
      "Fila de solicitações de atendimento e pedidos internos com confirmação obrigatória pelo funcionário.",
    href: "/ops",
    cta: "Abrir /ops",
  },
  {
    title: "Painel Administrativo",
    description:
      "Cadastro de categorias, produtos em centavos, adicionais, personalização visual e geração de mesas/QR.",
    href: "/admin",
    cta: "Abrir /admin",
  },
  {
    title: "Painel Master de Assinaturas",
    description:
      "Provisionamento de estabelecimentos, limites por plano e controle operacional de assinaturas.",
    href: "/master",
    cta: "Abrir /master",
  },
] as const;

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="text-lg font-bold tracking-tight text-slate-950">
              Konnexy Menu
            </span>
            <Badge variant="success">Multi-Tenant · Atendimento Interno</Badge>
          </div>
          <nav
            aria-label="Navegação principal"
            className="flex items-center gap-2 sm:gap-4"
          >
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
            >
              Entrar
            </Link>
            <a
              href="/api/health"
              className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
            >
              Healthcheck
            </a>
          </nav>
        </div>
      </header>

      <main
        id="conteudo-principal"
        className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6"
      >
        <section aria-labelledby="titulo-principal" className="space-y-4">
          <Badge variant="secondary">Fases 0 a 5 Implementadas</Badge>
          <h1
            id="titulo-principal"
            className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl"
          >
            Konnexy Menu — Cardápio Digital e Pedidos Internos
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-slate-700">
            Plataforma multi-tenant exclusiva para atendimento presencial em
            mesas via NFC (Konnexy Tag) e QR Code, com isolamento por RLS,
            valores em centavos e confirmação operacional.
          </p>
        </section>

        <section
          aria-labelledby="titulo-modulos"
          className="mt-10 grid gap-4 sm:grid-cols-2"
        >
          <h2 id="titulo-modulos" className="sr-only">
            Módulos disponíveis
          </h2>
          {SYSTEM_AREAS.map((area) => (
            <Card key={area.title}>
              <CardHeader>
                <CardTitle>{area.title}</CardTitle>
                <CardDescription>{area.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <Link
                  href={area.href}
                  className="inline-flex min-h-11 items-center rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                >
                  {area.cta}
                </Link>
              </CardContent>
            </Card>
          ))}
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-1 px-4 py-6 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>Konnexy Menu — Atendimento e Pedidos Internos</span>
          <span>WCAG 2.1 AA · Neon PostgreSQL RLS · Drizzle ORM</span>
        </div>
      </footer>
    </div>
  );
}
