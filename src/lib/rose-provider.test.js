import { describe, expect, it, vi } from "vitest";
import { ROSE_WALLET_RDNS, RoseWalletProvider } from "./rose-provider";

describe("RoseWalletProvider", () => {
  it("detects a Rose wallet announced on EIP-6963", () => {
    const injected = { request: vi.fn() };
    const announce = () => {
      window.dispatchEvent(
        new CustomEvent("eip6963:announceProvider", {
          detail: {
            info: { uuid: "rose", name: "Rose", icon: "", rdns: ROSE_WALLET_RDNS },
            provider: injected,
          },
        })
      );
    };
    window.addEventListener("eip6963:requestProvider", announce);
    expect(RoseWalletProvider.isInstalled()).toBe(true);
    const wallet = new RoseWalletProvider();
    expect(wallet.isConnected).toBe(false);
    wallet.dispose();
    window.removeEventListener("eip6963:requestProvider", announce);
  });
});
