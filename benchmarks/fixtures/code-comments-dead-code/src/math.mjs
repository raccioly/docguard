// This explains why we clamp inputs.
// Negative values are normalized to zero.
// Matches the canonical pricing contract.
export function clampAmount(n) {
  return n < 0 ? 0 : n;
}
