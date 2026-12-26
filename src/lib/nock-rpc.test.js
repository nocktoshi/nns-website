import { afterEach, describe, expect, it, vi } from "vitest";
import {
  hashPublicKey,
  deriveMasterKeyFromMnemonic,
  hashU64,
  noteToProtobuf,
} from "@nockchain/rose-ts";
import { buildRegistrationPayment } from "@/lib/registration-payment";
import { createNockRpcClient } from "@/lib/nock-rpc";

const NICKS = 65536n;
const PAYMENT = "8s29XUK8Do7QWt2MHfPdd1gDSta6db4c3bQrxP1YdJNfXpL3WPzTT5";
const FIRST_NAME = "9vXqzHoeNn6RvZVrrs2SJuCAMmaWYcAn6YoF7ch7ALEt3KbCjtLuoC4";

function paymentProtobuf() {
  const payer = hashPublicKey(
    deriveMasterKeyFromMnemonic(
      "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about",
      ""
    ).publicKey
  );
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
  }).protobuf;
}

function grpcFrame(message) {
  const out = new Uint8Array(5 + message.length);
  out[0] = 0;
  out[1] = (message.length >>> 24) & 0xff;
  out[2] = (message.length >>> 16) & 0xff;
  out[3] = (message.length >>> 8) & 0xff;
  out[4] = message.length & 0xff;
  out.set(message, 5);
  return out;
}

describe("createNockRpcClient", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads a native gRPC WalletGetBalance body from rpc.nockchain.net", async () => {
    // Minimal WalletGetBalanceResponse { balance: { notes: [] } } is not
    // enough: the decoder requires a balance oneof. Field 1, empty balance.
    const balanceResponse = Uint8Array.of(0x0a, 0x00);
    const fetchMock = vi.fn(async () => {
      return new Response(grpcFrame(balanceResponse), {
        status: 200,
        headers: { "content-type": "application/grpc+proto" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const client = createNockRpcClient("https://rpc.nockchain.net");
    const balance = await client.getBalanceByFirstName(FIRST_NAME);

    expect(balance.notes).toEqual([]);
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      "https://rpc.nockchain.net/nockchain.public.v2.NockchainService/WalletGetBalance"
    );
    expect(init.method).toBe("POST");
    expect(init.headers["content-type"]).toBe("application/grpc-web+proto");
  });

  it("sends a signed protobuf transaction", async () => {
    const ack = Uint8Array.of(0x0a, 0x00);
    const fetchMock = vi.fn(async () => {
      return new Response(grpcFrame(ack), {
        status: 200,
        headers: { "content-type": "application/grpc+proto" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const client = createNockRpcClient("https://rpc.nockchain.net");
    await expect(client.sendTransaction(paymentProtobuf())).resolves.toBe(
      "Transaction acknowledged"
    );

    const [url] = fetchMock.mock.calls[0];
    expect(url).toBe(
      "https://rpc.nockchain.net/nockchain.public.v2.NockchainService/WalletSendTransaction"
    );
  });
});
