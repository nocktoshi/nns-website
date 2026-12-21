/**
 * Drop optional protobuf fields encoded as null or undefined.
 * Iris's `nock_signRawTx` mapper accepts a missing field and rejects JSON null.
 */
export function withoutNullFields(value) {
  if (Array.isArray(value)) return value.map(withoutNullFields);
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, nested] of Object.entries(value)) {
      if (nested === null || nested === undefined) continue;
      out[key] = withoutNullFields(nested);
    }
    return out;
  }
  return value;
}
