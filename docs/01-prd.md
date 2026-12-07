# 01 — Product Requirements Document (PRD): Konnexy Menu

## 1. Visão do Produto

**Konnexy Menu** é um Micro-SaaS multi-tenant de cardápio digital e operação interna de salão para **restaurantes, cafeterias, padarias e estabelecimentos alimentícios**.

O foco exclusivo é o **atendimento presencial interno**: o cliente acessa o cardápio na mesa via NFC ou QR Code, visualiza itens com a identidade visual do estabelecimento, solicita atendimento e monta pedidos internos que passam pela **confirmação obrigatória de um funcionário** antes de seguirem para preparo.

---

## 2. Personas e Perfis de Acesso

| Persona | Perfil Técnico | Necessidades Principais |
| --- | --- | --- |
| **Cliente na Mesa** | Anônimo (escopado por mesa/tag) | Abrir cardápio instantaneamente no celular sem instalar app; navegar por categorias; selecionar adicionais; chamar garçom; enviar pedido interno. |
| **Funcionário / Atendente** | `staff` | Visualizar chamados de mesa em tempo real; revisar e confirmar/recusar pedidos internos; acompanhar mesas ativas. |
| **Gestor / Dono do Estabelecimento** | `owner` / `manager` | Personalizar identidade visual do cardápio; gerenciar categorias, produtos, preços e adicionais; gerenciar mesas e QR/NFC; gerenciar equipe interna. |
| **Operador Master Konnexy** | `master_admin` | Cadastrar e suspender estabelecimentos; gerenciar planos e assinaturas; auditar saúde operacional da plataforma. |

---

## 3. Escopo Funcional do Produto Final

1. **Cardápio Digital Mobile-First**: carregamento rápido, navegação por categorias, busca simples, exibição de produtos, descrições, preços em BRL e adicionais configuráveis.
2. **Personalização Visual por Estabelecimento**: nome fantasia, logo, cores de marca (com validação de contraste WCAG AA), banner/cabeçalho e informações operacionais.
3. **Gestão de Catálogo**: CRUD de categorias, produtos, disponibilidade (ativo/indisponível), preços em centavos e grupos de adicionais (obrigatório/opcional, mínimo/máximo).
4. **Identificação Individual de Mesas (NFC e QR Code)**: cadastro de mesas com código único por estabelecimento, geração de QR Code e vinculação desacoplada a tags NFC do Konnexy Tag.
5. **Solicitação de Atendimento**: acionamento rápido na mesa (ex.: chamar garçom, pedir conta, pedir guardanapo/talheres) com fila operacional para funcionários e prevenção de spam/duplicidade.
6. **Pedidos Internos com Confirmação pelo Funcionário**: cliente monta pedido na mesa (`pending_confirmation`), funcionário valida presencialmente ou no painel e confirma (`confirmed`) ou cancela (`cancelled`) com motivo auditável.
7. **Painel Administrativo e Operacional**: interface dedicada para gestão de catálogo, mesas, personalização e operação diária de chamados e pedidos.
8. **Painel Master de Assinaturas**: controle de tenants, status de assinatura (`trial`, `active`, `past_due`, `suspended`, `cancelled`), limites por plano e suspensão graciosa de operação.
9. **Integração Desacoplada com Konnexy Tag**: resolução de tags NFC/QR por contrato versionado, sem acoplamento de banco de dados nem alteração no repositório do Konnexy Tag.

---

## 4. Não-Escopo (Restrições Explícitas)

O Konnexy Menu **NÃO** implementará:
- Delivery, rastreamento de entregadores ou gestão de endereços de entrega.
- Marketplace público agregando múltiplos restaurantes para descoberta pelo consumidor final.
- PDV (Ponto de Venda), fechamento de caixa ou gestão financeira/contábil.
- Emissão fiscal (NFC-e, NF-e, SAT, integrações SEFAZ).
- Controle de estoque ou ficha técnica de insumos.
- Pagamentos online, checkout com cartão/Pix integrado ou split de pagamentos.

---

## 5. Requisitos Não-Funcionais

- **Isolamento Multi-Tenant**: zero vazamento de dados entre estabelecimentos (RLS PostgreSQL + validação de contexto no servidor).
- **Performance Mobile-First**: carregamento rápido em redes 4G, SSR/Server Components para cardápio público, payload enxuto.
- **Acessibilidade**: conformidade com WCAG 2.1 nível AA em todas as jornadas (cliente, operação e admin).
- **Confiabilidade Operacional**: operações críticas transacionais, idempotência contra duplicação de pedidos e trilha de auditoria.
- **Segurança**: aderência ao OWASP API Security Top 10 e Next.js Data Security Guide.

---

## 6. Etapa Atual: Somente Fundação

Esta entrega cobre exclusivamente a **Fase 0 (Fundação)**: documentação, `AGENTS.md`, arquitetura de monólito modular, TypeScript Strict, ESLint, ambientes separados, modelagem multi-tenant com migrations versionadas e RLS, Vitest, Playwright e CI no GitHub Actions. Nenhuma funcionalidade comercial será implementada antes da aprovação da fundação.
