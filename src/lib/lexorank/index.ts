const MAX_DECIMALS = 18;

type Fraction = {
  numerator: bigint;
  denominator: bigint;
};

const TEN = 10n;

function pow10(exp: number): bigint {
  return TEN ** BigInt(exp);
}

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

function parseRank(value?: string): Fraction | null {
  if (!value) return null;
  const text = value.trim();
  if (!text || Number.isNaN(Number(text))) return null;

  if (text.includes(".")) {
    const [integerPart, decimalPart] = text.split(".");
    const decimals = decimalPart ?? "";
    const normalized = `${integerPart}${decimals}`;
    const denominator = pow10(decimals.length);
    const numerator = BigInt(normalized);
    return { numerator, denominator };
  }

  return { numerator: BigInt(text), denominator: 1n };
}

function reduce(f: Fraction): Fraction {
  const divisor = gcd(f.numerator, f.denominator);
  return {
    numerator: f.numerator / divisor,
    denominator: f.denominator / divisor
  };
}

function toString(value: Fraction): string {
  const fraction = reduce(value);
  if (fraction.denominator === 1n) {
    return fraction.numerator.toString();
  }

  const fracDigits = fraction.denominator.toString().length - 1;
  const padded = fraction.numerator.toString().padStart(fracDigits + 1, "0");
  const head = padded.slice(0, -fracDigits) || "0";
  const tail = padded.slice(-fracDigits).replace(/0+$/, "");
  return tail ? `${head}.${tail}` : head;
}

export function rankStringToDecimal(value: string): number {
  return Number(value);
}

export function getInitialRank(): string {
  return "1";
}

export function rankBefore(first: string): string {
  const left = parseRank(first);
  if (!left) return getInitialRank();
  const num = left.numerator - 1n;
  return num < 0n ? `0.${"0".repeat(12)}1` : num.toString();
}

export function rankAfter(last: string): string {
  const right = parseRank(last);
  if (!right) return "2";
  return (right.numerator + right.denominator).toString();
}

export function rankBetween(before?: string, after?: string): string {
  const left = parseRank(before);
  const right = parseRank(after);

  if (!left && !right) {
    return getInitialRank();
  }

  if (!left) {
    if (!right) return "1";
    const maxScale = right.denominator;
    const scaled = right.numerator;
    const numerator = scaled;
    const denominator = maxScale * 2n;
    return toString(reduce({ numerator, denominator }));
  }

  if (!right) {
    return toString({ numerator: left.numerator + left.denominator, denominator: left.denominator });
  }

  const scale = right.denominator > left.denominator ? right.denominator : left.denominator;
  const leftScaled = left.numerator * (scale / left.denominator);
  const rightScaled = right.numerator * (scale / right.denominator);

  if (leftScaled >= rightScaled) {
    // If ordering got corrupted, force stable recovery with a deterministic midpoint.
    const fallbackLeft = left.denominator >= right.denominator ? left.numerator : right.numerator;
    const fallbackRight = left.denominator >= right.denominator ? right.numerator : left.numerator;
    const safe = (fallbackLeft + fallbackRight) / 2n;
    return safe.toString();
  }

  const midNumerator = leftScaled + rightScaled;
  const midDenominator = 2n * scale;
  const reduced = reduce({
    numerator: midNumerator,
    denominator: midDenominator
  });
  return toString(reduced);
}

export function needsRebalance(value: string): boolean {
  if (!value.includes(".")) return false;
  const decimals = value.split(".")[1];
  return decimals.length > MAX_DECIMALS;
}

export function rebalance(ranks: string[]): string[] {
  return ranks.map((_, index) => `${index + 1}`);
}
