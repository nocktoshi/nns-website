import { describe, expect, it, vi } from "vitest";
import {
  hashPublicKey,
  deriveMasterKeyFromMnemonic,
  hashU64,
  noteToProtobuf,
  rawTxFromProtobuf,
} from "@nockchain/rose-ts";
import { buildRegistrationPayment } from "@/lib/registration-payment";
import { createIrisProviderWrapper } from "./use-wallet";

const NICKS = 65536n;
const PAYMENT = "8s29XUK8Do7QWt2MHfPdd1gDSta6db4c3bQrxP1YdJNfXpL3WPzTT5";
const payer = hashPublicKey(
  deriveMasterKeyFromMnemonic(
    "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about",
    ""
  ).publicKey
);

function paymentProtobuf() {
  return buildRegistrationPayment({
    notes: [
      noteToProtobuf({
        version: 1,
        origin_page: 0,
        name: { first: hashU64(1n), last: hashU64(1000n) },
        note_data: [],
        assets: String(600n * NICKS),
      }),
    ],
    amountNicks: 500n * NICKS,
    payer,
    recipient: PAYMENT,
  });
}

describe("Iris provider signing", () => {
  it("signs current Iris through nock_signTx so the wallet can initialize wasm first", async () => {
    const payment = paymentProtobuf();
    const nockchain = {
      api: "1.0.0",
      request: vi.fn(async ({ params }) => ({ tx: params.tx })),
    };
    const wallet = createIrisProviderWrapper(nockchain);

    const signed = await wallet.signRawTx({
      rawTx: payment.protobuf,
      notes: payment.inputNotes,
      spendConditions: payment.spendConditions,
    });

    expect(nockchain.request).toHaveBeenCalledOnce();
    const request = nockchain.request.mock.calls[0][0];
    expect(request.method).toBe("nock_signTx");
    expect(request.api).toBe("1.0.0");
    expect(request.params.tx.version).toBe(1);
    expect(rawTxFromProtobuf(signed).spends.length).toBeGreaterThan(0);
  });

  it("keeps nock_signRawTx for older Iris wallets", async () => {
    const payment = paymentProtobuf();
    const nockchain = {
      request: vi.fn(async () => payment.protobuf),
    };
    const wallet = createIrisProviderWrapper(nockchain);

    await wallet.signRawTx({
      rawTx: payment.protobuf,
      notes: payment.inputNotes,
      spendConditions: payment.spendConditions,
    });

    expect(nockchain.request).toHaveBeenCalledWith({
      method: "nock_signRawTx",
      params: [
        {
          rawTx: payment.protobuf,
          notes: payment.inputNotes,
          spendConditions: payment.spendConditions,
        },
      ],
    });
  });
});
