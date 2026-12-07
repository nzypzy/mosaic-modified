import { NextResponse, type NextRequest } from "next/server";

// Desktop only: Mosaic's local API answers the Mosaic window and nothing else on this PC.
// Electron makes a new secret each launch, passes it to this server (MOSAIC_LOCAL_ACCESS_TOKEN) and adds it as a
// header to the Mosaic window's requests and its own calls. Other programs and web pages do not have it.
export const LOCAL_TOKEN_HEADER = "x-mosaic-local-token";

function sameSecret(sent: string, expected: string) {
  if (sent.length !== expected.length) return false;
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) difference |= sent.charCodeAt(index) ^ expected.charCodeAt(index);
  return difference === 0;
}

export function proxy(request: NextRequest) {
  const token = process.env.MOSAIC_LOCAL_ACCESS_TOKEN || "";
  if (process.env.MOSAIC_DESKTOP !== "1" || !token) return NextResponse.next();
  const port = process.env.PORT || "";
  const host = request.headers.get("host") || "";
  // Blocks DNS rebinding: a web page that points its own name at 127.0.0.1 still sends its own Host.
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  const origin = request.headers.get("origin");
  if (origin && origin !== `http://${host}`) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  if (!sameSecret(request.headers.get(LOCAL_TOKEN_HEADER) || "", token)) return NextResponse.json({ error: "Mosaic's local API only answers the Mosaic app." }, { status: 401 });
  return NextResponse.next();
}

export const config = {
  matcher: "/api/:path*",
};
