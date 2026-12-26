import {
  RpcClient,
  rawTxFromProtobuf,
  rawTxV1ToNockchainTx,
} from "@nockchain/rose-ts";
import {
  protobufHasLegacySpend,
  sendLegacyTransaction,
} from "@/lib/legacy-spend";

function rawTxProtobuf(tx) {
  if (tx && typeof tx.toProtobuf === "function") return tx.toProtobuf();
  return tx;
}

/**
 * Browser RPC client for the NNS site.
 *
 * The WASM GrpcClient requires a grpc-web response
 * (`application/grpc-web+proto` plus a trailer frame). rpc.nockchain.net
 * currently answers WalletGetBalance with native gRPC
 * (`application/grpc+proto`) and no trailer frame, so that client fails
 * with "invalid content type" / "malformed response". rose-ts reads the
 * framed protobuf body directly and works against both response shapes.
 */
export function createNockRpcClient(rpcUrl) {
  const client = new RpcClient(rpcUrl);
  return {
    getBalanceByFirstName: (firstName) => client.getBalanceByFirstName(firstName),
    getBalanceByAddress: (address) => client.getBalance(address),
    transactionAccepted: (txId) => client.transactionAccepted(txId),
    async sendTransaction(tx) {
      const protobuf = rawTxProtobuf(tx);
      if (protobufHasLegacySpend(protobuf)) {
        return sendLegacyTransaction(rpcUrl, protobuf);
      }
      const raw = rawTxFromProtobuf(protobuf);
      return client.sendTransaction(rawTxV1ToNockchainTx(raw));
    },
  };
}
