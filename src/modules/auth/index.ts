export const AUTH_MODULE = "auth" as const;

export {
  getServerSession,
  requireAuthenticatedUser,
  requireMasterContext,
  requireTenantContext,
  type AuthenticatedUser,
} from "./infrastructure/session";

export { forwardNeonAuthPost } from "./infrastructure/neon-auth-proxy";
