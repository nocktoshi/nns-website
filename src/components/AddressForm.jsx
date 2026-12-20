import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { postSetAddress } from "@/api";
import { signedPayload, signWalletMessage } from "@/lib/signed-payload";

export default function AddressForm({
  domain,
  owner,
  provider,
  onUpdated,
}) {
  const [nextAddress, setNextAddress] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  if (
    !owner ||
    !provider ||
    domain.owner !== owner ||
    domain.status !== "registered"
  ) {
    return null;
  }

  const resolved = domain.address || domain.owner;

  const submit = async (event) => {
    event.preventDefault();
    const address = nextAddress.trim();
    if (!address) {
      setStatus("Enter an address");
      return;
    }
    setBusy(true);
    setStatus("Approve the request in Nock Wallet");
    try {
      const nonce = crypto.randomUUID();
      const message = signedPayload("set-address", nonce, domain.name, address);
      const signed = await signWalletMessage(provider, message);
      const result = await postSetAddress({
        name: domain.name,
        address,
        owner,
        publicKey: signed.publicKey,
        signature: signed.signature,
        nonce,
      });
      setNextAddress("");
      setStatus("Address updated");
      onUpdated?.(result);
    } catch (error) {
      setStatus(error?.response?.data?.error || error.message || "Could not update address");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="space-y-2"
      data-testid={`form-address-${domain.name}`}
      onSubmit={submit}
    >
      <div className="flex justify-between items-center gap-2">
        <span className="text-sm text-muted-foreground">Resolves to</span>
        <span
          className="font-mono text-xs truncate max-w-32"
          title={resolved}
          data-testid={`text-resolved-${domain.name}`}
        >
          {resolved}
        </span>
      </div>
      <Input
        value={nextAddress}
        onChange={(event) => setNextAddress(event.target.value)}
        placeholder="New resolution address"
        data-testid={`input-address-${domain.name}`}
        disabled={busy}
      />
      <Button
        type="submit"
        className="w-full"
        disabled={busy}
        data-testid={`button-set-address-${domain.name}`}
      >
        {busy ? "Signing…" : "Set address"}
      </Button>
      {status ? (
        <p className="text-xs text-muted-foreground" data-testid={`text-address-status-${domain.name}`}>
          {status}
        </p>
      ) : null}
    </form>
  );
}
