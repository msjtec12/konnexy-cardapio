# 05 — Integração Desacoplada com Konnexy Tag

## 1. Princípio de Desacoplamento

O **Konnexy Menu** integra-se ao **Konnexy Tag** de forma **estritamente desacoplada**:
- **Zero alterações** no repositório existente do Konnexy Tag.
- **Zero compartilhamento de banco de dados** ou credenciais internas.
- Toda comunicação ocorre via **URLs públicas estáveis** (redirecionamento NFC/QR) e **contratos HTTP/Webhook versionados** validados com Zod e assinatura HMAC-SHA256.

---

## 2. Fluxos de Integração

### Fluxo A — Resolução de Mesa via NFC / QR Code (Redirecionamento)
1. Uma tag física do Konnexy Tag (ou QR Code impresso na mesa) aponta para uma URL pública versionada do Konnexy Menu:
   - Por token opaco da mesa: `https://<menu-domain>/m/<tenantSlug>?t=<tableToken>`
   - Ou por resolução de vínculo externo: `https://<menu-domain>/t/<externalTagId>`
2. O Konnexy Menu resolve o vínculo em `tag_bindings` / `dining_tables`, verifica se o estabelecimento possui assinatura ativa (`trial` ou `active`) e se a mesa está ativa, e renderiza o cardápio mobile-first já vinculado àquela mesa.
3. Caso a tag seja revogada ou transferida de mesa, o histórico de pedidos anteriores permanece íntegro porque `orders` referencia `dining_tables.id`, não a tag física.

### Fluxo B — Sincronização / Eventos Assinados (Contrato v1)
Quando o Konnexy Tag (ou um operador autorizado) notifica vinculação/revogação de tag:
- **Endpoint planejado**: `POST /api/v1/integrations/tag/events`
- **Headers obrigatórios**:
  - `X-Konnexy-Tag-Version: 1`
  - `X-Konnexy-Tag-Timestamp: <unix_epoch_seconds>`
  - `X-Konnexy-Tag-Signature: sha256=<hex_hmac>`
- **Cálculo da assinatura**:
  `HMAC_SHA256(KONNEXY_TAG_WEBHOOK_SECRET, "${timestamp}.${rawBody}")`
- **Proteção contra replay**: rejeitar timestamps com diferença superior a `300` segundos (5 minutos) em relação ao relógio do servidor.
- **Comparação em tempo constante**: usar `crypto.timingSafeEqual` (implementado em `src/modules/tag-integration/domain/contract.ts`).

---

## 3. Contrato de Payload v1

```json
{
  "contractVersion": "1.0",
  "eventId": "evt_01J...",
  "eventType": "tag.bound",
  "occurredAt": "2026-12-07T15:00:00Z",
  "payload": {
    "externalTagId": "ktag_abc123",
    "tenantSlug": "cafeteria-central",
    "tableCode": "M04"
  }
}
```

Eventos suportados na v1:
- `tag.bound`: vincula `externalTagId` à mesa `tableCode` do tenant `tenantSlug`.
- `tag.unbound`: desvincula a tag da mesa (marca `status = 'revoked'`).
- `tag.disabled`: desativa temporariamente o acesso via tag.

---

## 4. Política de Versionamento e Compatibilidade

1. Alterações compatíveis (novos campos opcionais) mantêm a versão major (`1.x`).
2. Alterações incompatíveis exigem nova versão de contrato (`2.0`) e nova rota (`/api/v2/...`), mantendo `v1` operacional até janela de migração documentada.
3. Toda alteração no contrato exige atualização deste documento e execução da suíte de testes de contrato em `src/modules/tag-integration/`.

---

## 5. Procedimento Comercial de Configuração das Plaquinhas (NFC / QR Code)

1. **Cadastrar as mesas no Konnexy Menu (`/admin` → Mesas & QR):** cada mesa recebe um código (`M01`, `M02`, ...) e um `qrToken` criptográfico imutável.
2. **Gravar a plaquinha física no Konnexy Tag:** apontar o redirecionamento NFC/QR da plaquinha para:
   - `https://<dominio-menu>/t/<externalTagId>`
3. **Sincronizar o vínculo via webhook assinado v1.0 (`tag.bound`):** o Konnexy Tag (ou script operacional com `KONNEXY_TAG_WEBHOOK_SECRET`) envia `POST /api/v1/integrations/tag/events` vinculando `externalTagId` → `(tenantSlug, tableCode)`.
4. **Conferência no `/admin`:** o gestor visualiza na aba **Mesas & QR** o `externalTagId` ativo ao lado da mesa correspondente e pode imprimir o QR Code de contingência em `/admin/tables/[id]/print`.
5. **Troca de mesa ou perda de plaquinha:**
   - Para transferir a plaquinha para outra mesa: enviar novo evento `tag.bound` com o novo `tableCode` (o `onConflictDoUpdate` atualiza o vínculo preservando histórico de pedidos anteriores).
   - Para desativar/revogar plaquinha danificada ou perdida: enviar `tag.disabled` ou `tag.unbound` (bloqueio imediato em `/t/<externalTagId>`).
6. **Resiliência a indisponibilidade do Konnexy Tag:** como `tag_bindings` é persistido localmente no Neon PostgreSQL do Konnexy Menu, se o serviço externo do Konnexy Tag ficar temporariamente indisponível, todas as plaquinhas já vinculadas continuam abrindo o cardápio normalmente via `/t/<externalTagId>` e via QR Code impresso.
