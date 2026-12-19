/**
 * The API only enforces basic leverage bounds (1 … 50); the engine applies the
 * per-market cap from maintenance margin and is the authority.
 */
import { describe, expect, it } from "bun:test";
import { CreateOrderSchema } from "../src/schemas";

const order = (leverage: string) => ({
  type: "LIMIT",
  marketId: "btc-perp",
  side: "LONG",
  leverage,
  qty: "1",
  price: "100",
  userId: "u1",
});

describe("CreateOrderSchema leverage bounds", () => {
  it.each(["1", "10", "50"])("should accept %sx", (lev) => {
    expect(CreateOrderSchema.safeParse(order(lev)).success).toBe(true);
  });

  it.each(["0", "51", "1000", "-1", "2.5"])("should reject %sx", (lev) => {
    expect(CreateOrderSchema.safeParse(order(lev)).success).toBe(false);
  });
});
