# 09 — Manual Comercial, Operacional e Implantação do Estabelecimento Piloto

Este guia padroniza a implantação, operação diária, suporte, backup e encerramento de estabelecimentos no **Konnexy Menu**.

---

## 1. Implantação de um Novo Estabelecimento

1. **Conta do proprietário:** orientar o proprietário a criar conta em `/login` (aba *Criar Conta* ou *Sem Senha / OTP*) e informar seu `User ID`.
2. **Provisionamento Master (`/master`):** operador `master_admin` cria o estabelecimento informando Nome, Slug (`a-z0-9-`), Owner User ID e limites do plano (`maxTables`, `maxProducts`), ativando a assinatura (`trial` ou `active`).
3. **Configuração inicial (`/admin`):** o proprietário percorre o assistente de Onboarding de 7 etapas (dados, identidade visual WCAG AA, categorias, produtos, mesas, equipe e prévia).
4. **Validação em mesa piloto:** abrir uma mesa em `/ops`, escanear o QR Code / NFC, desbloquear com o código de 6 dígitos, enviar 1 pedido + 1 chamado e confirmar em `/ops`.

---

## 2. Manual do Proprietário (`/admin`)

- **Catálogo (`Produtos`, `Categorias`, `Adicionais`):**
  - Preços são inseridos em reais e convertidos para centavos inteiros no servidor.
  - Use **Desativar** para itens em falta temporária e **Arquivar** para retirar do cardápio sem perder o histórico de pedidos anteriores.
  - Categorias com produtos ativos não podem ser arquivadas antes de mover ou arquivar os produtos.
- **Personalização (`Personalização`):** escolha logotipo, capa, cores (contraste mínimo **4.5:1** validado automaticamente) e layout (`Fotográfico` ou `Compacto`), conferindo na **Prévia Mobile**.
- **Mesas & QR (`Mesas & QR`):** crie ou edite mesas sem invalidar QR Codes já impressos; baixe em **SVG/PNG** ou use **Imprimir** para gerar o display pronto.
- **Equipe (`Equipe`):** apenas `owner` pode vincular novos usuários (`owner`, `manager`, `staff`) ou revogar acessos; o sistema bloqueia a remoção do último `owner` ativo.

---

## 3. Manual do Atendente (`/ops`)

1. **Abertura de Mesa:** ao acomodar o cliente, clique em **Abrir Mesa** no cartão da mesa correspondente. O sistema gera um **código de 6 dígitos** exclusivo para aquela sessão.
2. **Entrega do Código:** informe o código de 6 dígitos ao cliente na mesa (ele já pode consultar o cardápio livremente antes disso, mas precisa do código para enviar pedidos ou chamar atendimento).
3. **Confirmação Obrigatória de Pedidos:** todo pedido entra como `pending_confirmation` (destaque âmbar + aviso sonoro opcional). Confira na mesa/painel e clique em **Confirmar Pedido** (ou **Recusar / Cancelar**).
4. **Acompanhamento:** avance os status conforme o fluxo interno (`Confirmado` → `Preparando` → `Pronto` → `Entregue na Mesa`) e conclua chamados de garçom/conta.
5. **Encerramento da Mesa:** ao sair o cliente, clique em **Encerrar Mesa** — isso invalida imediatamente o código e impede novos pedidos por QR Code fotografado.

---

## 4. Configuração NFC e QR Code (Konnexy Tag)

- **QR Code impresso:** aponta para `https://<dominio>/m/<slug>?t=<qrToken>` (disponível em `/admin` → Mesas & QR → SVG/PNG/Imprimir).
- **Plaquinha NFC (Konnexy Tag):** aponta para `https://<dominio>/t/<externalTagId>`, vinculada via `POST /api/v1/integrations/tag/events` (contrato v1.0 assinado com HMAC-SHA256).
- Detalhes técnicos e contingência offline em [docs/05-tag-integration.md](file:///c:/Users/massa/Desktop/konnexy_cardapio/docs/05-tag-integration.md).

---

## 5. Atendimento e Suporte

- **Nível 1 (Estabelecimento):** dúvidas de uso de `/admin` e `/ops`, reabertura de mesa, alteração de disponibilidade de itens.
- **Nível 2 (Operação Konnexy):** suspensão/reativação de assinaturas em `/master`, reenvio de vínculo Konnexy Tag, diagnóstico via `/api/health` e logs da Vercel.
- **Incidentes de segurança:** revogação imediata de sessões/chaves e consulta à trilha `audit_logs` por `tenant_id`.

---

## 6. Backup e Recuperação

- **Banco de Dados (Neon PostgreSQL):** utilizar **Point-in-Time Restore (PITR)** e branches de recuperação do Neon Console para restaurar estado consistente antes de qualquer erro operacional.
- **Migrations:** todas as alterações de schema são versionadas em `drizzle/` e estritamente aditivas; nunca usar `drizzle-kit push` em produção.
- **Manutenção:** `GET /api/v1/maintenance/cleanup` agendado diariamente às `04:00 UTC` via `vercel.json` (com `CRON_SECRET` e advisory lock PostgreSQL) limpa apenas `rate_limit_buckets` e `idempotency_keys` expirados, nunca tocando pedidos ou auditoria.

---

## 7. Encerramento de Assinatura

1. Em `/master`, altere o status da assinatura para `suspended` (temporário) ou `cancelled` (definitivo).
2. O cardápio público `/m/<slug>` exibe imediatamente mensagem de indisponibilidade e bloqueia novos pedidos/chamados (`403 TENANT_SUSPENDED`).
3. Os dados históricos (`orders`, `audit_logs`) são mantidos íntegros e isolados por RLS para fins de auditoria ou reativação futura.

---

## 8. Checklist de Homologação do Cliente Piloto

- [ ] Conta do proprietário autenticada via Neon Auth (Senha ou OTP).
- [ ] Estabelecimento provisionado e `active` no `/master`.
- [ ] Identidade visual salva com contraste WCAG AA >= 4.5:1.
- [ ] Pelo menos 1 categoria, 3 produtos e 1 grupo de adicionais cadastrados.
- [ ] Mesas cadastradas com QR Codes impressos e/ou plaquinhas Konnexy Tag vinculadas.
- [ ] Fluxo completo validado em celular real: consulta pública → abertura de mesa em `/ops` → código de 6 dígitos → pedido + chamado → confirmação em `/ops` → encerramento da mesa → bloqueio imediato de novos pedidos.
