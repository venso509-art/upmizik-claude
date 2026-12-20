// Payout money is stored as integer micro-dollars (1 USD = 1,000,000).
// Never do float math on money: only convert to a display string at the very end.
// (BigInt(...) instead of 0n literals: the project's TypeScript target is below ES2020.)

export const MICRO_PER_USD = 1_000_000;

const ZERO = BigInt(0);
const ONE = BigInt(1);
const MILLION = BigInt(1_000_000);
const HUNDRED = BigInt(100);
const FIFTY = BigInt(50);
const TEN_THOUSAND = BigInt(10_000);
const FIVE_THOUSAND = BigInt(5_000);

// "$0.0032" for one stream, "$0.8000" for 250 streams, "$1,234.57" for larger amounts.
// Under $1 we keep 4 decimals so an artist sees the amount move from the very first stream.
export function formatMicroUSD(micro: number | bigint | string | null | undefined): string {
  const n = BigInt(micro ?? 0);
  const neg = n < ZERO;
  const abs = neg ? -n : n;
  const dollars = abs / MILLION;
  const rest = abs % MILLION; // 0..999,999 micro
  let out: string;
  if (dollars === ZERO) {
    // 4 decimals = units of 100 micro, rounded half up
    const tenThousandths = (rest + FIFTY) / HUNDRED;
    out = tenThousandths >= TEN_THOUSAND ? "$1.00" : `$0.${tenThousandths.toString().padStart(4, "0")}`;
  } else {
    // 2 decimals = units of 10,000 micro, rounded half up
    let cents = (rest + FIVE_THOUSAND) / TEN_THOUSAND;
    let whole = dollars;
    if (cents >= HUNDRED) {
      whole += ONE;
      cents -= HUNDRED;
    }
    out = `$${whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents.toString().padStart(2, "0")}`;
  }
  return neg ? `-${out}` : out;
}

// Parse what an admin types ("3.20", "100", "1,250.5", "$20") into micro-dollars,
// with string math only (no float). Returns null when the text is not a valid,
// non-negative amount with at most 6 decimals.
// A comma is accepted only as a thousands separator in its strict form ("1,250.50");
// anything else with a comma ("25,50") is refused, never silently dropped.
export function parseUsdToMicro(text: string): number | null {
  let clean = text.trim().replace(/^\$/, "");
  if (clean.includes(",")) {
    if (!/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(clean)) return null;
    clean = clean.replace(/,/g, "");
  }
  const m = /^(\d{1,9})(?:\.(\d{0,6}))?$/.exec(clean);
  if (!m) return null;
  const whole = BigInt(m[1]);
  const frac = BigInt((m[2] ?? "").padEnd(6, "0"));
  return Number(whole * MILLION + frac);
}

// Plain decimal string of a micro-dollar amount for form fields: 3200000 -> "3.2", 20000000 -> "20"
export function microToUsdInput(micro: number | bigint | string): string {
  const n = BigInt(micro);
  const whole = n / MILLION;
  const frac = (n % MILLION).toString().padStart(6, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole.toString();
}
