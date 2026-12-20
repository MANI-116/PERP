/**
 * The API only enforces basic leverage bounds (1 … 50); the engine applies the
 * per-market cap from maintenance margin and is the authority.
 */
import { describe, expect, it } from 'bun:test';
import { CreateOrderSchema } from '../src/schemas';

const order = (leverage: string) => ({
  type: 'LIMIT',
  marketId: 'btc-perp',
  side: 'LONG',
  leverage,
  qty: '1',
  price: '100',
  userId: 'u1',
});

describe('CreateOrderSchema leverage bounds', () => {
  it.each(['1', '10', '50'])('should accept %sx', (lev) => {
    expect(CreateOrderSchema.safeParse(order(lev)).success).toBe(true);
  });

  it.each(['0', '51', '1000', '-1', '2.5'])('should reject %sx', (lev) => {
    expect(CreateOrderSchema.safeParse(order(lev)).success).toBe(false);
  });
});

/**
 * qty is a decimal coin string with at most 8 decimals (QTY_SCALE = 1e8 base units per coin).
 * The API keeps it as that string; the engine converts it exactly with parseQty.
 */
describe('CreateOrderSchema qty', () => {
  const withQty = (qty: unknown) => ({ ...order('10'), qty });

  it.each(['1', '0.05', '0.00000001', '12.5', '0.12345678', '100'])('should accept %s coins', (qty) => {
    const parsed = CreateOrderSchema.safeParse(withQty(qty));
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.qty).toBe(qty);
  });

  it.each([
    ['0.000000001', 'more than 8 decimals'],
    ['0', 'zero'],
    ['0.0', 'zero'],
    ['-1', 'negative'],
    ['1e3', 'exponent'],
    ['1.', 'dangling point'],
    ['.5', 'no whole part'],
    [' 1', 'whitespace'],
    ['', 'empty'],
    [1, 'a number, not a string'],
  ])('should reject %p (%s)', (qty) => {
    expect(CreateOrderSchema.safeParse(withQty(qty)).success).toBe(false);
  });
});
