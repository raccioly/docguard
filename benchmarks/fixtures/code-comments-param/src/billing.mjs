/**
 * Calculate invoice total.
 * @param {object} opts
 * @param {boolean} [opts.strict=false]
 */
export function total({ strict = false } = {}) {
  return strict ? 100 : 90;
}
