import { z } from "zod";
import { forwardNeonAuthPost } from "@/modules/auth";
import { handleApiError } from "@/shared/http/error-response";

const verifyOtpSchema = z.object({
  email: z.string().email("Informe um e-mail válido"),
  otp: z
    .string()
    .trim()
    .min(4, "Informe o código recebido no e-mail")
    .max(12),
});

export async function POST(request: Request) {
  try {
    const body = verifyOtpSchema.parse(await request.json());
    return await forwardNeonAuthPost(
      "/sign-in/email-otp",
      body,
      "Código inválido ou expirado",
      request,
    );
  } catch (error) {
    return handleApiError(error);
  }
}
