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

export const HIDDEN_WIDGET_SLOT_OFFSCREEN_OFFSET = -100000;

/**
 * Returns the link id attached to the node's `input_image` slot, if connected.
 *
 * @param {Array<object> | null | undefined} inputs
 * @returns {number | string | null}
 */
export function findImageInputLink(inputs) {
    return findImageInputSlot(inputs, { allowSingleUntypedFallback: true })?.link ?? null;
}

/**
 * Determines whether a LiteGraph input slot currently has an active connection
 * without triggering deprecation warnings on newer `NodeInputSlot.link` getters.
 *
 * @param {object | null | undefined} node
 * @param {object | null | undefined} input
 * @param {number} index
 * @returns {boolean}
 */
function isInputSlotConnected(node, input, index) {
    if (typeof input?.isConnected === "boolean") {
        return input.isConnected;
    }
    if (typeof node?.isInputConnected === "function") {
        return Boolean(node.isInputConnected(index));
    }
    return input?.link != null;
}

/**
 * Neutralizes hitboxes and hover positions for unconnected hidden widget-backed
 * input slots so classic LiteGraph does not intercept clicks/hover aimed at
 * the visible `input_image` slot.
 *
 * @param {object | null | undefined} node
 * @returns {number} Number of slots suppressed.
 */
export function suppressHiddenWidgetInputSlots(node) {
    const inputs = node?.inputs;
    if (!Array.isArray(inputs) || inputs.length === 0) {
        return 0;
    }

    const widgetsByName = new Map();
    if (Array.isArray(node.widgets)) {
        for (const widget of node.widgets) {
            if (widget?.name != null && !widgetsByName.has(widget.name)) {
                widgetsByName.set(widget.name, widget);
            }
        }
    }

    const rawNodeX = Number(node.pos?.[0]);
    const rawNodeY = Number(node.pos?.[1]);
    const nodeX = Number.isFinite(rawNodeX) ? rawNodeX : 0;
    const nodeY = Number.isFinite(rawNodeY) ? rawNodeY : 0;
    let suppressedCount = 0;

    for (let index = 0; index < inputs.length; index++) {
        const input = inputs[index];
        if (!input || typeof input !== "object" || input.widget == null || isImageInputSlot(input)) {
            continue;
        }
        if (isInputSlotConnected(node, input, index)) {
            continue;
        }

        const widget = input._widget ?? widgetsByName.get(input.widget?.name);
        const isHiddenWidget = Boolean(
            widget && (
                widget.hidden === true
                || widget.options?.hidden === true
                || widget.type === "hidden"
            )
        );
        if (!isHiddenWidget) {
            continue;
        }

        if (input.boundingRect && input.boundingRect.length >= 4) {
            input.boundingRect[0] = nodeX + HIDDEN_WIDGET_SLOT_OFFSCREEN_OFFSET;
            input.boundingRect[1] = nodeY + HIDDEN_WIDGET_SLOT_OFFSCREEN_OFFSET;
            input.boundingRect[2] = 0;
            input.boundingRect[3] = 0;
        }
        input.pos = [HIDDEN_WIDGET_SLOT_OFFSCREEN_OFFSET, HIDDEN_WIDGET_SLOT_OFFSCREEN_OFFSET];
        suppressedCount++;
    }

    return suppressedCount;
}
