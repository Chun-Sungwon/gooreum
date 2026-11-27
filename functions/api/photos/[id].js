const PHOTO_ID_PATTERN = /^[0-9]{13}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|gif)$/;

export async function onRequestGet({ env, params }) {
  if (!env.GOOREUM_PHOTOS) {
    return new Response("사진 저장소가 아직 연결되지 않았습니다.", { status: 503 });
  }

  const id = params.id;
  if (typeof id !== "string" || !PHOTO_ID_PATTERN.test(id)) {
    return new Response("사진을 찾을 수 없습니다.", { status: 404 });
  }

  const object = await env.GOOREUM_PHOTOS.get(`photos/${id}`);
  if (!object) {
    return new Response("사진을 찾을 수 없습니다.", { status: 404 });
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Content-Disposition", "inline");
  return new Response(object.body, { headers });
}
