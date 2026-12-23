import assert from "node:assert/strict";
import { test } from "node:test";
import {
  codeMail,
  deletedMail,
  inviteMail,
  keyAddedMail,
  ocLinkedMail,
} from "../server/auth/mail.ts";

const O = "https://cohold.space";

test("an invitation escapes what the inviter typed and links the one invitation", () => {
  const link = `${O}/invite/${"t".repeat(32)}`;
  const m = inviteMail(
    "b@example.com",
    { from: `Ada <img src=x onerror=alert(1)> & "Co"`, venture: "Harbor <b>Tools</b>", link },
    O,
    "invite-1",
  );
  assert.ok(!m.html.includes("<img src=x"), "a tag in a name must not reach the mail as HTML");
  assert.ok(m.html.includes("Ada &lt;img src=x onerror=alert(1)&gt; &amp; &quot;Co&quot;"));
  assert.ok(m.html.includes("Harbor &lt;b&gt;Tools&lt;/b&gt;"));
  // The button and the fallback both open the invitation, and nothing else is linked but the site.
  const hrefs = [...m.html.matchAll(/href="([^"]+)"/g)].map((x) => x[1]);
  assert.deepEqual([...new Set(hrefs)].sort(), [O, link].sort());
  assert.ok(m.text.includes(link));
  assert.equal(m.subject, "Co-found Harbor <b>Tools</b> on Cohold");
  assert.equal(m.key, "invite-1");
});

test("every message carries its plain text, its site, and no old paper colours", () => {
  const all = [
    codeMail("a@example.com", "482913", O, "k1"),
    keyAddedMail("a@example.com", { address: `bc1q${"a".repeat(38)}`, kind: "passkey" }, O, "k2"),
    ocLinkedMail("a@example.com", "did:oc:0123456789abcdef0123456789abcdef", O, "k3"),
    deletedMail("a@example.com", O, "k4"),
  ];
  const [code, key, oc, gone] = all;
  assert.ok(code?.html.includes(">482913<") && code.text.includes("482913"));
  assert.equal(code?.subject, "482913 is your Cohold sign-in code");
  assert.ok(key?.html.includes(`bc1q${"a".repeat(38)}`) && key.html.includes("a passkey"));
  assert.ok(key?.html.includes(`href="${O}/key"`));
  assert.ok(oc?.html.includes("did:oc:0123456789abcdef0123456789abcdef"));
  // The receipt for a deleted account links nowhere but the site: there is no account to open.
  assert.equal(gone?.subject, "Your Cohold account is deleted.");
  assert.deepEqual(
    [...new Set([...(gone?.html ?? "").matchAll(/href="([^"]+)"/g)].map((x) => x[1]))],
    [O],
  );
  assert.ok(gone?.text.includes("same passkey or wallet"));
  for (const m of all) {
    assert.ok(m.html.includes("Sent by"), m.subject);
    assert.ok(m.text.length > 40, m.subject);
    for (const old of ["#efebe2", "#f8f6f0", "Newsreader", "border-radius"])
      assert.ok(!m.html.includes(old), `${m.subject} still has ${old}`);
  }
});
