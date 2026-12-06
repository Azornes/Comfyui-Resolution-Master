// Distinguish an obsolete request from a real failure: only the latter may
// trigger a local fallback. No result from an old request may commit state.
export const STALE_CALCULATION = Symbol("stale calculation");
