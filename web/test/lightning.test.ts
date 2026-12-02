/**
 * The invoice reader against the BOLT 11 specification's own examples, and the proof-of-payment
 * check. Run: node --conditions=react-server --test test/*.test.ts
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { decodeBolt11, parseLightningAddress, provesPayment } from "../server/lightning.ts";

const HASH = "0001020304050607080900010203040506070809000102030405060708090102";

test("an invoice with no amount: the payment hash, time and default expiry", () => {
  const inv = decodeBolt11(
    "lnbc1pvjluezsp5zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygspp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdpl2pkx2ctnv5sxxmmwwd5kgetjypeh2ursdae8g6twvus8g6rfwvs8qun0dfjkxaq9qrsgq357wnc5r2ueh7ck6q93dj32dlqnls087fxdwk8qakdyafkq3yap9us6v52vjjsrvywa6rt52cm9r9zqt8r2t7mlcwspyetp5h2tztugp9lfyql",
  );
  assert.equal(inv.amountMsat, null);
  assert.equal(inv.paymentHash, HASH);
  assert.equal(inv.createdAt, 1496314658);
  assert.equal(inv.expirySec, 3600);
  assert.equal(inv.descriptionHash, null);
});

test("2500u is 250,000 sats, and the x field sets the expiry", () => {
  const inv = decodeBolt11(
    "lnbc2500u1pvjluezsp5zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygspp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdq5xysxxatsyp3k7enxv4jsxqzpu9qrsgquk0rl77nj30yxdy8j9vdx85fkpmdla2087ne0xh8nhedh8w27kyke0lp53ut353s06fv3qfegext0eh0ymjpf39tuven09sam30g4vgpfna3rh",
  );
  assert.equal(inv.amountMsat, 250_000_000n);
  assert.equal(inv.expirySec, 60);
  assert.equal(inv.paymentHash, HASH);
});

test("20m with a description hash", () => {
  const inv = decodeBolt11(
    "lnbc20m1pvjluezsp5zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygspp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqhp58yjmdan79s6qqdhdzgynm4zwqd5d7xmw5fk98klysy043l2ahrqs9qrsgq7ea976txfraylvgzuxs8kgcw23ezlrszfnh8r6qtfpr6cxga50aj6txm9rxrydzd06dfeawfk6swupvz4erwnyutnjq7x39ymw6j38gp7ynn44",
  );
  assert.equal(inv.amountMsat, 2_000_000_000n);
  assert.equal(
    inv.descriptionHash,
    createHash("sha256")
      .update(
        "One piece of chocolate cake, one icecream cone, one pickle, one slice of swiss cheese, one slice of salami, one lollypop, one piece of cherry pie, one sausage, one cupcake, and one slice of watermelon",
      )
      .digest("hex"),
  );
});

test("pico-bitcoin amounts become millisats", () => {
  const inv = decodeBolt11(
    "lnbc9678785340p1pwmna7lpp5gc3xfm08u9qy06djf8dfflhugl6p7lgza6dsjxq454gxhj9t7a0sd8dgfkx7cmtwd68yetpd5s9xar0wfjn5gpc8qhrsdfq24f5ggrxdaezqsnvda3kkum5wfjkzmfqf3jkgem9wgsyuctwdus9xgrcyqcjcgpzgfskx6eqf9hzqnteypzxz7fzypfhg6trddjhygrcyqezcgpzfysywmm5ypxxjemgw3hxjmn8yptk7untd9hxwg3q2d6xjcmtv4ezq7pqxgsxzmnyyqcjqmt0wfjjq6t5v4khxsp5zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygsxqyjw5qcqp2rzjq0gxwkzc8w6323m55m4jyxcjwmy7stt9hwkwe2qxmy8zpsgg7jcuwz87fcqqeuqqqyqqqqlgqqqqn3qq9q9qrsgqrvgkpnmps664wgkp43l22qsgdw4ve24aca4nymnxddlnp8vh9v2sdxlu5ywdxefsfvm0fq3sesf08uf6q9a2ke0hc9j6z6wlxg5z5kqpu2v9wz",
  );
  assert.equal(inv.amountMsat, 967_878_534n);
});

test("testnet invoices and invoices with no payment hash are refused", () => {
  assert.throws(
    () =>
      decodeBolt11(
        "lntb20m1pvjluezsp5zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygshp58yjmdan79s6qqdhdzgynm4zwqd5d7xmw5fk98klysy043l2ahrqspp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqfpp3x9et2e20v6pu37c5d9vax37wxq72un989qrsgqdj545axuxtnfemtpwkc45hx9d2ft7x04mt8q7y6t0k2dge9e7h8kpy9p34ytyslj3yu569aalz2xdk8xkd7ltxqld94u8h2esmsmacgpghe9k8",
      ),
    /mainnet/,
  );
  assert.throws(
    () =>
      decodeBolt11(
        "lnbc25m1pvjluezdq5vdhkven9v5sxyetpdeessp5zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygs9q5sqqqqqqqqqqqqqqqqsgqjy08jd52dtj25pefkh0enc54lxtjtr8wnum2msrq2d8uztp9vhhpccq93ljpff0kkjgzkzcp2czlyenjphf6upazjlc8uxw7za0ynusqrfhg8u",
      ),
    /payment hash/,
  );
  assert.throws(() => decodeBolt11("not an invoice"), /not a Lightning invoice/);
});

test("only a preimage that hashes to the payment hash proves payment", () => {
  const preimage = "00".repeat(32);
  const hash = createHash("sha256").update(Buffer.from(preimage, "hex")).digest("hex");
  assert.equal(provesPayment(preimage, hash), true);
  assert.equal(provesPayment("11".repeat(32), hash), false);
  assert.equal(provesPayment("zz", hash), false);
  assert.equal(provesPayment(undefined, hash), false);
});

test("Lightning addresses are lowercased and must look like name@domain", () => {
  assert.equal(parseLightningAddress(" Founders@Example.com "), "founders@example.com");
  assert.equal(parseLightningAddress("no-domain"), null);
  assert.equal(parseLightningAddress("a@localhost"), null);
  assert.equal(parseLightningAddress("a@b@c.com"), null);
});
