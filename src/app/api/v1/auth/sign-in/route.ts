import { z } from "zod";
import { forwardNeonAuthPost } from "@/modules/auth";
import { handleApiError } from "@/shared/http/error-response";

const signInSchema = z.object({
  email: z.string().email("Informe um e-mail válido"),
  password: z.string().min(8, "Senha deve ter no mínimo 8 caracteres"),
});

export async function POST(request: Request) {
  try {
    const credentials = signInSchema.parse(await request.json());
    return await forwardNeonAuthPost(
      "/sign-in/email",
      credentials,
      "Credenciais inválidas ou serviço de autenticação indisponível",
      request,
    );
  } catch (error) {
    return handleApiError(error);
  }
}
