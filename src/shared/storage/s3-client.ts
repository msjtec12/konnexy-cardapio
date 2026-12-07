import "server-only";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { getServerEnv } from "@/shared/config/env";
import { DomainError } from "@/shared/domain/result";

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

const ALLOWED_MIME_TO_EXT: Record<string, "jpg" | "png" | "webp"> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export type MediaKind = "logo" | "banner" | "product";

export function detectImageMagicBytes(
  bytes: Uint8Array,
): "jpg" | "png" | "webp" | null {
  if (bytes.length < 12) return null;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "png";
  }
  // WEBP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }
  return null;
}

export function validateUploadedImage(params: {
  bytes: Uint8Array;
  mimeType: string;
  filename: string;
}): { ext: "jpg" | "png" | "webp"; contentType: string } {
  const { bytes, mimeType, filename } = params;

  if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "Imagem deve ter entre 1 byte e 2 MB",
      400,
    );
  }

  const expectedExt = ALLOWED_MIME_TO_EXT[mimeType.toLowerCase()];
  if (!expectedExt) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "Formato de imagem não permitido. Use JPEG, PNG ou WebP.",
      400,
    );
  }

  const lowerName = filename.toLowerCase();
  const validNameExt =
    (expectedExt === "jpg" &&
      (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg"))) ||
    lowerName.endsWith(`.${expectedExt}`);

  if (!validNameExt) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "Extensão do arquivo não corresponde ao tipo MIME informado",
      400,
    );
  }

  const detected = detectImageMagicBytes(bytes);
  if (detected !== expectedExt) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "Conteúdo binário da imagem inválido ou adulterado",
      400,
    );
  }

  return { ext: expectedExt, contentType: mimeType.toLowerCase() };
}

export function buildTenantMediaKey(
  tenantId: string,
  kind: MediaKind,
  ext: "jpg" | "png" | "webp",
): string {
  return `tenants/${tenantId}/${kind}/${randomUUID()}.${ext}`;
}

export function assertTenantOwnsMediaKey(tenantId: string, key: string): void {
  const expectedPrefix = `tenants/${tenantId}/`;
  if (!key.startsWith(expectedPrefix) || key.includes("..")) {
    throw new DomainError(
      "TENANT_MISMATCH",
      "Chave de mídia não pertence ao estabelecimento autenticado",
      403,
    );
  }
}

function sha256Hex(data: Uint8Array | string): string {
  return createHash("sha256").update(data).digest("hex");
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

export function signS3Request(params: {
  method: "PUT" | "DELETE";
  url: URL;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  payloadHash: string;
  contentType?: string;
  now?: Date;
}): Record<string, string> {
  const now = params.now ?? new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const host = params.url.host;

  const headers: Record<string, string> = {
    host,
    "x-amz-content-sha256": params.payloadHash,
    "x-amz-date": amzDate,
  };
  if (params.contentType) {
    headers["content-type"] = params.contentType;
  }

  const sortedKeys = Object.keys(headers).sort();
  const canonicalHeaders = sortedKeys
    .map((k) => `${k}:${headers[k]}\n`)
    .join("");
  const signedHeaders = sortedKeys.join(";");
  const canonicalRequest = [
    params.method,
    params.url.pathname,
    "",
    canonicalHeaders,
    signedHeaders,
    params.payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${params.region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, params.region);
  const kService = hmacSha256(kRegion, "s3");
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning)
    .update(stringToSign)
    .digest("hex");

  return {
    ...headers,
    authorization: `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

function getS3Config() {
  const env = getServerEnv();
  if (
    !env.AWS_ENDPOINT_URL_S3 ||
    !env.AWS_ACCESS_KEY_ID ||
    !env.AWS_SECRET_ACCESS_KEY
  ) {
    throw new DomainError(
      "INTERNAL_ERROR",
      "Armazenamento S3 não configurado neste ambiente",
      503,
    );
  }
  return {
    endpoint: env.AWS_ENDPOINT_URL_S3.replace(/\/+$/, ""),
    accessKeyId: env.AWS_ACCESS_KEY_ID,
    secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    region: env.AWS_REGION,
    bucket: env.AWS_S3_BUCKET,
  };
}

export async function uploadTenantImageToS3(params: {
  tenantId: string;
  kind: MediaKind;
  bytes: Uint8Array;
  mimeType: string;
  filename: string;
}): Promise<{ key: string; url: string }> {
  const { ext, contentType } = validateUploadedImage(params);
  const cfg = getS3Config();
  const key = buildTenantMediaKey(params.tenantId, params.kind, ext);
  const targetUrl = new URL(`${cfg.endpoint}/${cfg.bucket}/${key}`);

  const headers = signS3Request({
    method: "PUT",
    url: targetUrl,
    region: cfg.region,
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    payloadHash: sha256Hex(params.bytes),
    contentType,
  });

  const response = await fetch(targetUrl, {
    method: "PUT",
    headers,
    body: Buffer.from(params.bytes),
  });

  if (!response.ok) {
    throw new DomainError(
      "INTERNAL_ERROR",
      `Falha ao enviar imagem ao storage (${response.status})`,
      502,
    );
  }

  return { key, url: targetUrl.toString() };
}

export async function deleteTenantImageFromS3(params: {
  tenantId: string;
  key: string;
}): Promise<void> {
  assertTenantOwnsMediaKey(params.tenantId, params.key);
  const cfg = getS3Config();
  const targetUrl = new URL(`${cfg.endpoint}/${cfg.bucket}/${params.key}`);

  const headers = signS3Request({
    method: "DELETE",
    url: targetUrl,
    region: cfg.region,
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    payloadHash: sha256Hex(""),
  });

  const response = await fetch(targetUrl, {
    method: "DELETE",
    headers,
  });

  if (!response.ok && response.status !== 404) {
    throw new DomainError(
      "INTERNAL_ERROR",
      `Falha ao remover imagem do storage (${response.status})`,
      502,
    );
  }
}
