import assert from "node:assert/strict";
import { test } from "node:test";
import { badgeSvg } from "../lib/badge.ts";

const id = "a".repeat(64);

test("the badge says what the register says, and a name can't break out of the SVG", () => {
  const svg = badgeSvg({
    id,
    name: `Evil <script>"x"</script>`,
    owners: 1,
    formed: 978608,
    theme: "light",
  });
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.ok(!svg.includes("<script>"));
  assert.match(svg, /1 owner · formed at block 978,608/);
  assert.match(svg, /&lt;script&gt;/);
  const many = badgeSvg({ id, name: "Demo Co.", owners: 3, formed: 1, theme: "dark" });
  assert.match(many, /3 owners/);
  assert.match(many, /#cda95f/);
  // The seal is drawn from the venture's id: another id, another seal.
  const other = badgeSvg({
    id: "b".repeat(64),
    name: "Demo Co.",
    owners: 3,
    formed: 1,
    theme: "dark",
  });
  assert.notEqual(many, other);
});
