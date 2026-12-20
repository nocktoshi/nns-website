/** Canonical JSON the registrar verifies. Keys stay in sorted order. */
export function signedPayload(kind, nonce, name, address) {
  return JSON.stringify({ address, kind, name, nonce });
}

export function normalizeSignedResult(result) {
  if (!result || typeof result !== "object") {
    throw new Error("Wallet did not return a signature");
  }
  const publicKey =
    result.publicKeyHex || result.publicKey || result.pubkeyHex || result.pubkey;
  let signature = result.signature ?? result;
  if (typeof signature === "string") {
    try {
      signature = JSON.parse(signature);
    } catch {
      throw new Error("Wallet signature is not a Cheetah signature");
    }
  }
  if (!publicKey || !signature?.c || !signature?.s) {
    throw new Error("Wallet did not return a signature and public key");
  }
  return {
    publicKey,
    signature: { c: signature.c, s: signature.s },
  };
}

export async function signWalletMessage(provider, message) {
  if (!provider || typeof provider.signMessage !== "function") {
    throw new Error("This wallet cannot sign messages");
  }
  return normalizeSignedResult(await provider.signMessage(message));
}
