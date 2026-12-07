import { z } from "zod";
import { forwardNeonAuthPost } from "@/modules/auth";
import { handleApiError } from "@/shared/http/error-response";

const sendOtpSchema = z.object({
  email: z.string().email("Informe um e-mail válido"),
});

export async function POST(request: Request) {
  try {
    const { email } = sendOtpSchema.parse(await request.json());
    return await forwardNeonAuthPost(
      "/email-otp/send-verification-otp",
      { email, type: "sign-in" },
      "Não foi possível enviar o código de acesso por e-mail",
      request,
    );
  } catch (error) {
    return handleApiError(error);
  }
}
