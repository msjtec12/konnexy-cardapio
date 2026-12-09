import { z } from "zod";
import { forwardNeonAuthPost } from "@/modules/auth";
import { handleApiError } from "@/shared/http/error-response";

const schema = z.object({ email: z.string().trim().email().max(254) });

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json());
    return await forwardNeonAuthPost("/email-otp/request-password-reset", body, "Não foi possível solicitar a recuperação. Tente novamente.", request);
  } catch (error) {
    return handleApiError(error);
  }
}
