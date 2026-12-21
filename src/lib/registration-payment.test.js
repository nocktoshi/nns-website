import { describe, expect, it } from "vitest";
import {
  PrivateKey,
  TxBuilder,
  deriveMasterKeyFromMnemonic,
  hashPublicKey,
  hashU64,
  nockchainTxOutputs,
  nockchainTxToRawTx,
  noteToProtobuf,
  rawTxFromProtobuf,
  rawTxToProtobuf,
  rawTxTotalFees,
  rawTxV1ToNockchainTx,
  txEngineSettingsV1BythosDefault,
} from "@nockchain/rose-ts";
import { buildRegistrationPayment, txIdOfSigned } from "./registration-payment";

const NICKS = 65536n;
const PAYMENT = "8s29XUK8Do7QWt2MHfPdd1gDSta6db4c3bQrxP1YdJNfXpL3WPzTT5";
const GIFT = 500n * NICKS;

const payer = hashPublicKey(
  deriveMasterKeyFromMnemonic(
    "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about",
    ""
  ).publicKey
);

function protoNote(nock, i) {
  return noteToProtobuf({
    version: 1,
    origin_page: 0,
    name: { first: hashU64(BigInt(i + 1)), last: hashU64(BigInt(1000 + i)) },
    note_data: [],
    assets: String(nock * NICKS),
  });
}

function built(notes, who = payer) {
  const payment = buildRegistrationPayment({
    notes,
    amountNicks: GIFT,
    payer: who,
    recipient: PAYMENT,
  });
  const tx = rawTxV1ToNockchainTx(rawTxFromProtobuf(payment.protobuf));
  const raw = nockchainTxToRawTx(tx);
  const fee = BigInt(rawTxTotalFees(raw));
  const outputs = nockchainTxOutputs(tx, 0, txEngineSettingsV1BythosDefault()).map((note) =>
    BigInt(note.assets)
  );
  return { payment, fee, outputs, raw };
}

describe("buildRegistrationPayment", () => {
  it("spends the smallest note that covers 500 NOCK and charges under 4 NOCK", () => {
    const { payment, fee, outputs } = built([
      protoNote(20000n, 0),
      protoNote(100n, 1),
      protoNote(600n, 2),
    ]);

    expect(payment.inputNotes).toHaveLength(1);
    expect(payment.inputNotes[0].note_version.V1.assets.value).toBe(String(600n * NICKS));
    expect(fee > 3n * NICKS && fee < 4n * NICKS).toBe(true);
    expect(outputs).toContain(GIFT);
    expect(outputs.reduce((sum, n) => sum + n, 0n) + fee).toBe(600n * NICKS);
    expect(JSON.stringify(payment.protobuf)).not.toContain("memo");
    const seeds = payment.protobuf.spends.flatMap(
      (entry) => entry.spend.spend_kind.Witness.seeds
    );
    expect(seeds.length).toBeGreaterThan(0);
    for (const seed of seeds) {
      expect(seed).not.toHaveProperty("output_source");
    }
  });

  it("charges about 3.7 NOCK when the payer is the treasury address", () => {
    const { fee, outputs } = built([protoNote(20000n, 0)], PAYMENT);
    expect(fee > 3n * NICKS && fee < 4n * NICKS).toBe(true);
    expect(outputs).toEqual([20000n * NICKS - fee]);
    expect(outputs[0]).toBeGreaterThanOrEqual(GIFT);
  });

  it("does not take the network fee out of a 500 NOCK treasury payment", () => {
    const { payment, outputs } = built([protoNote(500n, 0), protoNote(20000n, 1)], PAYMENT);
    expect(payment.inputNotes[0].note_version.V1.assets.value).toBe(String(20000n * NICKS));
    expect(outputs.some((amount) => amount >= GIFT)).toBe(true);

    expect(() => built([protoNote(500n, 0)], PAYMENT)).toThrow(/insufficient/i);
  });

  it("uses the signed transaction id, which is not the unsigned builder id", async () => {
    const ext = deriveMasterKeyFromMnemonic(
      "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about",
      ""
    );
    const payment = buildRegistrationPayment({
      notes: [protoNote(600n, 0)],
      amountNicks: GIFT,
      payer,
      recipient: PAYMENT,
    });
    const builder = TxBuilder.fromRawTx(
      rawTxFromProtobuf(payment.protobuf),
      txEngineSettingsV1BythosDefault()
    );
    await builder.sign(PrivateKey.fromBytes(ext.privateKey));
    const signed = builder.build();
    const signedPb = rawTxToProtobuf(nockchainTxToRawTx(signed));

    expect(signed.id).not.toBe(payment.txId);
    expect(txIdOfSigned(signedPb)).toBe(signed.id);
  });
});
