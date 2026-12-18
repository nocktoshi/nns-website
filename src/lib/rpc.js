export const RPC_ENDPOINTS = [
  { label: "rpc.nockchain.net", url: "https://rpc.nockchain.net" },
  { label: "rpc.nockbox.org", url: "https://rpc.nockbox.org" },
];

export const DEFAULT_RPC_URL = RPC_ENDPOINTS[0].url;

export const RPC_STORAGE_KEY = "nns.rpcUrl";
export const RPC_CHANGE_EVENT = "nns-rpc-change";

export function readRpcUrl() {
  if (typeof window === "undefined") return DEFAULT_RPC_URL;
  const stored = window.localStorage.getItem(RPC_STORAGE_KEY);
  return RPC_ENDPOINTS.some((endpoint) => endpoint.url === stored)
    ? stored
    : DEFAULT_RPC_URL;
}

export function writeRpcUrl(url) {
  const next = RPC_ENDPOINTS.some((endpoint) => endpoint.url === url)
    ? url
    : DEFAULT_RPC_URL;
  window.localStorage.setItem(RPC_STORAGE_KEY, next);
  window.dispatchEvent(new CustomEvent(RPC_CHANGE_EVENT, { detail: next }));
  return next;
}
