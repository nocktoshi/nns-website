import {
  nockchainTxToRawTx,
  rawTxFromProtobuf,
  rawTxToProtobuf,
  rawTxV1ToNockchainTx,
} from "@nockchain/rose-ts";
import { NockchainProvider } from "@nockchain/sdk";

export const NOCK_WALLET_URL = "https://nockwallet.io";
export const NOCK_WALLET_RDNS = "io.nockwallet";
const NOCK_WALLET_UUID = "6f1c2a40-9c3e-4b7a-8d2e-1a0b9c8d7e6f";
const READY_TIMEOUT_MS = 20_000;
const REQUEST_TIMEOUT_MS = 120_000;

function isBridgeMessage(data) {
  return (
    !!data &&
    typeof data === "object" &&
    data.__roseBridge === 1 &&
    typeof data.kind === "string"
  );
}

function newId() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function createBridgeProvider() {
  const origin = new URL(NOCK_WALLET_URL).origin;
  let popup = null;
  const pending = new Map();

  window.addEventListener("message", (event) => {
    if (event.origin !== origin) return;
    const data = event.data;
    if (!isBridgeMessage(data) || data.kind !== "response" || !data.id) return;
    const waiter = pending.get(data.id);
    if (!waiter) return;
    clearTimeout(waiter.timer);
    pending.delete(data.id);
    clearInterval(waiter.closer);
    if (data.ok) waiter.resolve(data.result);
    else waiter.reject(new Error(data.error || "Wallet rejected the request"));
  });

  function rejectPending(message) {
    for (const waiter of pending.values()) {
      clearTimeout(waiter.timer);
      clearInterval(waiter.closer);
      waiter.reject(new Error(message));
    }
    pending.clear();
  }

  function watchPopup(target) {
    const closer = setInterval(() => {
      if (target && target.closed !== true) return;
      clearInterval(closer);
      popup = null;
      rejectPending("Nock Wallet window closed");
    }, 300);
    return closer;
  }

  function ensurePopup() {
    if (popup && popup.closed !== true) {
      popup.focus?.();
      return Promise.resolve(popup);
    }
    popup = null;
    return new Promise((resolve, reject) => {
      const opened = window.open(
        `${NOCK_WALLET_URL}/connect`,
        "rose-web-wallet",
        "width=420,height=660,resizable,scrollbars"
      );
      if (!opened) {
        reject(
          new Error("Popup blocked — allow popups for this site to connect Nock Wallet.")
        );
        return;
      }
      opened.focus?.();
      const timer = setTimeout(() => {
        window.removeEventListener("message", onReady);
        reject(new Error("Nock Wallet did not respond. Is the popup blocked?"));
      }, READY_TIMEOUT_MS);
      function onReady(event) {
        if (event.origin !== origin) return;
        if (!isBridgeMessage(event.data) || event.data.kind !== "ready") return;
        window.removeEventListener("message", onReady);
        clearTimeout(timer);
        popup = opened;
        resolve(opened);
      }
      window.addEventListener("message", onReady);
    });
  }

  function request(args) {
    const id = newId();
    return ensurePopup().then(
      (target) =>
        new Promise((resolve, reject) => {
          target.focus?.();
          const timer = setTimeout(() => {
            const waiter = pending.get(id);
            pending.delete(id);
            if (waiter) clearInterval(waiter.closer);
            reject(
              new Error(
                `Wallet request "${args.method}" timed out. Approve it in the Nock Wallet window.`
              )
            );
          }, args.timeout ?? REQUEST_TIMEOUT_MS);
          const closer = watchPopup(target);
          pending.set(id, { resolve, reject, timer, closer });
          target.postMessage(
            {
              __roseBridge: 1,
              kind: "request",
              id,
              method: args.method,
              params: args.params,
            },
            origin
          );
        })
    );
  }

  return {
    request,
    prime() {
      return ensurePopup();
    },
  };
}

let announced = false;

/** This site owns the page, so it can announce Nock Wallet on EIP-6963 itself. */
export function announceNockWallet() {
  if (announced || typeof window === "undefined") return;
  announced = true;
  const provider = createBridgeProvider();
  const detail = Object.freeze({
    info: Object.freeze({
      uuid: NOCK_WALLET_UUID,
      name: "Nock Wallet",
      icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ccircle cx='16' cy='16' r='14' fill='%23111'/%3E%3C/svg%3E",
      rdns: NOCK_WALLET_RDNS,
    }),
    provider,
  });
  const announce = () => {
    window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail }));
  };
  window.addEventListener("eip6963:requestProvider", announce);
  announce();
}

export function discoverNockWallet() {
  if (typeof window === "undefined") return null;
  const announced = NockchainProvider.discoverProviders();
  const detail = announced.find((item) => item?.info?.rdns === NOCK_WALLET_RDNS);
  return detail?.provider ?? null;
}

export async function waitForNockWallet(timeoutMs = 500) {
  const found = discoverNockWallet();
  if (found) return found;
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    const again = discoverNockWallet();
    if (again) return again;
  }
  return null;
}

function toProtobuf(obj) {
  return obj && typeof obj.toProtobuf === "function" ? obj.toProtobuf() : obj;
}

/** Rose-shaped wrapper around the EIP-6963 provider Nock Wallet announces. */
export function wrapInjectedProvider(injected) {
  let accounts = [];
  return {
    _isNockWallet: true,
    get accounts() {
      return [...accounts];
    },
    get isConnected() {
      return accounts.length > 0;
    },
    async connect() {
      await this.prime();
      const info = await injected.request({ method: "nock_connect" });
      if (!info?.pkh) throw new Error("Nock Wallet did not return an account");
      accounts = [info.pkh];
      return info;
    },
    prime() {
      return injected.prime?.() ?? Promise.resolve();
    },
    async signRawTx(params) {
      await this.prime();
      // The live wallet only renders a transaction summary for nock_signTx.
      const tx = rawTxV1ToNockchainTx(rawTxFromProtobuf(toProtobuf(params.rawTx)));
      const signed = await injected.request({
        method: "nock_signTx",
        params: { tx },
      });
      const signedTx = signed?.tx;
      if (!signedTx) throw new Error("Nock Wallet did not return a signed transaction");
      return rawTxToProtobuf(nockchainTxToRawTx(signedTx));
    },
    async signMessage(message) {
      await this.prime();
      return injected.request({
        method: "nock_signMessage",
        params: { message },
      });
    },
    on(event, listener) {
      injected.on?.(event, listener);
    },
    off(event, listener) {
      if (typeof injected.removeListener === "function") {
        injected.removeListener(event, listener);
      } else {
        injected.off?.(event, listener);
      }
    },
    dispose() {},
  };
}
