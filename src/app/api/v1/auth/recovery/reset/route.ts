import { z } from "zod";
import { forwardNeonAuthPost } from "@/modules/auth";
import { handleApiError } from "@/shared/http/error-response";

const schema = z.object({ email: z.string().trim().email().max(254), otp: z.string().trim().min(4).max(12), password: z.string().min(8).max(128) });

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json());
    return await forwardNeonAuthPost("/email-otp/reset-password", body, "Não foi possível concluir a operação. Confira os dados e tente novamente.", request);
  } catch (error) {
    return handleApiError(error);
  }
}
