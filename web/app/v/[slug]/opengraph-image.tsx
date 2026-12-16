import { ImageResponse } from "next/og";
import { fmt } from "@/components/format";
import { OG_SIZE, OgCard, ogFonts } from "@/components/OgCard";
import { ventureView } from "@/server/register/store";
import { findVenture } from "@/server/ventures";

export const alt = "A venture's register on Cohold";
export const size = OG_SIZE;
export const contentType = "image/png";

/** A shared venture link shows its name, its seal and who holds what, from the register. */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const v = await findVenture((await params).slug);
  const view = v ? await ventureView(v.id) : null;
  const fonts = await ogFonts();
  if (!v || !view)
    return new ImageResponse(
      <OgCard
        kicker="Not on the register"
        title="No venture here."
        hex="0000000000000000000000000000000000000000000000000000000000000000"
      />,
      { ...OG_SIZE, fonts },
    );
  const s = view.now;
  return new ImageResponse(
    <OgCard
      kicker={`Register No. ${v.id.slice(0, 8)}`}
      title={v.name}
      sub={v.tagline || null}
      hex={v.id}
      owners={s.holders.map((h) => ({
        name: h.names[0] ?? `${h.address.slice(0, 8)}…`,
        share: h.outstanding,
      }))}
      foot={s.formed > 0 ? `formed at block ${fmt(s.formed)}` : undefined}
    />,
    { ...OG_SIZE, fonts },
  );
}
