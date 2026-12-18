import { describe, expect, it, vi } from "vitest";
import { NockchainProvider } from "@nockchain/sdk";
import { announceNockWallet, discoverNockWallet, wrapInjectedProvider, NOCK_WALLET_RDNS } from "./eip6963-wallets";

describe("Nock Wallet EIP-6963 discovery", () => {
  it("finds a provider that announces io.nockwallet", () => {
    const provider = { request: vi.fn() };
    window.addEventListener("eip6963:requestProvider", () => {
      window.dispatchEvent(
        new CustomEvent("eip6963:announceProvider", {
          detail: {
            info: { uuid: "u", name: "Nock Wallet", icon: "", rdns: NOCK_WALLET_RDNS },
            provider,
          },
        })
      );
    });

    expect(discoverNockWallet()).toBe(provider);
  });

  it("asks the announced provider to sign a raw transaction", async () => {
    const injected = { request: vi.fn().mockResolvedValue(new Uint8Array([1])) };
    const wallet = wrapInjectedProvider(injected);
    const rawTx = { toProtobuf: () => ({ version: { value: "1" } }) };

    await wallet.signRawTx({ rawTx, notes: [], spendConditions: [] });

    expect(injected.request).toHaveBeenCalledWith({
      method: "nock_signRawTx",
      params: [
        {
          rawTx: { version: { value: "1" } },
          notes: [],
          spendConditions: [],
        },
      ],
    });
  });

  it("announces Nock Wallet from this page without an extension", () => {
    announceNockWallet();
    const match = NockchainProvider.discoverProviders().find(
      (item) => item?.info?.uuid === "6f1c2a40-9c3e-4b7a-8d2e-1a0b9c8d7e6f"
    );
    expect(match?.info?.rdns).toBe(NOCK_WALLET_RDNS);
    expect(typeof match?.provider?.request).toBe("function");
  });
});
