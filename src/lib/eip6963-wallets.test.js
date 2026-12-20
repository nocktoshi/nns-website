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

  it("rejects a raw transaction that cannot be decoded", async () => {
    const injected = { request: vi.fn(), prime: vi.fn().mockResolvedValue(undefined) };
    const wallet = wrapInjectedProvider(injected);
    await expect(
      wallet.signRawTx({
        rawTx: { version: { value: "1" } },
        notes: [],
        spendConditions: [],
      })
    ).rejects.toThrow(/RawTransaction/);
    expect(injected.request).not.toHaveBeenCalled();
  });

  it("signs a message through nock_signMessage", async () => {
    const injected = {
      request: vi.fn().mockResolvedValue({
        signature: { c: "c", s: "s" },
        publicKey: "pub",
      }),
      prime: vi.fn().mockResolvedValue(undefined),
    };
    const wallet = wrapInjectedProvider(injected);
    await expect(wallet.signMessage("hello")).resolves.toEqual({
      signature: { c: "c", s: "s" },
      publicKey: "pub",
    });
    expect(injected.request).toHaveBeenCalledWith({
      method: "nock_signMessage",
      params: { message: "hello" },
    });
  });

  it("fails a pending wallet request when the popup closes", async () => {
    const popup = { closed: false, focus: vi.fn(), postMessage: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(popup);
    announceNockWallet();
    const provider = NockchainProvider.discoverProviders().find(
      (item) => item?.info?.uuid === "6f1c2a40-9c3e-4b7a-8d2e-1a0b9c8d7e6f"
    )?.provider;
    const pending = provider.request({ method: "nock_connect" });
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://nockwallet.io",
        data: { __roseBridge: 1, kind: "ready" },
      })
    );
    await Promise.resolve();
    popup.closed = true;
    await expect(pending).rejects.toThrow(/window closed/);
    window.open.mockRestore();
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
