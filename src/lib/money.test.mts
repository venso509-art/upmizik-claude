// Run with: node --test src/lib/money.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { formatMicroUSD, microToUsdInput, parseUsdToMicro } from "./money.ts";

test("one stream at USD 3.20 / 1000 shows $0.0032", () => {
  assert.equal(formatMicroUSD(3200), "$0.0032");
});

test("250 streams show $0.8000 (under $1 keeps 4 decimals)", () => {
  assert.equal(formatMicroUSD(3200 * 250), "$0.8000");
});

test("zero and nullish", () => {
  assert.equal(formatMicroUSD(0), "$0.0000");
  assert.equal(formatMicroUSD(null), "$0.0000");
});

test("rounding under $1 and the $1 boundary", () => {
  assert.equal(formatMicroUSD(49), "$0.0000");
  assert.equal(formatMicroUSD(50), "$0.0001");
  assert.equal(formatMicroUSD(999_950), "$1.00");
});

test("dollars use 2 decimals and thousands separators", () => {
  assert.equal(formatMicroUSD(20_000_000), "$20.00");
  assert.equal(formatMicroUSD(19_999_999), "$20.00");
  assert.equal(formatMicroUSD(1_234_567_890), "$1,234.57");
  assert.equal(formatMicroUSD(1_995_000), "$2.00");
});

test("bigint and string inputs (Postgres bigint comes back as a string)", () => {
  assert.equal(formatMicroUSD(3200n), "$0.0032");
  assert.equal(formatMicroUSD("3200000"), "$3.20");
});

test("negative amounts (reversals)", () => {
  assert.equal(formatMicroUSD(-3200), "-$0.0032");
});

test("parseUsdToMicro reads admin input exactly", () => {
  assert.equal(parseUsdToMicro("3.20"), 3_200_000);
  assert.equal(parseUsdToMicro("100"), 100_000_000);
  assert.equal(parseUsdToMicro("$1,250.5"), 1_250_500_000);
  assert.equal(parseUsdToMicro("0.000001"), 1);
  assert.equal(parseUsdToMicro(" 20 "), 20_000_000);
  assert.equal(parseUsdToMicro("0.1"), 100_000); // no float drift
});

test("parseUsdToMicro rejects bad input", () => {
  assert.equal(parseUsdToMicro(""), null);
  assert.equal(parseUsdToMicro("-5"), null);
  assert.equal(parseUsdToMicro("abc"), null);
  assert.equal(parseUsdToMicro("1.0000001"), null);
  assert.equal(parseUsdToMicro("1e3"), null);
  // a French decimal comma must never turn 25,50 into 2550
  assert.equal(parseUsdToMicro("25,50"), null);
  assert.equal(parseUsdToMicro("1,25"), null);
  assert.equal(parseUsdToMicro("12,5000"), null);
});

test("microToUsdInput round-trips", () => {
  assert.equal(microToUsdInput(3_200_000), "3.2");
  assert.equal(microToUsdInput(20_000_000), "20");
  assert.equal(microToUsdInput("1"), "0.000001");
  assert.equal(parseUsdToMicro(microToUsdInput(123_456_789)), 123_456_789);
});
