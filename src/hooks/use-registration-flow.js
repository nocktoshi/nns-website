import { useState, useCallback } from "react";
import { PAYMENT_ADDRESS, getFee } from "@/common";
import { postRegister, postVerify } from "@/api";
import {
  noteFromProtobuf,
  pkhSingle,
  spendConditionFirstName,
  spendConditionNewPkh,
} from "@nockchain/rose-ts";
import { buildRegistrationPayment, txIdOfSigned } from "@/lib/registration-payment";

const STATUSES = {
  idle: "idle",
  validating: "validating",
  requesting: "requesting",
  verifying: "verifying",
  building: "building",
  signing: "signing",
  sending: "sending",
  pending: "pending",
  confirmed: "confirmed",
  failed: "failed",
};

function paymentWaitingMessage(error) {
  const message = error?.response?.data?.error;
  if (message === "payment is not in a block") {
    return "Payment received. Waiting for the transaction to enter a block.";
  }
  if (message === "payment is not final") {
    return "Payment is in a block. Waiting for confirmations before the name can register.";
  }
  return null;
}

export function useRegistrationFlow({ provider, rpcClient }) {
  const [status, setStatus] = useState(STATUSES.idle);
  const [statusText, setStatusText] = useState("");
  const [transactionHash, setTransactionHash] = useState();
  const [isProcessing, setIsProcessing] = useState(false);

  const reset = useCallback(() => {
    setStatus(STATUSES.idle);
    setStatusText("");
    setTransactionHash(undefined);
    setIsProcessing(false);
  }, []);

  const verifyPayment = useCallback(
    async (name, address) => {
      setIsProcessing(true);
      setStatus(STATUSES.verifying);
      setStatusText("Verifying payment...");

      try {
        if (!name || !/^[a-z0-9]+\.nock$/.test(name)) {
          setStatus(STATUSES.failed);
          setStatusText("Name must be alphanumeric lowercase and end with .nock");
          return { ok: false };
        }

        if (!address) {
          setStatus(STATUSES.failed);
          setStatusText("Please connect your wallet first");
          return { ok: false };
        }

        const res = await postVerify(name, address, transactionHash);
        const registration = res?.registration;
        const message = res?.message ?? "Verification complete";

        if (!registration) {
          setStatus(STATUSES.failed);
          setStatusText(message);
          return { ok: false };
        }

        if (registration.status === "registered") {
          setStatus(STATUSES.confirmed);
          setStatusText(message);
          if (registration.txHash) setTransactionHash(registration.txHash);
          return { ok: true, registration };
        }

        setStatus(STATUSES.pending);
        setStatusText(message);
        if (registration.txHash) setTransactionHash(registration.txHash);
        return { ok: true, registration };
      } catch (error) {
        const waiting = paymentWaitingMessage(error);
        if (waiting) {
          setStatus(STATUSES.pending);
          setStatusText(waiting);
          return { ok: true, pending: true };
        }
        setStatus(STATUSES.failed);
        setStatusText(
          "Error verifying payment: " +
            (error?.response?.data?.error ?? error.message ?? String(error))
        );
        return { ok: false, error };
      } finally {
        setIsProcessing(false);
      }
    },
    [transactionHash]
  );

  const registerDomain = useCallback(
    async (name, address) => {
      setIsProcessing(true);
      setStatus(STATUSES.validating);
      setStatusText("Validating request...");
      setTransactionHash(undefined);

      try {
        if (!name || !/^[a-z0-9]+\.nock$/.test(name)) {
          setStatus(STATUSES.failed);
          setStatusText("Name must be alphanumeric lowercase and end with .nock");
          return { ok: false };
        }

        if (!address) {
          setStatus(STATUSES.failed);
          setStatusText("Please connect your wallet first");
          return { ok: false };
        }

        if (!provider) {
          setStatus(STATUSES.failed);
          setStatusText("Wallet provider not ready");
          return { ok: false };
        }

        if (!rpcClient) {
          setStatus(STATUSES.failed);
          setStatusText("RPC client not initialized");
          return { ok: false };
        }

        if (typeof provider.prime === "function") {
          await provider.prime();
        }

        setStatus(STATUSES.requesting);
        setStatusText("Creating registration request...");
        const response = await postRegister(name, address);
        if (response?.address !== address) {
          setStatus(STATUSES.failed);
          setStatusText("Address mismatch");
          return { ok: false };
        }
        if(response.name !== name) {
          setStatus(STATUSES.failed);
          setStatusText("Name mismatch");
          return { ok: false };
        }

        if (response.status === "pending") {
          const fee = getFee(name);

          // Fetch balance
          let balance;
          setStatus(STATUSES.building);
          setStatusText("Fetching wallet balance...");
          try {
            const firstName = spendConditionFirstName(
              spendConditionNewPkh(pkhSingle(address))
            );
            balance = await rpcClient.getBalanceByFirstName(firstName);

            if (!balance?.notes?.length) {
              setStatus(STATUSES.failed);
              setStatusText("No funds available in wallet");
              return { ok: false };
            }
          } catch (err) {
            setStatus(STATUSES.failed);
            setStatusText("Failed to fetch wallet balance");
            return { ok: false, error: err };
          }

          // The name stays on the HTTP registration. This spend is only the
          // treasury payment: current chain fee, no memo, and only the notes
          // required to cover the price.
          const amount = BigInt(fee) * 65536n; // price in nicks (1 NOCK = 2^16 nicks)
          const decoded = balance.notes.map((n) => noteFromProtobuf(n.note));
          const totalAssets = decoded.reduce(
            (sum, n) => sum + BigInt(n.assets ?? 0),
            0n
          );
          if (totalAssets <= amount) {
            setStatus(STATUSES.failed);
            setStatusText(
              `Insufficient balance: the full ${fee} NOCK domain fee must be received by NNS. ` +
                `Your wallet holds ${Number(totalAssets) / 65536} NOCK — you need more than ${fee} NOCK ` +
                `to cover the network fee on top of the domain price.`
            );
            return { ok: false };
          }

          let payment;
          try {
            payment = buildRegistrationPayment({
              notes: balance.notes.map((n) => n.note),
              amountNicks: amount,
              payer: address,
              recipient: PAYMENT_ADDRESS,
            });
          } catch (err) {
            if (err instanceof Error && /insufficient/i.test(err.message)) {
              setStatus(STATUSES.failed);
              setStatusText(
                `Insufficient balance: the full ${fee} NOCK domain fee must be received by NNS. ` +
                  `Your wallet holds ${Number(totalAssets) / 65536} NOCK — you need more than ${fee} NOCK ` +
                  `to cover the network fee on top of the domain price.`
              );
              return { ok: false };
            }
            throw err;
          }

          // Sign
          setStatus(STATUSES.signing);
          setStatusText("Signing transaction...");

          const signedTxProtobuf = await provider.signRawTx({
            rawTx: payment.protobuf,
            notes: payment.inputNotes,
            spendConditions: payment.spendConditions,
          });

          // Send
          setStatus(STATUSES.sending);
          setStatusText("Sending transaction...");

          const result = await rpcClient.sendTransaction(signedTxProtobuf);
          if (!result) {
            setStatus(STATUSES.failed);
            setStatusText("Transaction send returned no result");
            return { ok: false };
          }

          const hash = txIdOfSigned(signedTxProtobuf);
          setTransactionHash(hash);
          setStatus(STATUSES.pending);
          setStatusText("Transaction sent! Waiting for confirmation…");

          return { ok: true, hash, result };
        }

        if (response.status === "confirmed") {
          setStatus(STATUSES.confirmed);
          setStatusText("Domain registered successfully!");
          return { ok: true };
        }

        setStatus(STATUSES.failed);
        setStatusText("Registration failed");
        return { ok: false };
      } catch (error) {
        setStatus(STATUSES.failed);
        const detail = error?.response?.data?.error ?? error.message ?? String(error);
        const hint = provider?._isNockWallet ? "" : " (try refreshing extension)";
        setStatusText("Error during transaction: " + detail + hint);
        return { ok: false, error };
      } finally {
        setIsProcessing(false);
      }
    },
    [provider, rpcClient]
  );

  return {
    status,
    statusText,
    transactionHash,
    isProcessing,
    registerDomain,
    verifyPayment,
    reset,
  };
}

export { STATUSES };

