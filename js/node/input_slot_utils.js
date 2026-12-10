/**
 * Identifies whether a LiteGraph input slot represents the ResolutionMaster
 * `input_image` slot rather than a widget-backed or converted scalar slot.
 *
 * @param {object | null | undefined} input
 * @returns {boolean}
 */
export function isImageInputSlot(input) {
    if (!input || typeof input !== "object") {
        return false;
    }
    if (input.type === "IMAGE") {
        return true;
    }
    if (input.widget != null) {
        return false;
    }
    if (input.type != null && input.type !== "*" && input.type !== "IMAGE") {
        return false;
    }
    return input.name === "input_image" || input.localized_name === "input_image";
}

/**
 * Finds the active `input_image` slot, preferring a linked IMAGE slot when
 * duplicate image slots exist.
 *
 * @param {Array<object> | null | undefined} inputs
 * @param {{ allowSingleUntypedFallback?: boolean }} [options]
 * @returns {object | null}
 */
export function findImageInputSlot(inputs, { allowSingleUntypedFallback = false } = {}) {
    if (!Array.isArray(inputs) || inputs.length === 0) {
        return null;
    }

    const imageSlots = inputs.filter(isImageInputSlot);
    if (imageSlots.length > 0) {
        return imageSlots.find(input => input?.link != null) || imageSlots[0];
    }

    if (allowSingleUntypedFallback && inputs.length === 1) {
        const onlyInput = inputs[0];
        if (
            onlyInput
            && typeof onlyInput === "object"
            && onlyInput.type == null
            && onlyInput.widget == null
            && !onlyInput.name
            && !onlyInput.localized_name
        ) {
            return onlyInput;
        }
    }

    return null;
}

/**
 * Returns the link id attached to the node's `input_image` slot, if connected.
 *
 * @param {Array<object> | null | undefined} inputs
 * @returns {number | string | null}
 */
export function findImageInputLink(inputs) {
    return findImageInputSlot(inputs, { allowSingleUntypedFallback: true })?.link ?? null;
}
