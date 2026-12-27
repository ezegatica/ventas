import { ImageResponse } from "@vercel/og";
import { NextRequest } from "next/server";
import formatPrice from "../../../../lib/format-price";

export const runtime = "edge";

const ALLOWED_IMAGE_HOSTS = new Set([
  "cdn.ezegatica.com",
  "i.ezegatica.com",
  "gatica.sirv.com",
  "tailwindui.com",
]);

function validateImageUrl(raw: string): string | null {
  if (!raw || raw.length > 2048) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.port && parsed.port !== "443") return null;
    if (!ALLOWED_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const rawTitle = searchParams.get("title")?.trim() ?? "";
  const rawImage = searchParams.get("image")?.trim() ?? "";
  const rawPrice = searchParams.get("price")?.trim() ?? "";

  if (!rawTitle || !rawImage || !rawPrice) {
    return new ImageResponse(
      <>Missing parameters! Add ?title, ?image and ?price</>,
      {
        width: 1200,
        height: 630,
        status: 400,
      }
    );
  }

  const safeImage = validateImageUrl(rawImage);
  if (!safeImage) {
    return new Response("Invalid image URL", { status: 400 });
  }

  if (!/^\d+$/.test(rawPrice)) {
    return new Response("Invalid price parameter", { status: 400 });
  }
  const parsedPrice = Number.parseInt(rawPrice, 10);
  if (!Number.isSafeInteger(parsedPrice) || parsedPrice < 0 || parsedPrice > 1_000_000_000) {
    return new Response("Invalid price parameter", { status: 400 });
  }

  const safeTitle = rawTitle.slice(0, 120);

  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          background: "#f6f6f6",
          width: "100%",
          height: "100%",
          paddingTop: 50,
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <div
          style={{
            left: 42,
            top: 42,
            position: "absolute",
            display: "flex",
            alignItems: "center",
          }}
        >
          <span
            style={{
              width: 24,
              height: 24,
              background: "black",
            }}
          />
          <span
            style={{
              marginLeft: 8,
              fontSize: 20,
            }}
          >
            ventas.ezegatica.com
          </span>
        </div>
        <img width="348" height="348" src={safeImage} alt={safeTitle} />
        <h1 style={{ fontSize: 60, color: "black", marginBottom: 15 }}>
          {safeTitle}
        </h1>
        <h2
          style={{
            fontSize: 36,
            color: "black",
            fontWeight: "bold",
            marginTop: 0,
            borderRadius: 20,
            padding: 10,
            boxShadow: "1px 0px 19px -1px rgba(0,0,0,0.55)",
          }}
        >
          {formatPrice(parsedPrice)}
        </h2>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: {
        "Cache-Control": "public, max-age=86400, s-maxage=86400",
      },
    }
  );
}
