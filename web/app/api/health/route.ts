import { pg } from "@/server/db";

export async function GET() {
  const [r] = await pg()<{ ok: number }[]>`select 1 as ok`;
  return Response.json(
    { ok: r?.ok === 1, build: process.env.COHOLD_BUILD ?? "dev" },
    { headers: { "cache-control": "no-store" } },
  );
}
