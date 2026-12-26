import {
  digestFromBase58,
  hashName,
  hashSeedsV1Digest,
  lockRootHash,
} from "@nockchain/rose-ts";
import { hashNicks, hashPair, hashToDigest, hashU64 } from "../../node_modules/@nockchain/rose-ts/dist/core/hashable.js";
import { buildZTree, hashZNode } from "../../node_modules/@nockchain/rose-ts/dist/core/zbase.js";
import { encodeName } from "../../node_modules/@nockchain/rose-ts/dist/noun/encode.js";
import { RawTransaction } from "../../node_modules/@nockchain/rose-ts/dist/grpc/gen/nockchain/common/v2/blockchain.js";
import {
  WalletSendTransactionRequest,
  WalletSendTransactionResponse,
} from "../../node_modules/@nockchain/rose-ts/dist/grpc/gen/nockchain/public/v2/nockchain.js";

const hashNested = (...parts) => {
  if (parts.length === 0) return hashU64(0n);
  let acc = parts[parts.length - 1];
  for (let i = parts.length - 2; i >= 0; i--) acc = hashPair(parts[i], acc);
  return acc;
};

function grpcHash(digest) {
  const belts = digestFromBase58(digest);
  return {
    belt_1: { value: String(belts[0]) },
    belt_2: { value: String(belts[1]) },
    belt_3: { value: String(belts[2]) },
    belt_4: { value: String(belts[3]) },
    belt_5: { value: String(belts[4]) },
  };
}

function grpcWebFrame(message) {
  const out = new Uint8Array(5 + message.length);
  out[4] = message.length & 0xff;
  out[3] = (message.length >>> 8) & 0xff;
  out[2] = (message.length >>> 16) & 0xff;
  out[1] = (message.length >>> 24) & 0xff;
  out.set(message, 5);
  return out;
}

function unwrapFirstFrame(body) {
  if (body.length < 5) throw new Error("Empty response from server");
  const len = (body[1] << 24) | (body[2] << 16) | (body[3] << 8) | body[4];
  return body.subarray(5, 5 + len);
}

export function protobufHasLegacySpend(protobuf) {
  return (protobuf?.spends ?? []).some(
    (entry) => entry?.spend?.spend_kind?.Legacy
  );
}

function seedLockRoot(seed) {
  return typeof seed.lock_root === "string"
    ? seed.lock_root
    : lockRootHash(seed.lock_root);
}

function seedToProtobuf(seed) {
  return {
    output_source: seed.output_source ?? null,
    lock_root: seedLockRoot(seed),
    note_data: {
      entries: (seed.note_data ?? []).map(([key, noun]) => ({ key, blob: noun })),
    },
    gift: { value: String(seed.gift) },
    parent_hash: seed.parent_hash,
  };
}

/** Hash an unsigned or signed v1 tx that contains legacy spends. */
export function legacyRawTxId(raw) {
  const tree = buildZTree(
    raw.spends.map(([name, spend]) => ({ name, spend })),
    (entry) => entry.name,
    encodeName
  );
  const spendsHash = hashZNode(tree, ({ name, spend }) => {
    const seeds = Array.isArray(spend.seeds) ? spend.seeds : [];
    const signature = Array.isArray(spend.signature) ? spend.signature : [];
    if (signature.length > 0) {
      throw new Error("Signed legacy transaction ids are provided by the wallet");
    }
    const spendHash = hashPair(
      hashU64(0n),
      hashNested(
        hashU64(0n),
        digestFromBase58(hashSeedsV1Digest(seeds)),
        hashNicks(spend.fee)
      )
    );
    return hashNested(digestFromBase58(hashName(name)), spendHash);
  });
  return hashToDigest(hashPair(hashU64(1n), spendsHash));
}

export function legacyRawTxToProtobuf(raw) {
  return {
    version: { value: "1" },
    id: raw.id,
    spends: raw.spends.map(([name, spend]) => ({
      name: { first: name.first, last: name.last },
      spend: {
        spend_kind: {
          Legacy: {
            signature: { entries: [] },
            seeds: (spend.seeds ?? []).map(seedToProtobuf),
            fee: { value: String(spend.fee) },
          },
        },
      },
    })),
  };
}

function seedToGrpc(seed) {
  const noteData = seed.note_data?.entries ?? seed.note_data ?? [];
  const entries = Array.isArray(noteData)
    ? noteData.map((entry) =>
        Array.isArray(entry)
          ? { key: entry[0], blob: entry[1] }
          : { key: entry.key, blob: entry.blob ?? [] }
      )
    : [];
  return {
    lock_root: grpcHash(
      typeof seed.lock_root === "string" ? seed.lock_root : lockRootHash(seed.lock_root)
    ),
    note_data: { entries },
    gift: { value: String(seed.gift?.value ?? seed.gift) },
    parent_hash: grpcHash(seed.parent_hash),
  };
}

function protobufToGrpcRawTx(protobuf) {
  return {
    version: { value: Number(protobuf.version?.value ?? 1) },
    id: grpcHash(protobuf.id),
    spends: (protobuf.spends ?? []).map((entry) => {
      const legacy = entry.spend?.spend_kind?.Legacy;
      if (!legacy) {
        throw new Error("Expected a legacy spend");
      }
      return {
        name: {
          first: grpcHash(entry.name.first),
          last: grpcHash(entry.name.last),
        },
        spend: {
          spend_kind: {
            $case: "legacy",
            legacy: {
              signature: {
                entries: (legacy.signature?.entries ?? []).map((sig) => ({
                  schnorr_pubkey: sig.schnorr_pubkey,
                  signature: sig.signature,
                })),
              },
              seeds: (legacy.seeds ?? []).map(seedToGrpc),
              fee: { value: String(legacy.fee?.value ?? legacy.fee ?? 0) },
            },
          },
        },
      };
    }),
  };
}

export async function sendLegacyTransaction(endpoint, protobuf) {
  const raw = protobufToGrpcRawTx(protobuf);
  const body = grpcWebFrame(
    WalletSendTransactionRequest.encode({
      tx_id: raw.id,
      raw_tx: RawTransaction.fromPartial(raw),
    }).finish()
  );
  const url = `${endpoint.replace(/\/$/, "")}/nockchain.public.v2.NockchainService/WalletSendTransaction`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/grpc-web+proto",
      "x-grpc-web": "1",
    },
    body,
  });
  if (!response.ok) {
    throw new Error(`gRPC error: ${response.status} ${response.statusText}`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  const decoded = WalletSendTransactionResponse.decode(unwrapFirstFrame(bytes));
  if (decoded.result?.$case === "error") {
    throw new Error(`Server error: ${decoded.result.error.message || "Server error"}`);
  }
  if (decoded.result?.$case !== "ack") throw new Error("Empty response from server");
  return "Transaction acknowledged";
}
