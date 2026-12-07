import { parseDimensionsFromText } from "./shared.js";

const LOCAL_IMAGE_GALLERY_NODE_TYPE = "LocalImageGallery";
const EMPTY_LOCAL_IMAGE_GALLERY_SELECTIONS = new Set(["", "none", "null", "undefined"]);

function isLocalImageGallerySourceNode(sourceNode) {
    return !!(sourceNode?.type === LOCAL_IMAGE_GALLERY_NODE_TYPE
        || sourceNode?.comfyClass === LOCAL_IMAGE_GALLERY_NODE_TYPE
        || sourceNode?.constructor?.nodeData?.name === LOCAL_IMAGE_GALLERY_NODE_TYPE
        || sourceNode?._gallery?.elements?.selectedName);
}

function getSelectedLocalImageGalleryImage(sourceNode) {
    const gallery = sourceNode?._gallery;
    return gallery?.selectedImage ?? sourceNode?.properties?.selected_image ?? "";
}

function hasSelectedLocalImageGalleryImage(sourceNode) {
    const selectedImage = getSelectedLocalImageGalleryImage(sourceNode);
    const normalizedSelection = String(selectedImage ?? "").trim().toLowerCase();
    return !EMPTY_LOCAL_IMAGE_GALLERY_SELECTIONS.has(normalizedSelection);
}

function getLocalImageGalleryDimensions(sourceNode, context = {}) {
    if (!isLocalImageGallerySourceNode(sourceNode)) return null;

    const gallery = sourceNode?._gallery;
    const selectedImage = getSelectedLocalImageGalleryImage(sourceNode);
    if (!hasSelectedLocalImageGalleryImage(sourceNode)) return null;

    const selectedSource = gallery?.selectedImageSource
        || sourceNode?.properties?.actual_source
        || sourceNode?.properties?.source_folder
        || "";
    const selection = JSON.stringify([sourceNode?.id ?? null, selectedSource, selectedImage]);
    let width, height;
    if (Array.isArray(gallery?.availableImages)) {
        // Upstream upload/paste/restore can change selection without changing
        // selectedImageWidth/Height. Only metadata bound to the selected
        // filename and source can certify its geometry in these versions.
        const matches = gallery.availableImages.filter(image =>
            (image.original_name ?? image.name) === selectedImage &&
            (!selectedSource || image.source === selectedSource));
        if (matches.length === 0) {
            // Search/pagination can remove an unchanged selection's record.
            // Reuse only the existing verified observation of that selection.
            const previous = context.previousObservation;
            return selectedSource && previous?.gallerySelection === selection ? previous : null;
        }
        if (matches.length !== 1) return null;
        width = Number(matches[0].width);
        height = Number(matches[0].height);
    } else {
        // Older gallery shapes have no image metadata list.
        width = Number(gallery?.selectedImageWidth);
        height = Number(gallery?.selectedImageHeight);
        if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
            const textDimensions = parseDimensionsFromText(gallery?.elements?.selectedName?.textContent);
            width = Number(textDimensions?.width);
            height = Number(textDimensions?.height);
        }
    }
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
    return {
        width: Math.round(width),
        height: Math.round(height),
        source: "frontend",
        signature: [
            "frontend:localimagegallery",
            sourceNode?.id ?? "unknown",
            selectedSource,
            selectedImage,
            Math.round(width),
            Math.round(height)
        ].join(":"),
        ...(Array.isArray(gallery?.availableImages) ? {gallerySelection: selection} : {}),
        liveChangeTracking: true
    };
}

function isIgnoredPreview(sourceNode) {
    return isLocalImageGallerySourceNode(sourceNode)
        && !hasSelectedLocalImageGalleryImage(sourceNode);
}

function shouldSuppressBackendFallback(sourceNode) {
    return isIgnoredPreview(sourceNode);
}

function detachWatcher(controller) {
    if (controller.watchedLocalImageGalleryElement && controller.localImageGalleryChangeHandler) {
        controller.watchedLocalImageGalleryElement.removeEventListener?.('click', controller.localImageGalleryChangeHandler);
        controller.watchedLocalImageGalleryElement.removeEventListener?.('change', controller.localImageGalleryChangeHandler);
    }
    controller.watchedLocalImageGalleryElement = null;
    if (controller.localImageGalleryChangeTimeout != null) {
        clearTimeout(controller.localImageGalleryChangeTimeout);
        controller.localImageGalleryChangeTimeout = null;
    }
}

function attachWatcher(controller, sourceNode) {
    if (!isLocalImageGallerySourceNode(sourceNode)) {
        detachWatcher(controller);
        return;
    }

    const galleryElement = sourceNode?._gallery?.elements?.viewport
        || sourceNode?._gallery?.elements?.container
        || null;
    if (galleryElement === controller.watchedLocalImageGalleryElement) return;

    detachWatcher(controller);
    controller.watchedLocalImageGalleryElement = galleryElement;
    if (!galleryElement?.addEventListener) return;

    if (!controller.localImageGalleryChangeHandler) {
        controller.localImageGalleryChangeHandler = () => {
            // Keep the existing gallery change signal, but record its intent
            // when the event occurs, not after the selection handler settles.
            if (controller.localImageGalleryChangeTimeout != null) {
                clearTimeout(controller.localImageGalleryChangeTimeout);
            } else {
                controller.markLivePreviewPending();
            }
            controller.localImageGalleryChangeTimeout = setTimeout(() => {
                controller.localImageGalleryChangeTimeout = null;
                controller.scheduleAutoDetectCheck(0);
            }, 0);
        };
    }

    galleryElement.addEventListener('click', controller.localImageGalleryChangeHandler);
    galleryElement.addEventListener('change', controller.localImageGalleryChangeHandler);
}

export const localImageGalleryDetector = {
    getDimensions: getLocalImageGalleryDimensions,
    isIgnoredPreview,
    shouldSuppressBackendFallback,
    attachWatcher,
    detachWatcher
};
