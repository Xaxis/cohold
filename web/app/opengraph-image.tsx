import { ImageResponse } from "next/og";
import { OG_SIZE, OgCard, ogFonts } from "@/components/OgCard";

export const alt = "Cohold: the cap table nobody can quietly edit";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  return new ImageResponse(
    <OgCard
      kicker="Ownership, signed"
      title="The cap table nobody can quietly edit."
      sub="Shares, charter and votes your owners sign with Bitcoin keys."
      hex="c0401d0000000000000000000000000000000000000000000000000000000000"
    />,
    { ...OG_SIZE, fonts: await ogFonts() },
  );
}
