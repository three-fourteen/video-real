import { isAdmin } from "@/server/auth/admin";
import { serveStoredFile } from "@/server/media/serve";
import { storage } from "@/server/storage";

/**
 * Streams media from local storage. Never exposes data/ directly:
 * only an admin session may read files. Rater access (scoped to the
 * videos of their eval run) is added with rater links in T19.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/media/[...key]">) {
  if (!(await isAdmin())) return new Response("Not found", { status: 404 });
  const { key } = await ctx.params;
  return serveStoredFile(storage(), key.join("/"), request.headers.get("range"));
}
