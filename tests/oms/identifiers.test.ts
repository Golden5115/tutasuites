import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  allocateNextOrderNumber,
  allocateUniquePickupToken,
  formatLagosDateTime,
  formatOrderNumber,
  generateOpaqueTrackingToken,
  generatePaymentReference,
  getLagosYear,
  toLagosDateKey,
  type PickupTokenStore,
  type SequenceExecutor,
} from "../../src/lib/oms/identifiers";

describe("OMS Atomic Identifiers, Timezone Formatting & Tokens", () => {
  it("formats Africa/Lagos date keys accurately across UTC midnight boundaries", () => {
    // 23:30 UTC on 2026-11-13 is 00:30 WAT on 2026-11-14
    const boundary = new Date("2026-11-13T23:30:00.000Z");
    assert.equal(toLagosDateKey(boundary), "2026-11-14");
    assert.equal(getLagosYear(new Date("2026-12-31T23:15:00.000Z")), 2027);
    assert.ok(formatLagosDateTime(boundary).length > 5);
  });

  it("formats padded sequential order numbers deterministically", () => {
    assert.equal(formatOrderNumber(2026, 1), "TGG-2026-0001");
    assert.equal(formatOrderNumber(2026, 42), "TGG-2026-0042");
    assert.equal(formatOrderNumber(2026, 10005), "TGG-2026-10005");
  });

  it("generates collision-free sequential order numbers under concurrent allocation", async () => {
    const counters = new Map<number, number>();
    const tx: SequenceExecutor = {
      async $queryRawUnsafe<T = unknown>(_query: string, ...values: unknown[]): Promise<T> {
        const year = Number(values[0]);
        const next = (counters.get(year) ?? 0) + 1;
        counters.set(year, next);
        return [{ lastValue: next }] as unknown as T;
      },
    };

    const fixedDate = new Date("2026-06-15T12:00:00.000Z");
    const generated = await Promise.all(
      Array.from({ length: 50 }, () => allocateNextOrderNumber(tx, fixedDate)),
    );

    const unique = new Set(generated);
    assert.equal(unique.size, 50);
    assert.equal(generated[0], "TGG-2026-0001");
    assert.equal(generated[49], "TGG-2026-0050");
  });

  it("retries daily pickup token generation upon collision and returns #TGG-XXXX format", async () => {
    let lookupCalls = 0;
    const store: PickupTokenStore = {
      grabAndGoOrder: {
        async findFirst() {
          lookupCalls += 1;
          // Simulate 5 collisions before finding a free daily counter slot
          return lookupCalls <= 5 ? { id: `existing_${lookupCalls}` } : null;
        },
      },
    };

    const res = await allocateUniquePickupToken(store, new Date("2026-11-13T10:00:00.000Z"));
    assert.equal(lookupCalls, 6);
    assert.equal(res.pickupTokenDate, "2026-11-13");
    assert.match(res.pickupToken, /^#TGG-\d{4}$/);
  });

  it("produces cryptographically strong opaque tracking tokens and payment references", () => {
    const tokens = new Set(Array.from({ length: 100 }, () => generateOpaqueTrackingToken()));
    assert.equal(tokens.size, 100);
    for (const token of tokens) {
      assert.ok(token.length >= 24);
      assert.match(token, /^[A-Za-z0-9_-]+$/);
    }

    const payRef = generatePaymentReference("TGGPAY");
    assert.match(payRef, /^TGGPAY-[A-Z0-9]+-[A-F0-9]{12}$/);
  });
});

