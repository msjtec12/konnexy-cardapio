import { z } from "zod";
import { forwardNeonAuthPost } from "@/modules/auth";
import { handleApiError } from "@/shared/http/error-response";

const signUpSchema = z.object({
  name: z.string().min(2, "Informe seu nome (mínimo 2 caracteres)").max(120),
  email: z.string().email("Informe um e-mail válido"),
  password: z.string().min(8, "Senha deve ter no mínimo 8 caracteres").max(128),
});

export async function POST(request: Request) {
  try {
    const body = signUpSchema.parse(await request.json());
    return await forwardNeonAuthPost(
      "/sign-up/email",
      body,
      "Não foi possível criar a conta no Neon Auth",
      request,
    );
  } catch (error) {
    return handleApiError(error);
  }
}
