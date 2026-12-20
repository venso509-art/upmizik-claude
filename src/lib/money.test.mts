// Run with: node --test src/lib/money.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { formatMicroUSD } from "./money.ts";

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
