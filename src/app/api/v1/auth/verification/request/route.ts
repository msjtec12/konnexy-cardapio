import { z } from "zod";
import { forwardNeonAuthPost } from "@/modules/auth";
import { handleApiError } from "@/shared/http/error-response";

const schema = z.object({ email: z.string().trim().email().max(254) });

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json());
    return await forwardNeonAuthPost("/email-otp/send-verification-otp", { ...body, type: "email-verification" }, "Não foi possível concluir a operação. Confira os dados e tente novamente.", request);
  } catch (error) {
    return handleApiError(error);
  }
}
