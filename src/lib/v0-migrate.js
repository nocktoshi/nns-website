import {
  noteHash,
  noteDataEmpty,
  pkhSingle,
  spendConditionNewPkh,
  spendV1NewLegacy,
  txEngineSettingsV1BythosDefault,
} from "@nockchain/rose-ts";
import { legacyRawTxId, legacyRawTxToProtobuf } from "@/lib/legacy-spend";

const isV0Note = (note) => note && typeof note === "object" && "inner" in note;

function nameKey(name) {
  return `${name.first}/${name.last}`;
}

function signaturesRequired(note) {
  const m = Number(note?.sig?.m ?? 1);
  return Number.isFinite(m) && m > 0 ? m : 1;
}

/** Legacy spend-0 witnesses carry a schnorr signature map: 31 words for 1-of-1. */
function v0WitnessWords(notes) {
  return notes.reduce((sum, note) => {
    const sigs = BigInt(signaturesRequired(note));
    return sum + sigs * 29n + sigs + 1n;
  }, 0n);
}

function migrationFee(notes, settings) {
  const cost = BigInt(settings.cost_per_word);
  const minFee = BigInt(settings.min_fee);
  const div = BigInt(settings.witness_word_div || 1);
  // Bythos charges seed words once per distinct output lock. A sweep to one
  // PKH with no lock data is a single empty note-data word.
  const seedWords = 1n;
  const witnessWords = v0WitnessWords(notes);
  const fee = cost * seedWords + (cost * witnessWords) / div;
  return fee > minFee ? fee : minFee;
}

function destSeed(pkh, gift, parentHash) {
  return {
    output_source: null,
    lock_root: spendConditionNewPkh(pkhSingle(pkh)),
    note_data: noteDataEmpty(),
    gift: String(gift),
    parent_hash: parentHash,
  };
}

/**
 * Build an unsigned v1 transaction that spends v0 notes onto a v1 PKH.
 * rose-ts TxBuilder rejects v0 notes, so this constructs the legacy spends
 * the Rose wallet signs with nock_migrateV0SignRawTx.
 */
export function buildV0MigrationTx({ notes, destinationPkh }) {
  if (!notes?.length) throw new Error("No notes selected/usable.");
  if (!destinationPkh) throw new Error("Connect your destination wallet first");

  const v0Notes = notes.map((note) => {
    if (!isV0Note(note)) throw new Error("Migration can only spend v0 notes");
    return note;
  });

  const settings = txEngineSettingsV1BythosDefault();
  const fee = migrationFee(v0Notes, settings);
  const total = v0Notes.reduce((sum, note) => sum + BigInt(note.assets), 0n);
  if (total <= fee) {
    throw new Error("Selected notes cannot cover the migration fee");
  }

  let remainingFee = fee;
  const spends = [];
  for (const note of v0Notes) {
    const assets = BigInt(note.assets);
    const feePortion = remainingFee < assets ? remainingFee : assets;
    remainingFee -= feePortion;
    const gift = assets - feePortion;
    if (gift === 0n) {
      throw new Error(
        "A selected note is fully consumed by the migration fee. Include a larger note."
      );
    }
    spends.push([
      note.name,
      spendV1NewLegacy([destSeed(destinationPkh, gift, noteHash(note))], String(feePortion)),
    ]);
  }
  if (remainingFee !== 0n) {
    throw new Error("Selected notes cannot cover the migration fee");
  }

  spends.sort((a, b) => (nameKey(a[0]) < nameKey(b[0]) ? -1 : nameKey(a[0]) > nameKey(b[0]) ? 1 : 0));
  const raw = { version: 1, id: "", spends };
  raw.id = legacyRawTxId(raw);
  return {
    protobuf: legacyRawTxToProtobuf(raw),
    fee,
    raw,
  };
}
