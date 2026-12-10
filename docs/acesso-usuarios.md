# Acesso de usuários ao restaurante

Aplique a migração 0006 com `pnpm db:migrate` no banco de homologação antes de testar a versão correspondente do aplicativo.

1. Em outra janela de navegador, abra /login e escolha Criar Conta. Se o Neon Auth solicitar confirmação, valide o código enviado por e-mail e entre.
2. Copie o ID exibido na tela de acesso pendente. No painel master, use esse ID como proprietário de um restaurante novo ou selecione **Vincular usuário a um estabelecimento** para um restaurante existente.
3. Na sessão do usuário, escolha **Verificar meu acesso**. Funcionário abre /ops. Gerente e proprietário abrem /admin. Uma conta sem vínculo permanece na tela de solicitação de acesso.

O endpoint autenticado POST /api/v1/master/memberships aceita tenantId, userId e role (owner, manager ou staff). Exige sessão master. Responde 201 ao criar ou 409 quando o vínculo já existe. A operação preserva vínculos existentes. O retorno de cadastro pode incluir sessionCreated, indicando que o provedor emitiu sessão e cookie.
