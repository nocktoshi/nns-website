import { describe, expect, it } from "vitest";
import { hashU64 } from "@nockchain/rose-ts";
import { buildV0MigrationTx } from "./v0-migrate";

const DEST = "8s29XUK8Do7QWt2MHfPdd1gDSta6db4c3bQrxP1YdJNfXpL3WPzTT5";
const NICKS = 65536n;

function v0Note(assets, i = 1) {
  return {
    inner: { version: 0, origin_page: 1, timelock: { tim: null } },
    name: { first: hashU64(BigInt(i)), last: hashU64(BigInt(100 + i)) },
    sig: { m: 1, pubkeys: [] },
    source: { hash: hashU64(3n), is_coinbase: false },
    assets: String(assets),
  };
}

describe("buildV0MigrationTx", () => {
  it("builds unsigned legacy spends that sweep v0 notes to the destination", () => {
    const notes = [v0Note(10n * NICKS, 1), v0Note(20n * NICKS, 2)];
    const payment = buildV0MigrationTx({ notes, destinationPkh: DEST });
    const spends = payment.protobuf.spends;

    expect(spends).toHaveLength(2);
    expect(payment.protobuf.id).toBeTruthy();
    let gifts = 0n;
    let fees = 0n;
    for (const entry of spends) {
      const spend = entry.spend.spend_kind.Legacy;
      expect(spend).toBeTruthy();
      fees += BigInt(spend.fee.value);
      for (const seed of spend.seeds) gifts += BigInt(seed.gift.value);
    }
    expect(fees).toBe(payment.fee);
    expect(gifts + fees).toBe(30n * NICKS);
  });

  it("rejects a sweep that cannot cover the fee", () => {
    expect(() =>
      buildV0MigrationTx({ notes: [v0Note(1n)], destinationPkh: DEST })
    ).toThrow(/fee/i);
  });
});
