-- Konnexy Menu — Role Dedicada de Aplicação com Privilégios Mínimos (NOBYPASSRLS)
-- ATENÇÃO: NÃO executar automaticamente em produção sem autorização e janela controlada.
-- Substitua '<SENHA_FORTE_GERADA>' por uma senha aleatória de alta entropia antes de aplicar.
--
-- Objetivo:
--   A role padrão do Neon (neondb_owner) possui rolbypassrls = true, o que desativa
--   o Row-Level Security (RLS) no PostgreSQL. A role konnexy_app possui NOBYPASSRLS,
--   garantindo isolamento físico real entre tenants no banco de dados.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'konnexy_app') THEN
    CREATE ROLE konnexy_app
      LOGIN
      PASSWORD '<SENHA_FORTE_GERADA>'
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOREPLICATION
      NOBYPASSRLS;
  END IF;
END $$;

-- Privilégios mínimos no schema public (sem DDL: sem CREATE, DROP ou TRUNCATE)
REVOKE ALL ON SCHEMA public FROM konnexy_app;
GRANT USAGE ON SCHEMA public TO konnexy_app;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM konnexy_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO konnexy_app;

-- Garante privilégios para futuras tabelas criadas por migrations via neondb_owner
ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO konnexy_app;

GRANT EXECUTE ON FUNCTION public.current_tenant_id() TO konnexy_app;

-- Verificação esperada:
-- SELECT rolname, rolsuper, rolbypassrls, rolcreaterole FROM pg_roles WHERE rolname = 'konnexy_app';
-- Resultado obrigatório: rolsuper = false, rolbypassrls = false, rolcreaterole = false
