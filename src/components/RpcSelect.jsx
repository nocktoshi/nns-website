import { useEffect, useState } from "react";
import {
  RPC_CHANGE_EVENT,
  RPC_ENDPOINTS,
  RPC_STORAGE_KEY,
  readRpcUrl,
  writeRpcUrl,
} from "@/lib/rpc";

export default function RpcSelect() {
  const [url, setUrl] = useState(readRpcUrl);

  useEffect(() => {
    const onChange = (event) => setUrl(event.detail || readRpcUrl());
    const onStorage = (event) => {
      if (event.key === RPC_STORAGE_KEY) setUrl(readRpcUrl());
    };
    window.addEventListener(RPC_CHANGE_EVENT, onChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(RPC_CHANGE_EVENT, onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  return (
    <label className="flex flex-col gap-2 text-sm text-foreground">
      <span className="font-medium">Nockchain RPC</span>
      <select
        aria-label="Nockchain RPC"
        value={url}
        onChange={(event) => setUrl(writeRpcUrl(event.target.value))}
        className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
      >
        {RPC_ENDPOINTS.map((endpoint) => (
          <option key={endpoint.url} value={endpoint.url}>
            {endpoint.label}
          </option>
        ))}
      </select>
    </label>
  );
}
