import { useState } from "react";
import { Gift } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { postGift } from "@/api";
import { PAYMENT_ADDRESS } from "@/common";
import { signedPayload, signWalletMessage } from "@/lib/signed-payload";

function canonicalName(raw) {
  const name = raw.trim().toLowerCase();
  if (!name) return "";
  return name.endsWith(".nock") ? name : `${name}.nock`;
}

export default function GiftForm({ account, provider, onGifted }) {
  const [name, setName] = useState("");
  const [recipient, setRecipient] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  if (!account || account !== PAYMENT_ADDRESS || !provider) {
    return null;
  }

  const submit = async (event) => {
    event.preventDefault();
    const giftedName = canonicalName(name);
    const address = recipient.trim();
    if (!/^[a-z0-9]+\.nock$/.test(giftedName)) {
      setStatus("Name must be alphanumeric lowercase and end with .nock");
      return;
    }
    if (!address) {
      setStatus("Enter a recipient address");
      return;
    }
    setBusy(true);
    setStatus("Approve the request in Nock Wallet");
    try {
      const nonce = crypto.randomUUID();
      const message = signedPayload("gift", nonce, giftedName, address);
      const signed = await signWalletMessage(provider, message);
      const result = await postGift({
        name: giftedName,
        address,
        publicKey: signed.publicKey,
        signature: signed.signature,
        nonce,
      });
      setName("");
      setRecipient("");
      setStatus(`Gifted ${result.name || giftedName}`);
      onGifted?.(result);
    } catch (error) {
      setStatus(error?.response?.data?.error || error.message || "Could not gift name");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card data-testid="card-gift-form">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Gift className="h-5 w-5" />
          Gift a name
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form className="space-y-3" data-testid="form-gift" onSubmit={submit}>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="name.nock"
            data-testid="input-gift-name"
            disabled={busy}
          />
          <Input
            value={recipient}
            onChange={(event) => setRecipient(event.target.value)}
            placeholder="Recipient address"
            data-testid="input-gift-address"
            disabled={busy}
          />
          <Button
            type="submit"
            className="w-full"
            disabled={busy}
            data-testid="button-gift"
          >
            {busy ? "Signing…" : "Gift name"}
          </Button>
          {status ? (
            <p className="text-xs text-muted-foreground" data-testid="text-gift-status">
              {status}
            </p>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}
