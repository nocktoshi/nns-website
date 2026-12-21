import {
  TxBuilder,
  lockFromList,
  lockRootHash,
  nockchainTxToRawTx,
  noteFromProtobuf,
  noteToProtobuf,
  pkhSingle,
  rawTxFromProtobuf,
  rawTxToProtobuf,
  rawTxV1CalcId,
  spendConditionNewPkh,
  spendConditionToProtobuf,
  txEngineSettingsV1BythosDefault,
} from "@nockchain/rose-ts";
import { withoutNullFields } from "@/lib/protobuf-fields";

function noteAssets(note) {
  return BigInt(note.assets ?? 0);
}

function payerLock(payer) {
  return {
    lock: lockFromList([spendConditionNewPkh(pkhSingle(payer))]),
    lock_sp_index: 0,
  };
}

function isShortfall(err) {
  return err instanceof Error && /insufficient/i.test(err.message);
}

function lockOf(seed) {
  return typeof seed.lock_root === "string" ? seed.lock_root : lockRootHash(seed.lock_root);
}

/** Nicks that land on the recipient lock. The network fee must not reduce this below the price. */
function receivedBy(tx, recipient) {
  const root = lockRootHash(payerLock(recipient).lock);
  let total = 0n;
  for (const [, spend] of nockchainTxToRawTx(tx).spends) {
    for (const seed of spend.seeds ?? []) {
      if (lockOf(seed) === root) total += BigInt(seed.gift);
    }
  }
  return total;
}

function buildWith(notes, amountNicks, payer, recipient) {
  const builder = new TxBuilder(txEngineSettingsV1BythosDefault());
  builder.simpleSpend(
    notes,
    notes.map(() => payerLock(payer)),
    recipient,
    String(amountNicks),
    null,
    payer,
    false
  );
  const tx = builder.build();
  // Paying the treasury from the treasury address merges the gift and the change
  // into one note, and the fee comes out of that note. A 500 NOCK input then
  // delivers 500 minus the fee. Reject that and try a larger note.
  if (receivedBy(tx, recipient) < amountNicks) {
    throw new Error("Insufficient funds: the network fee reduced the treasury payment below the price");
  }
  return tx;
}

/** Id of a signed transaction. Signing is part of the id, so the unsigned builder id is not the chain id. */
export function txIdOfSigned(protobuf) {
  return rawTxV1CalcId(rawTxFromProtobuf(protobuf));
}

/**
 * Build the treasury payment at the current chain fee (about 3.7 NOCK for one
 * note). Uses the smallest note that covers the price and the fee, so a large
 * wallet is not pulled into the transaction.
 */
export function buildRegistrationPayment({ notes, amountNicks, payer, recipient }) {
  const decoded = notes.map((note) => noteFromProtobuf(note));
  const ascending = [...decoded].sort((a, b) => {
    const diff = noteAssets(a) - noteAssets(b);
    return diff < 0n ? -1 : diff > 0n ? 1 : 0;
  });

  let tx = null;
  let selected = null;
  for (const note of ascending) {
    try {
      tx = buildWith([note], amountNicks, payer, recipient);
      selected = [note];
      break;
    } catch (err) {
      if (!isShortfall(err)) throw err;
    }
  }

  if (!tx) {
    const chosen = [];
    for (const note of [...ascending].reverse()) {
      chosen.push(note);
      try {
        tx = buildWith([...chosen], amountNicks, payer, recipient);
        selected = [...chosen];
        break;
      } catch (err) {
        if (!isShortfall(err)) throw err;
      }
    }
  }

  if (!tx || !selected) {
    throw new Error("Insufficient balance to cover the domain price and network fee");
  }

  return {
    txId: tx.id,
    protobuf: withoutNullFields(rawTxToProtobuf(nockchainTxToRawTx(tx))),
    inputNotes: selected.map((note) => withoutNullFields(noteToProtobuf(note))),
    spendConditions: selected.map(() =>
      withoutNullFields(spendConditionToProtobuf(spendConditionNewPkh(pkhSingle(payer))))
    ),
  };
}
