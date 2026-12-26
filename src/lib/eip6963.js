/** Collect every EIP-6963 provider announced on this page. */
export function discoverProviders() {
  if (typeof window === "undefined") return [];
  const providers = [];
  const handler = (event) => {
    if (event.detail) providers.push(event.detail);
  };
  window.addEventListener("eip6963:announceProvider", handler);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  window.removeEventListener("eip6963:announceProvider", handler);
  return providers;
}

export function discoverProviderByRdns(rdns) {
  return discoverProviders().find((item) => item?.info?.rdns === rdns)?.provider ?? null;
}
