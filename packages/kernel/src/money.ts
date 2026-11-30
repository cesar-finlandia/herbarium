export interface Money {
  currency: 'EUR' | 'USD' | 'PEN';
  amountMinor: number;
}

export const MICROS_PER_UNIT = 1_000_000;

export function dollarsToMicros(dollars: number): number {
  return Math.round(dollars * MICROS_PER_UNIT);
}

export function microsFromAmountMinor(amountMinor: number): number {
  return amountMinor * 10000;
}
