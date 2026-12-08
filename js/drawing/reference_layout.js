// Initial host width only; workspace layout is intrinsic CSS grid/flex geometry.
export const REFERENCE_WIDTH = 600;
export const REFERENCE_MIN_WIDTH = 560;
export function latentLabel(value) {
    return value === "latent_auto" ? "LAT Auto" : value === "latent_128x16" ? "LAT 128×16" : "LAT 4×8";
}
