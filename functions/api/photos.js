const IMAGE_TYPES = new Map([
  ["image/jpeg", { extension: "jpg", signature: "jpeg" }],
  ["image/png", { extension: "png", signature: "png" }],
  ["image/webp", { extension: "webp", signature: "webp" }],
  ["image/gif", { extension: "gif", signature: "gif" }],
]);
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_REQUEST_SIZE = MAX_FILE_SIZE + 128 * 1024;
const PHOTO_PREFIX = "photos/";

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function imageHasValidSignature(type, bytes) {
  if (type === "image/jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (type === "image/png") {
    return [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
      .every((byte, index) => bytes[index] === byte);
  }
  if (type === "image/gif") {
    const signature = String.fromCharCode(...bytes.slice(0, 6));
    return signature === "GIF87a" || signature === "GIF89a";
  }
  if (type === "image/webp") {
    return String.fromCharCode(...bytes.slice(0, 4)) === "RIFF"
      && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  }
  return false;
}

async function matchesUploadToken(supplied, expected) {
  const encoder = new TextEncoder();
  const [suppliedDigest, expectedDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(supplied)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  const left = new Uint8Array(suppliedDigest);
  const right = new Uint8Array(expectedDigest);
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left[index] ^ right[index];
  }
  return difference === 0;
}

async function isAuthorized(request, env) {
  const expected = env.UPLOAD_TOKEN;
  if (typeof expected !== "string" || expected.length < 32) {
    return "not-configured";
  }

  const authorization = request.headers.get("Authorization") || "";
  const match = /^Bearer ([\x21-\x7e]{1,256})$/.exec(authorization);
  if (!match || !(await matchesUploadToken(match[1], expected))) {
    return "unauthorized";
  }
  return "authorized";
}

function getOriginError(request) {
  const origin = request.headers.get("Origin");
  return origin && origin !== new URL(request.url).origin;
}

export async function onRequestGet({ env }) {
  if (!env.GOOREUM_PHOTOS) {
    return jsonResponse({ error: "사진 저장소가 아직 연결되지 않았습니다." }, 503);
  }

  const result = await env.GOOREUM_PHOTOS.list({ prefix: PHOTO_PREFIX, limit: 1000 });
  const photos = result.objects.map((object) => ({
    id: object.key.slice(PHOTO_PREFIX.length),
    uploadedAt: object.uploaded.toISOString(),
  }));
  return jsonResponse({ photos });
}

export async function onRequestPost({ request, env }) {
  if (getOriginError(request)) {
    return jsonResponse({ error: "허용되지 않은 요청입니다." }, 403);
  }

  const authorization = await isAuthorized(request, env);
  if (authorization === "not-configured") {
    return jsonResponse({ error: "관리자 업로드 키가 설정되지 않았습니다." }, 503);
  }
  if (authorization !== "authorized") {
    return jsonResponse({ error: "관리자 업로드 키를 확인해 주세요." }, 401);
  }
  if (!env.GOOREUM_PHOTOS) {
    return jsonResponse({ error: "사진 저장소가 아직 연결되지 않았습니다." }, 503);
  }

  const contentType = request.headers.get("Content-Type") || "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data;")) {
    return jsonResponse({ error: "사진 파일 형식의 요청만 허용됩니다." }, 415);
  }

  const contentLength = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_SIZE) {
    return jsonResponse({ error: "사진 한 장은 10MB 이하여야 합니다." }, 413);
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return jsonResponse({ error: "사진 업로드 요청을 읽을 수 없습니다." }, 400);
  }

  const file = formData.get("photo");
  if (!(file instanceof File)) {
    return jsonResponse({ error: "업로드할 사진을 선택해 주세요." }, 400);
  }
  if (file.size === 0 || file.size > MAX_FILE_SIZE) {
    return jsonResponse({ error: "사진 한 장은 10MB 이하의 파일이어야 합니다." }, 413);
  }

  const imageType = IMAGE_TYPES.get(file.type);
  if (!imageType) {
    return jsonResponse({ error: "JPG, PNG, WebP, GIF 사진만 업로드할 수 있습니다." }, 415);
  }

  const signature = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!imageHasValidSignature(file.type, signature)) {
    return jsonResponse({ error: "사진 파일 내용을 확인할 수 없습니다." }, 415);
  }

  const timestamp = String(9999999999999 - Date.now()).padStart(13, "0");
  const id = `${timestamp}-${crypto.randomUUID()}.${imageType.extension}`;
  await env.GOOREUM_PHOTOS.put(`${PHOTO_PREFIX}${id}`, file.stream(), {
    httpMetadata: {
      cacheControl: "public, max-age=31536000, immutable",
      contentType: file.type,
    },
  });

  return jsonResponse({ id }, 201);
}
