# 06 — Design System, Personalização e Acessibilidade

## 1. Fundamentos Visuais e Stack de UI

- **Base**: Tailwind CSS v4 + **shadcn/ui** (componentes copiados em `src/shared/ui/` sob total controle de código e acessibilidade).
- **Mobile-First Real**: o cardápio do cliente é projetado primeiro para telas de `360px` a `430px` (uso com uma mão na mesa), escalando progressivamente para tablets (`md`) e desktops (`lg`/`xl`) nos painéis operacional e administrativo.
- **Craft e Micro-interações**: inspirado em boas práticas de design engineering (`emilkowalski/skills`), transições devem ser curtas (`150ms–220ms`), com curvas `ease-out` naturais, sem animações gratuitas que bloqueiem o fluxo do pedido, e sempre respeitando `@media (prefers-reduced-motion: reduce)`.

---

## 2. Tokens Semânticos e Personalização por Estabelecimento

Cada estabelecimento pode personalizar sua identidade visual via `tenant_themes` sem quebrar a legibilidade da interface.

### Tokens CSS Customizáveis por Tenant
| Token | Uso | Padrão (Fallback) |
| --- | --- | --- |
| `--brand-primary` | Botões principais, abas ativas, destaques | `#0f172a` |
| `--brand-primary-foreground` | Texto sobre `--brand-primary` | `#f8fafc` |
| `--brand-accent` | Badges promocionais, selos de destaque | `#b45309` |
| `--surface-background` | Fundo principal do cardápio | `#ffffff` |
| `--surface-card` | Cartões de produto e categorias | `#f8fafc` |
| `--surface-foreground` | Texto principal | `#0f172a` |

### Garantia de Contraste na Personalização
- Ao salvar um tema no painel administrativo (etapas futuras), o sistema validará a razão de contraste entre `--brand-primary` e `--brand-primary-foreground` (e entre `--surface-background` e `--surface-foreground`) exigindo mínimo **4.5:1** (WCAG 2.1 AA).
- Apenas tokens de cor controlados são injetados como CSS custom properties sanitizadas (nunca CSS arbitrário enviado pelo usuário, evitando XSS/CSS injection).

---

## 3. Requisitos Obrigatórios de Acessibilidade (WCAG 2.1 AA)

Referência: [W3C WCAG 2.1](https://www.w3.org/TR/wcag/).

1. **Estrutura Semântica**:
   - Landmarks explícitos (`<header>`, `<nav>`, `<main>`, `<footer>`).
   - Hierarquia única de cabeçalhos (`<h1>` único por página, sem pular níveis).
   - Link "Pular para o conteúdo principal" (skip link) visível ao foco por teclado.
2. **Contraste e Tipografia**:
   - Texto normal: contraste mínimo **4.5:1**.
   - Texto grande (>= 18pt ou 14pt bold) e componentes/bordas interativas: mínimo **3:1**.
   - Suporte a zoom de 200% sem perda de conteúdo ou scroll horizontal indevido.
3. **Interação e Teclado**:
   - Alvos de toque mínimos de **44x44px** em botões de adicionar item, chamar garçom e confirmar pedido.
   - Foco visível de alto contraste (`focus-visible:ring-2`) em todos os controles interativos.
   - Modais/drawers de adicionais com gerenciamento de foco (focus trap) e fechamento via `Escape`.
4. **Feedback e Estados**:
   - Mensagens de erro em formulários associadas via `aria-describedby` e `aria-invalid`.
   - Atualizações de status de pedido ou chamado anunciadas via `aria-live="polite"` (ou `assertive` para erros críticos).
   - Nunca comunicar status exclusivamente por cor (sempre combinar cor + ícone + rótulo textual).
