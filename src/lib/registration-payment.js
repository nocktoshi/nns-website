import {
  TxBuilder,
  lockFromList,
  nockchainTxToRawTx,
  noteFromProtobuf,
  noteToProtobuf,
  pkhSingle,
  rawTxToProtobuf,
  spendConditionNewPkh,
  spendConditionToProtobuf,
  txEngineSettingsV1BythosDefault,
} from "@nockchain/rose-ts";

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
  return builder.build();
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
    protobuf: rawTxToProtobuf(nockchainTxToRawTx(tx)),
    inputNotes: selected.map((note) => noteToProtobuf(note)),
    spendConditions: selected.map(() =>
      spendConditionToProtobuf(spendConditionNewPkh(pkhSingle(payer)))
    ),
  };
}
