// Read graph topology through the host's public node API. Legacy fallbacks
// are restricted to hosts without these methods (and standalone test fixtures).
export function findInputIndex(node, name) {
    const inputs = node?.inputs ?? [];
    const exact = inputs.findIndex(slot => slot.name === name);
    if (exact >= 0 || name !== "input_image") return exact;
    const image = inputs.findIndex(slot => slot.type === "IMAGE");
    return image >= 0 ? image : inputs.findIndex(slot => !slot.name && !slot.type);
}

export function isInputConnected(node, index) {
    if (index < 0 || !node) return false;
    if (typeof node.isInputConnected === "function") return node.isInputConnected(index);
    return node.inputs?.[index]?.link != null;
}

export function inputLink(node, index, legacyGraph) {
    if (index < 0 || !node) return null;
    if (typeof node.getInputLink === "function") {
        return node.graph ? node.getInputLink(index) : null;
    }
    const graph = node.graph ?? legacyGraph;
    const id = node.inputs?.[index]?.link;
    if (id == null) return null;
    return graph?.links?.get?.(id) ?? graph?.links?.[id] ?? null;
}

export function inputSource(node, index, legacyGraph) {
    if (index < 0 || !node) return null;
    if (typeof node.getInputNode === "function") {
        return node.graph ? node.getInputNode(index) : null;
    }
    const graph = node.graph ?? legacyGraph;
    const link = inputLink(node, index, graph);
    return link ? graph?.getNodeById?.(link.origin_id) ?? null : null;
}
