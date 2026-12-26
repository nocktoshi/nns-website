import { discoverProviderByRdns, discoverProviders } from "@/lib/eip6963";

export const ROSE_WALLET_RDNS = "net.nockchain.rose";

function toProtobuf(obj) {
  return obj && typeof obj.toProtobuf === "function" ? obj.toProtobuf() : obj;
}

/** EIP-6963 wrapper for the Rose wallet extension. */
export class RoseWalletProvider {
  constructor() {
    if (typeof window === "undefined") {
      throw new Error("RoseWalletProvider can only be used in a browser environment");
    }
    const injected = discoverProviderByRdns(ROSE_WALLET_RDNS);
    if (!injected) throw new Error("Rose wallet is not installed");
    this.injected = injected;
    this.eventListeners = new Map();
    this._accounts = [];
    this._chainId = null;
    this._messageHandler = (event) => {
      if (event.source !== window) return;
      const payload = event.data;
      if (!payload || payload.__rose !== true) return;
      if (typeof payload.type !== "string" || !payload.type.startsWith("nockchain_")) return;
      const eventType = payload.type.replace("nockchain_", "");
      const eventData = payload.data;
      if (eventType === "accountsChanged" && Array.isArray(eventData)) {
        this._accounts = eventData;
      } else if (eventType === "chainChanged" && typeof eventData === "string") {
        this._chainId = eventData;
      } else if (eventType === "disconnect") {
        this._accounts = [];
        this._chainId = null;
      }
      this.emit(eventType, eventData);
    };
    window.addEventListener("message", this._messageHandler);
  }

  get accounts() {
    return [...this._accounts];
  }

  get chainId() {
    return this._chainId;
  }

  get isConnected() {
    return this._accounts.length > 0;
  }

  async connect() {
    const info = await this.request({ method: "nock_connect" });
    this._accounts = info?.pkh ? [info.pkh] : [];
    return info;
  }

  async signMessage(message) {
    return this.request({
      method: "nock_signMessage",
      params: [message],
    });
  }

  async signRawTx(params) {
    return this.request({
      method: "nock_signRawTx",
      params: [
        {
          rawTx: toProtobuf(params.rawTx),
          notes: (params.notes ?? []).map(toProtobuf),
          spendConditions: (params.spendConditions ?? []).map(toProtobuf),
        },
      ],
    });
  }

  async request(args) {
    return this.injected.request(args);
  }

  on(event, listener) {
    if (!this.eventListeners.has(event)) this.eventListeners.set(event, new Set());
    this.eventListeners.get(event).add(listener);
  }

  off(event, listener) {
    this.eventListeners.get(event)?.delete(listener);
  }

  emit(event, data) {
    const listeners = this.eventListeners.get(event);
    if (!listeners) return;
    for (const listener of listeners) {
      try {
        listener(data);
      } catch (error) {
        console.error(`Error in ${event} listener:`, error);
      }
    }
  }

  dispose() {
    if (this._messageHandler && typeof window !== "undefined") {
      window.removeEventListener("message", this._messageHandler);
      this._messageHandler = undefined;
    }
    this.eventListeners.clear();
  }

  static discoverProviders() {
    return discoverProviders();
  }

  static isInstalled() {
    return discoverProviderByRdns(ROSE_WALLET_RDNS) !== null;
  }

  static async waitForInstallation(timeout = 3000) {
    if (RoseWalletProvider.isInstalled()) return true;
    return new Promise((resolve) => {
      const start = Date.now();
      let settled = false;
      const finish = (found) => {
        if (settled) return;
        settled = true;
        clearInterval(timer);
        window.removeEventListener("eip6963:announceProvider", onAnnounce);
        resolve(found);
      };
      const timer = setInterval(() => {
        if (RoseWalletProvider.isInstalled()) finish(true);
        else if (Date.now() - start > timeout) finish(false);
      }, 100);
      const onAnnounce = (event) => {
        if (event.detail?.info?.rdns === ROSE_WALLET_RDNS) finish(true);
      };
      window.addEventListener("eip6963:announceProvider", onAnnounce);
      window.dispatchEvent(new Event("eip6963:requestProvider"));
    });
  }
}
