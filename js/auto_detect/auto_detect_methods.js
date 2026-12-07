import { STALE_CALCULATION } from "../calculations/calculation_request.js";
import { findInputIndex, isInputConnected, inputLink, inputSource } from "../node/graph_inputs.js";
import { createModuleLogger } from "../log_system/log_funcs.js";
import { normalizeCalculationSettings } from "../calculations/calculation_settings.js";
import { isLivePreviewWidget } from "./source_detectors/shared.js";
import {
    attachSourceDetectorWatchers,
    detachSourceDetectorWatchers,
    getSourceDimensions,
    shouldSuppressBackendFallback
} from "./source_detectors/detector_registry.js";

const log = createModuleLogger('auto_detect_methods');
const AUTO_DETECT_FALLBACK_POLL_INTERVAL_MS = 1000;
const AUTO_DETECT_DEBOUNCE_MS = 30;
const AUTO_DETECT_FRONTEND_PREVIEW_WAIT_MS = 1000;
const AUTO_DETECT_FRONTEND_PREVIEW_RETRY_MS = 150;
const BACKEND_CACHE_UNAVAILABLE = Symbol('backend cache unavailable');
const AUTO_DETECT_WIDGET_WATCHERS_PROP = "__resolutionMasterAutoDetectWatchers";
const AUTO_DETECT_WIDGET_ORIGINAL_CALLBACK_PROP = "__resolutionMasterAutoDetectOriginalCallback";
const AUTO_DETECT_WIDGET_PATCHED_CALLBACK_PROP = "__resolutionMasterAutoDetectPatchedCallback";

// Undefined readiness denotes a detector whose normal signature is ready.
// Null readiness denotes dimensions reported before preview completion.
function previewReadiness(observation) {
    return observation?.readinessSignature === undefined
        ? observation?.signature ?? null : observation.readinessSignature;
}

function samePreviewObservation(first, second) {
    return (first?.signature ?? null) === (second?.signature ?? null) &&
        previewReadiness(first) === previewReadiness(second);
}

export const autoDetectMethods = {
    startAutoDetect() {
        if (this.dimensionCheckInterval) {
            this.refreshLivePreviewWatcher();
            this.scheduleAutoDetectCheck(0);
            return;
        }
        log.info('Auto-detect started', {
            nodeId: this.node?.id ?? null,
            source: this.node?.properties?.autoDetectSource || 'backend'
        });
        this.autoDetectStartedAtMs = Date.now();
        this.refreshLivePreviewWatcher();
        this.scheduleAutoDetectCheck(0);
        this.dimensionCheckInterval = setInterval(() => {
            this.refreshLivePreviewWatcher();
            this.scheduleAutoDetectCheck(0);
        }, AUTO_DETECT_FALLBACK_POLL_INTERVAL_MS);
    },

    invalidateDetection() {
        this._detectionRevision = (this._detectionRevision ?? 0) + 1;
        this._backendDimensionsRequest?.abort();
        this.deferAutoDetectCalculation()?.abort();
    },

    deferAutoDetectCalculation() {
        const operation = this._autoDetectCalculation;
        if (!operation) return;
        // The observer owns the operation until consumption, even after the
        // transport has settled. Revoke that ownership before any abort.
        this._autoDetectCalculation = null;
        // A different active transport has already superseded this operation.
        if (this._calculationRequest && this._calculationRequest !== operation.request) return;
        operation.dimensions.needsCalculation = true;
        if (this._calculationRequest === operation.request) return operation.request;
    },

    stopAutoDetect() {
        this.invalidateDetection();
        this._pendingDimensionCheck = false;
        const wasRunning = !!this.dimensionCheckInterval;
        if (this.dimensionCheckInterval) {
            clearInterval(this.dimensionCheckInterval);
            this.dimensionCheckInterval = null;
        }
        this.clearScheduledAutoDetectCheck();
        this.teardownLivePreviewWatcher();
        this.autoDetectStartedAtMs = null;
        if (wasRunning) {
            log.info('Auto-detect stopped', {
                nodeId: this.node?.id ?? null
            });
        }
    },

    clearScheduledAutoDetectCheck() {
        if (this.autoDetectCheckTimeout) {
            clearTimeout(this.autoDetectCheckTimeout);
            this.autoDetectCheckTimeout = null;
        }
    },

    scheduleAutoDetectCheck(delay = AUTO_DETECT_DEBOUNCE_MS) {
        if (this._disposed || this.hasLinkedParameter?.() || !this.node?.properties?.autoDetect) return;

        this.clearScheduledAutoDetectCheck();
        this.autoDetectCheckTimeout = setTimeout(() => {
            this.autoDetectCheckTimeout = null;
            this.refreshLivePreviewWatcher(false);
            this.checkForImageDimensions();
        }, Math.max(0, delay));
    },

    markLivePreviewPending() {
        this.invalidateDetection();
        this.lastLivePreviewChangeAtMs = Date.now();
        this.awaitingLivePreviewUntilMs = this.lastLivePreviewChangeAtMs + AUTO_DETECT_FRONTEND_PREVIEW_WAIT_MS;
    },

    invalidatePreviewChange() {
        // A later poll confirms an already announced change; it is not
        // a new cache freshness boundary, even after the preview wait expires.
        if (Number.isFinite(this.awaitingLivePreviewUntilMs)) {
            this.invalidateDetection();
            // The same announced source transition can refine its preview
            // after a cache observation. Re-evaluate that cache against the
            // original intent cutoff, not the previous read's watermark.
            this.lastBackendDimensionsTimestamp = null;
        } else this.markLivePreviewPending();
    },

    clearLivePreviewPending() {
        this.awaitingLivePreviewUntilMs = null;
    },

    isAwaitingLivePreview() {
        return Number.isFinite(this.awaitingLivePreviewUntilMs) && Date.now() < this.awaitingLivePreviewUntilMs;
    },

    isBackendCacheStaleForLivePreviewChange(dimensions) {
        if (!dimensions || !Number.isFinite(this.lastLivePreviewChangeAtMs)) return false;

        if (!Number.isFinite(dimensions.timestamp)) return true;
        return dimensions.timestamp * 1000 < this.lastLivePreviewChangeAtMs;
    },

    haveDifferentDimensions(first, second) {
        if (!first || !second) return false;
        return Math.round(Number(first.width) || 0) !== Math.round(Number(second.width) || 0)
            || Math.round(Number(first.height) || 0) !== Math.round(Number(second.height) || 0);
    },

    prepareAutoDetectWorkflowRestore() {
        // A pending observation from before configure cannot certify restored state.
        this.invalidateDetection();
        this.clearScheduledAutoDetectCheck();
        this.teardownLivePreviewWatcher();
        // A restored workflow owns its saved output, not the old retry.
        if (this.detectedDimensions) this.detectedDimensions.needsCalculation = false;
        this.lastLivePreviewChangeAtMs = null;
        this.restoredAutoDetectDimensions = null;
        this.autoDetectWorkflowRestorePending = !!this.node?.properties?.autoDetect;
        if (this.autoDetectWorkflowRestorePending) {
            log.debug('Prepared auto-detect workflow restore without recalculation', {
                nodeId: this.node?.id ?? null,
                savedWidth: this.widthWidget?.value ?? this.node?.properties?.valueX ?? null,
                savedHeight: this.heightWidget?.value ?? this.node?.properties?.valueY ?? null
            });
        }
    },

    shouldPreserveRestoredAutoDetectSettings(dimensions) {
        if (!dimensions) return false;

        const detectedWidth = Math.round(Number(dimensions.width) || 0);
        const detectedHeight = Math.round(Number(dimensions.height) || 0);

        if (this.autoDetectWorkflowRestorePending) {
            this.autoDetectWorkflowRestorePending = false;
            this.restoredAutoDetectDimensions = {
                width: detectedWidth,
                height: detectedHeight
            };
            return true;
        }

        const restored = this.restoredAutoDetectDimensions;

        if (restored) {
            const matchesRestoredSource = restored.width === detectedWidth
                && restored.height === detectedHeight;
            if (!matchesRestoredSource) {
                this.restoredAutoDetectDimensions = null;
            }
            return matchesRestoredSource;
        }

        const props = this.node?.properties;
        const savedWidth = Math.round(Number(props?.autoDetectWidth) || 0);
        const savedHeight = Math.round(Number(props?.autoDetectHeight) || 0);
        const matchesSavedSource = !this.detectedDimensions
            && savedWidth > 0
            && savedHeight > 0
            && savedWidth === detectedWidth
            && savedHeight === detectedHeight;

        if (matchesSavedSource) {
            this.restoredAutoDetectDimensions = {
                width: savedWidth,
                height: savedHeight
            };
        }
        return matchesSavedSource;
    },

    shouldPreferBackendDimensions(frontendDimensions, backendDimensions, previousBackendTimestamp) {
        if (!frontendDimensions || !backendDimensions) return false;
        if (!this.haveDifferentDimensions(frontendDimensions, backendDimensions)) return false;
        if (this.isBackendCacheStaleForLivePreviewChange(backendDimensions)) return false;

        if (!Number.isFinite(backendDimensions.timestamp)) return false;
        const backendTimestampMs = backendDimensions.timestamp * 1000;
        // A cache entry from before this detection session cannot supersede a live preview.
        if (Number.isFinite(this.autoDetectStartedAtMs) && backendTimestampMs < this.autoDetectStartedAtMs) return false;
        if (Number.isFinite(previousBackendTimestamp)) {
            if (backendDimensions.timestamp > previousBackendTimestamp) return true;
            // Keep a correction for the same preview/cache pair across polls;
            // a new frontend signature or invalidation revokes that precedence.
            return backendDimensions.timestamp === previousBackendTimestamp &&
                this.detectedDimensions?.source === "backend" &&
                this.detectedDimensions.signature === backendDimensions.signature &&
                frontendDimensions.signature != null &&
                this.detectedDimensions.correctedPreviewSignature === frontendDimensions.signature &&
                this.detectedDimensions.observationRevision === (this._detectionRevision ?? 0);
        }
        return Number.isFinite(this.autoDetectStartedAtMs);
    },

    refreshLivePreviewWatcher(scheduleOnChange = true) {
        if (!this.node?.properties?.autoDetect) {
            this.teardownLivePreviewWatcher();
            return;
        }

        const sourceNode = this.getConnectedSourceNode();
        const connection = this.getImageInputConnection();
        const previousConnection = this.watchedLivePreviewConnection;
        const sourceChanged = !previousConnection || previousConnection.source !== sourceNode ||
            previousConnection.link !== connection;
        if (sourceChanged) {
            this.teardownLivePreviewWatcher();
            if (previousConnection) this.markLivePreviewPending();
            this.watchedLivePreviewConnection = {source: sourceNode, link: connection};
        }

        if (!sourceNode) {
            this.detachLivePreviewElementWatcher();
            this.detachLivePreviewWidgetWatchers();
            detachSourceDetectorWatchers(this);
            return;
        }

        this.attachLivePreviewWidgetWatchers(sourceNode);
        this.attachLivePreviewElementWatcher(sourceNode?.imgs?.[0]);
        attachSourceDetectorWatchers(this, sourceNode);

        const dimensions = this.getConnectedPreviewDimensions();
        const previous = this.lastLivePreviewObservation;
        const ready = previewReadiness(dimensions);
        const readinessChanged = ready !== previewReadiness(previous);
        if (!samePreviewObservation(dimensions, previous)) {
            this.lastLivePreviewObservation = dimensions;
            if (!sourceChanged) this.invalidatePreviewChange();
            if (ready != null && (sourceChanged || readinessChanged)) {
                this.clearLivePreviewPending();
            }
            if (scheduleOnChange) this.scheduleAutoDetectCheck(0);
        }
    },

    teardownLivePreviewWatcher() {
        this.detachLivePreviewElementWatcher();
        this.detachLivePreviewWidgetWatchers();
        detachSourceDetectorWatchers(this);
        this.watchedLivePreviewConnection = null;
        this.lastLivePreviewObservation = null;
        this.clearLivePreviewPending();
    },

    detachLivePreviewElementWatcher() {
        if (this.watchedLivePreviewElement && this.livePreviewElementChangeHandler) {
            this.watchedLivePreviewElement.removeEventListener?.('load', this.livePreviewElementChangeHandler);
            this.watchedLivePreviewElement.removeEventListener?.('error', this.livePreviewElementChangeHandler);
        }
        this.watchedLivePreviewElement = null;
        this.livePreviewElementChangeHandler = null;
    },

    attachLivePreviewElementWatcher(preview) {
        if (preview === this.watchedLivePreviewElement) return;

        this.detachLivePreviewElementWatcher();
        this.watchedLivePreviewElement = preview || null;

        if (!preview?.addEventListener) return;

        const handler = () => {
            if (this.livePreviewElementChangeHandler !== handler) return;
            // Load/error is a readiness notification, not a new source intent.
            // Use the same signature transition as polling, including when
            // polling already observed this image before its load event.
            this.refreshLivePreviewWatcher(false);
            this.scheduleAutoDetectCheck(0);
        };
        this.livePreviewElementChangeHandler = handler;

        preview.addEventListener('load', this.livePreviewElementChangeHandler);
        preview.addEventListener('error', this.livePreviewElementChangeHandler);
    },

    detachLivePreviewWidgetWatchers() {
        if (!this.watchedLivePreviewWidgets?.size || !this.livePreviewWidgetChangeHandler) {
            this.watchedLivePreviewWidgets = new Set();
            this.livePreviewWidgetChangeHandler = null;
            return;
        }

        for (const widget of this.watchedLivePreviewWidgets) {
            widget?.[AUTO_DETECT_WIDGET_WATCHERS_PROP]?.delete(this.livePreviewWidgetChangeHandler);
            if (widget?.[AUTO_DETECT_WIDGET_WATCHERS_PROP]?.size === 0) {
                // A later extension may wrap our callback. Do not overwrite it.
                if (widget.callback === widget[AUTO_DETECT_WIDGET_PATCHED_CALLBACK_PROP]) {
                    widget.callback = widget[AUTO_DETECT_WIDGET_ORIGINAL_CALLBACK_PROP];
                }
                delete widget[AUTO_DETECT_WIDGET_WATCHERS_PROP];
                delete widget[AUTO_DETECT_WIDGET_ORIGINAL_CALLBACK_PROP];
                delete widget[AUTO_DETECT_WIDGET_PATCHED_CALLBACK_PROP];
            }
        }

        this.watchedLivePreviewWidgets = new Set();
        this.livePreviewWidgetChangeHandler = null;
    },

    attachLivePreviewWidgetWatchers(sourceNode) {
        const nextWidgets = new Set((sourceNode?.widgets || []).filter(isLivePreviewWidget));
        const currentWidgets = this.watchedLivePreviewWidgets || new Set();
        let changed = currentWidgets.size !== nextWidgets.size;
        if (!changed) {
            for (const widget of nextWidgets) {
                if (
                    !currentWidgets.has(widget) ||
                    widget.callback !== widget[AUTO_DETECT_WIDGET_PATCHED_CALLBACK_PROP]
                ) {
                    changed = true;
                    break;
                }
            }
        }
        if (!changed) return;

        this.detachLivePreviewWidgetWatchers();
        this.watchedLivePreviewWidgets = nextWidgets;

        const handler = (intent) => {
            // Callback invocation announces a change. Settlement merely asks
            // the existing observer to inspect the actual current source.
            if (intent) this.markLivePreviewPending();
            this.scheduleAutoDetectCheck(0);
            globalThis.requestAnimationFrame?.(() => {
                if (this.livePreviewWidgetChangeHandler === handler) this.scheduleAutoDetectCheck(0);
            });
        };
        this.livePreviewWidgetChangeHandler = handler;

        for (const widget of nextWidgets) {
            if (
                !widget[AUTO_DETECT_WIDGET_WATCHERS_PROP] ||
                widget.callback !== widget[AUTO_DETECT_WIDGET_PATCHED_CALLBACK_PROP]
            ) {
                const originalCallback = widget.callback;
                const watchers = widget[AUTO_DETECT_WIDGET_WATCHERS_PROP] || new Set();
                const patchedCallback = function(...args) {
                    // An async callback belongs to the subscribers present when it began.
                    const subscribers = [...watchers];
                    const notifyWatchers = intent => {
                        try {
                            // An older wrapper may still be called by another
                            // extension. Only the currently registered wrapper notifies.
                            if (widget[AUTO_DETECT_WIDGET_PATCHED_CALLBACK_PROP] !== patchedCallback) return;
                            for (const watcher of subscribers) {
                                if (watchers.has(watcher)) watcher(intent);
                            }
                        } catch (error) {
                            log.debug('Live preview widget watcher failed:', error);
                        }
                    };

                    notifyWatchers(true);
                    const result = originalCallback?.apply(this, args);
                    if (typeof result?.then === "function") {
                        const settled = () => notifyWatchers(false);
                        result.then(settled, settled);
                    }
                    return result;
                };

                widget[AUTO_DETECT_WIDGET_WATCHERS_PROP] = watchers;
                widget[AUTO_DETECT_WIDGET_ORIGINAL_CALLBACK_PROP] = originalCallback;
                widget[AUTO_DETECT_WIDGET_PATCHED_CALLBACK_PROP] = patchedCallback;
                widget.callback = patchedCallback;
            }

            widget[AUTO_DETECT_WIDGET_WATCHERS_PROP].add(this.livePreviewWidgetChangeHandler);
        }
    },

    setAutoDetectSource(source) {
        const normalizedSource = ['frontend', 'frontend-empty'].includes(source) ? source : 'backend';
        this.node.properties.autoDetectSource = normalizedSource;
        if (this.autoDetectSourceWidget) {
            this.autoDetectSourceWidget.value = normalizedSource;
        }
    },

    setRawAutoDetectDimensions(dimensions) {
        const width = dimensions ? Math.round(Number(dimensions.width) || 0) : 0;
        const height = dimensions ? Math.round(Number(dimensions.height) || 0) : 0;
        this.node.properties.autoDetectWidth = width;
        this.node.properties.autoDetectHeight = height;
        if (this.autoDetectWidthWidget) {
            this.autoDetectWidthWidget.value = width;
        }
        if (this.autoDetectHeightWidget) {
            this.autoDetectHeightWidget.value = height;
        }
    },

    setBackendFallbackWidgetValue(propertyName, value) {
        this.node.properties[propertyName] = value;
        const widget = this.backendFallbackWidgets?.[propertyName];
        if (widget) {
            widget.value = value;
        }
    },

    syncBackendFallbackWidgets() {
        if (!this.backendFallbackWidgets) return;

        const settings = normalizeCalculationSettings(
            this.node.properties,
            {},
            (cat) => this.getCategoryPresetsJSON(cat)
        );

        this.setBackendFallbackWidgetValue('autoFitOnChange', settings.autoFitOnChange);
        this.setBackendFallbackWidgetValue('autoResizeOnChange', settings.autoResizeOnChange);
        this.setBackendFallbackWidgetValue('autoSnapOnChange', settings.autoSnapOnChange);
        this.setBackendFallbackWidgetValue('smartFit', settings.smartFit);
        this.setBackendFallbackWidgetValue('useCustomCalc', settings.useCustomCalc);
        this.setBackendFallbackWidgetValue('preserveScalingRatio', settings.preserveScalingRatio);
        this.setBackendFallbackWidgetValue('preserveScalingSnap', settings.preserveScalingSnap);
        this.setBackendFallbackWidgetValue('selectedCategory', settings.selectedCategory);
        this.setBackendFallbackWidgetValue('snapValue', settings.snapValue);
        this.setBackendFallbackWidgetValue('upscaleValue', settings.upscaleValue);
        this.setBackendFallbackWidgetValue('targetResolution', settings.targetResolution);
        this.setBackendFallbackWidgetValue('targetMegapixels', settings.targetMegapixels);
        this.setBackendFallbackWidgetValue('autoDetectPresetsJSON', settings.presetsJson);
    },

    getAutoDetectLiveStatus() {
        if (!isInputConnected(this.node, findInputIndex(this.node, "input_image"))) {
            return {
                code: "disconnected"
            };
        }

        const sourceNode = this.getConnectedSourceNode();
        const previewDimensions = this.getConnectedPreviewDimensions();
        if (shouldSuppressBackendFallback(sourceNode)) {
            return {
                code: "empty"
            };
        }
        if (previewDimensions?.liveChangeTracking) {
            return {
                code: "live"
            };
        }
        if (previewDimensions) {
            return {
                code: "size"
            };
        }
        if (this.detectedDimensions?.source === "backend") {
            return {
                code: "cached"
            };
        }
        return {
            code: "waiting"
        };
    },

    async checkForImageDimensions() {
        if (this._isCheckingDimensions) {
            this._pendingDimensionCheck = true;
            return;
        }

        const node = this.node;
        if (this._disposed || this.hasLinkedParameter?.() || !node.properties?.autoDetect) return;
        this._isCheckingDimensions = true;
        try {
            this.refreshLivePreviewWatcher(false);
            if (!isInputConnected(node, findInputIndex(node, "input_image"))) {
                if (this.detectedDimensions) {
                    log.debug('Auto-detect dimensions cleared because input is disconnected', {
                        nodeId: node.id ?? null
                    });
                }
                this.detectedDimensions = null;
                this.autoDetectWorkflowRestorePending = false;
                this.restoredAutoDetectDimensions = null;
                this.setAutoDetectSource('backend');
                this.setRawAutoDetectDimensions(null);
                return;
            }

            const sourceNode = this.getConnectedSourceNode();
            const connection = this.getImageInputConnection();
            const revision = this._detectionRevision ?? 0;
            const previewDimensions = this.getConnectedPreviewDimensions();
            const suppressBackendFallback = shouldSuppressBackendFallback(sourceNode);
            const isCurrent = () => {
                if (this._disposed || this.hasLinkedParameter?.() || !node.properties.autoDetect ||
                    revision !== (this._detectionRevision ?? 0)) return false;
                const currentSource = this.getConnectedSourceNode();
                if (isInputConnected(node, findInputIndex(node, "input_image")) &&
                    currentSource === sourceNode &&
                    this.getImageInputConnection() === connection &&
                    samePreviewObservation(this.getConnectedPreviewDimensions(), previewDimensions) &&
                    shouldSuppressBackendFallback(currentSource) === suppressBackendFallback) return true;
                // Admit the actual transition now, through the same observer
                // as native callbacks and polling, not as a second intent.
                this.refreshLivePreviewWatcher(false);
                if (revision === (this._detectionRevision ?? 0)) this.invalidatePreviewChange();
                this._pendingDimensionCheck = true;
                return false;
            };
            if (!previewDimensions && suppressBackendFallback) {
                if (this.detectedDimensions) {
                    log.debug('Auto-detect dimensions cleared because frontend source has no active selection', {
                        nodeId: node.id ?? null
                    });
                }
                this.clearLivePreviewPending();
                this.detectedDimensions = null;
                this.autoDetectWorkflowRestorePending = false;
                this.restoredAutoDetectDimensions = null;
                this.setAutoDetectSource('frontend-empty');
                this.setRawAutoDetectDimensions(null);
                return;
            } else if (!previewDimensions && this.isAwaitingLivePreview()) {
                this.scheduleAutoDetectCheck(AUTO_DETECT_FRONTEND_PREVIEW_RETRY_MS);
                return;
            }

            // Defer observation acceptance while a user calculation owns the
            // transport. In particular do not consume its cache watermark.
            if (this._calculationRequest) return;
            const previousBackendTimestamp = this.lastBackendDimensionsTimestamp;
            const backendRead = await this.getBackendDetectedDimensions();
            if (!isCurrent() || this._calculationRequest) return;
            const backendUnavailable = backendRead === BACKEND_CACHE_UNAVAILABLE;
            const backendDimensions = backendUnavailable ? null : backendRead;
            if (!backendUnavailable && !backendDimensions) this.lastBackendDimensionsTimestamp = null;
            if (Number.isFinite(backendDimensions?.timestamp)) {
                this.lastBackendDimensionsTimestamp = backendDimensions.timestamp;
            }
            const backendCacheIsStale = this.isBackendCacheStaleForLivePreviewChange(backendDimensions);
            if (!previewDimensions && backendCacheIsStale) {
                log.debug('Ignoring stale backend dimensions after frontend source change', {
                    nodeId: node.id ?? null,
                    width: backendDimensions.width,
                    height: backendDimensions.height,
                    backendTimestamp: backendDimensions.timestamp,
                    livePreviewChangeAt: this.lastLivePreviewChangeAtMs
                });
                this.scheduleAutoDetectCheck(AUTO_DETECT_FALLBACK_POLL_INTERVAL_MS);
                return;
            }

            let dimensions = previewDimensions || backendDimensions;
            // A transport failure is not an authoritative cache miss.
            const previous = this.detectedDimensions;
            if (backendUnavailable && previous?.source === "backend" &&
                previous.observationRevision === revision &&
                (previous.correctedPreviewSignature ?? null) === (previewDimensions?.signature ?? null)) {
                dimensions = previous;
            }
            if (this.shouldPreferBackendDimensions(previewDimensions, backendDimensions, previousBackendTimestamp)) {
                log.debug('Backend dimensions corrected frontend auto-detect result', {
                    nodeId: node.id ?? null,
                    frontendWidth: previewDimensions.width,
                    frontendHeight: previewDimensions.height,
                    backendWidth: backendDimensions.width,
                    backendHeight: backendDimensions.height,
                    backendTimestamp: backendDimensions.timestamp
                });
                dimensions = {...backendDimensions,
                    correctedPreviewSignature: previewDimensions.signature};
            }
            if (!dimensions) {
                if (this.detectedDimensions) {
                    log.debug('Auto-detect dimensions cleared', {
                        nodeId: node.id ?? null
                    });
                }
                // A missing preview is not a changed source. Retain the serialized
                // acknowledgment during restore; Python still checks the actual tensor.
                const p = node.properties;
                const preserveAcknowledgment = p.autoDetectSource === 'frontend' &&
                    p.autoDetectWidth > 0 && p.autoDetectHeight > 0 &&
                    (this.autoDetectWorkflowRestorePending || this.restoredAutoDetectDimensions || !this.detectedDimensions);
                this.detectedDimensions = null;
                if (!preserveAcknowledgment) {
                    this.setAutoDetectSource('backend');
                    this.setRawAutoDetectDimensions(null);
                }
                return;
            }

            // Keep saved output settings while the restored source dimensions stay the same.
            // Preview URLs and frontend/backend signatures can change during workflow loading
            // without the source image itself changing size.
            if (this.shouldPreserveRestoredAutoDetectSettings(dimensions)) {
                log.debug('Keeping saved output settings for restored auto-detect dimensions', {
                    nodeId: node.id ?? null,
                    width: dimensions.width,
                    height: dimensions.height
                });
                this.detectedDimensions = {...dimensions, observationRevision: revision, needsCalculation: false};
                // Observation source and execution acknowledgment are distinct.
                // Keep a confirmed saved result even when only a matching backend
                // cache is available; saving again must not erase that confirmation.
                const p = node.properties;
                const acknowledged = p.autoDetectSource === 'frontend' &&
                    p.autoDetectWidth === dimensions.width && p.autoDetectHeight === dimensions.height;
                this.setAutoDetectSource(acknowledged ? 'frontend' : 'backend');
                this.setRawAutoDetectDimensions(dimensions);
                this.requestCanvasUpdate(true);
                return;
            }

            const previousSignature = this.detectedDimensions?.signature || null;
            const nextSignature = dimensions.signature || null;
            const hasNewDimensions =
                this.detectedDimensions?.needsCalculation ||
                !this.detectedDimensions ||
                this.detectedDimensions.width !== dimensions.width ||
                this.detectedDimensions.height !== dimensions.height ||
                this.detectedDimensions.source !== dimensions.source ||
                (nextSignature && previousSignature !== nextSignature);

            if (hasNewDimensions) {
                // The observation is accepted; only a lifecycle/source
                // invalidation of this operation can make it unfinished again.
                // Observation alone does not establish that automation was applied.
                this.setAutoDetectSource('backend');
                this.setRawAutoDetectDimensions(dimensions);
                const observation = {...dimensions, observationRevision: revision, needsCalculation: false};
                this.detectedDimensions = observation;
                log.info('Auto-detected image dimensions changed', {
                    nodeId: node.id ?? null,
                    source: dimensions.source,
                    width: dimensions.width,
                    height: dimensions.height,
                    liveChangeTracking: !!dimensions.liveChangeTracking
                });

                const props = node.properties;
                const pending = this.requestBackendCalculation('auto_detect', {
                    width: dimensions.width,
                    height: dimensions.height
                });
                const operation = {dimensions: observation, request: this._calculationRequest};
                this._autoDetectCalculation = operation;
                let result;
                try {
                    result = await pending;
                    if (this._autoDetectCalculation !== operation ||
                        !isCurrent() || result === STALE_CALCULATION) return;
                } finally {
                    if (this._autoDetectCalculation === operation) this._autoDetectCalculation = null;
                }
                if (result) {
                    if (this.applyBackendCalculationResult(result) === true && dimensions.source === 'frontend') {
                        this.setAutoDetectSource('frontend');
                    }
                } else if (props.autoDetect && this.widthWidget && this.heightWidget) {
                    this.setDimensions(this.detectedDimensions.width, this.detectedDimensions.height);
                }

                this.requestCanvasUpdate(true);
            } else {
                // Revalidate an unchanged observation without recalculating it.
                this.detectedDimensions = {...dimensions, observationRevision: revision, needsCalculation: false};
            }
        } catch (error) {
            log.error('Error checking for image dimensions:', error);
        } finally {
            this._isCheckingDimensions = false;
            if (this._pendingDimensionCheck) {
                this._pendingDimensionCheck = false;
                this.scheduleAutoDetectCheck(0);
            }
        }
    },

    getImageInputConnection() {
        const index = findInputIndex(this.node, "input_image");
        if (!isInputConnected(this.node, index)) return null;
        const link = inputLink(this.node, index, this.app?.graph);
        // Snapshot the effective public link, not an output/unrelated slot
        // notification or the mutable link object itself.
        return JSON.stringify([index, link?.id ?? this.node.inputs?.[index]?.link ?? null,
            link?.origin_id ?? null, link?.origin_slot ?? null]);
    },

    getConnectedSourceNode() {
        return inputSource(this.node, findInputIndex(this.node, "input_image"), this.app?.graph);
    },

    getConnectedPreviewDimensions() {
        const sourceNode = this.getConnectedSourceNode();
        const watched = this.watchedLivePreviewConnection;
        const previous = watched && watched.source === sourceNode && watched.link === this.getImageInputConnection()
            ? this.lastLivePreviewObservation : null;
        return getSourceDimensions(sourceNode, previous);
    },

    async getBackendDetectedDimensions() {
        if (this.node.id == null) return null;

        const request = new AbortController();
        this._backendDimensionsRequest = request;
        try {
            const response = await fetch(`/resolutionmaster/dimensions/${encodeURIComponent(this.node.id)}`, {
                cache: 'no-store', signal: request.signal
            });
            if (!response.ok) return BACKEND_CACHE_UNAVAILABLE;

            const data = await response.json();
            if (data?.found === false) return null;
            if (data?.found !== true) return BACKEND_CACHE_UNAVAILABLE;

            const width = Number(data.width);
            const height = Number(data.height);
            const timestamp = data.timestamp == null ? NaN : Number(data.timestamp);
            if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
                return BACKEND_CACHE_UNAVAILABLE;
            }

            return {
                width: Math.round(width),
                height: Math.round(height),
                source: "backend",
                timestamp: Number.isFinite(timestamp) ? timestamp : null,
                signature: `backend:${this.node.id}:${Number.isFinite(timestamp) ? timestamp : "no-ts"}:${Math.round(width)}x${Math.round(height)}`
            };
        } catch (error) {
            if (request.signal.aborted) return BACKEND_CACHE_UNAVAILABLE;
            const message = error?.message || String(error);
            if (this._lastBackendDimensionError !== message) {
                this._lastBackendDimensionError = message;
                log.debug('Backend dimensions unavailable:', error);
            }
            return BACKEND_CACHE_UNAVAILABLE;
        } finally {
            if (this._backendDimensionsRequest === request) this._backendDimensionsRequest = null;
        }
    }
};
