// aspect_ratio_utils.js - Shared utilities for aspect ratio calculations and rendering
import { gcd } from "../canvas/aspect_ratio_math.js";

/**
 * Utility class for aspect ratio calculations and icon generation
 * Used by aspect_ratio_selector and preset_manager_dialog
 */
export class AspectRatioUtils {
    /**
     * Calculate aspect ratio from width and height
     * @param {number} width - Width in pixels
     * @param {number} height - Height in pixels
     * @returns {string} Aspect ratio string (e.g., "16:9")
     */
    static calculateAspectRatio(width, height) {
        const divisor = gcd(width, height);
        const w = width / divisor;
        const h = height / divisor;
        
        // Round to common aspect ratios
        const ratio = w / h;
        const commonRatios = {
            '21:9': 21/9,
            '16:9': 16/9,
            '3:2': 3/2,
            '4:3': 4/3,
            '5:4': 5/4,
            '1:1': 1,
            '4:5': 4/5,
            '3:4': 3/4,
            '2:3': 2/3,
            '9:16': 9/16,
            '9:21': 9/21
        };
        
        // Find closest common ratio (within 2% tolerance)
        let closestRatio = `${w}:${h}`;
        let minDiff = Infinity;
        
        for (const [name, value] of Object.entries(commonRatios)) {
            const diff = Math.abs(ratio - value);
            if (diff < minDiff && diff < 0.02) {
                minDiff = diff;
                closestRatio = name;
            }
        }
        
        return closestRatio;
    }

    /**
     * Fit the silhouette's nominal geometry inside the existing 20px slot.
     * Invalid dimensions have no meaningful silhouette; never emit invalid CSS.
     */
    static fitSilhouette(width, height) {
        if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
        const max = Math.max(width, height);
        const w = 16 * (width / max);
        const h = 16 * (height / max);
        return { width: w, height: h, radius: Math.min(2, w / 4, h / 4) };
    }

    static createAspectRatioSilhouette(width, height) {
        const slot = document.createElement('span');
        slot.className = 'resolution-master-ratio-silhouette';
        slot.setAttribute('aria-hidden', 'true');
        const fit = this.fitSilhouette(width, height);
        if (!fit) return slot;
        const shape = document.createElement('span');
        shape.className = 'resolution-master-ratio-silhouette-shape';
        shape.style.width = fit.width + 'px';
        shape.style.height = fit.height + 'px';
        shape.style.borderRadius = fit.radius + 'px';
        slot.appendChild(shape);
        return slot;
    }

    /**
     * Group presets by aspect ratio
     * @param {Object} presets - Object with preset names as keys and {width, height} as values
     * @returns {Object} Grouped presets by aspect ratio, sorted
     */
    static groupPresetsByAspectRatio(presets) {
        const grouped = {};
        
        for (const [name, dimensions] of Object.entries(presets)) {
            const ratio = this.calculateAspectRatio(dimensions.width, dimensions.height);
            
            if (!grouped[ratio]) {
                grouped[ratio] = [];
            }
            
            grouped[ratio].push({
                name,
                width: dimensions.width,
                height: dimensions.height,
                pixels: dimensions.width * dimensions.height,
                isCustom: dimensions.isCustom || false,
                isHidden: dimensions.isHidden || false
            });
        }
        
        // Sort presets within each group by pixel count (descending)
        for (const ratio in grouped) {
            grouped[ratio].sort((a, b) => b.pixels - a.pixels);
        }
        
        // Sort aspect ratios by their numeric value (landscape to portrait)
        const sortedGrouped = {};
        const sortedRatios = Object.keys(grouped).sort((a, b) => {
            const [aw, ah] = a.split(':').map(Number);
            const [bw, bh] = b.split(':').map(Number);
            return (bw / bh) - (aw / ah);
        });
        
        for (const ratio of sortedRatios) {
            sortedGrouped[ratio] = grouped[ratio];
        }
        
        return sortedGrouped;
    }

    /**
     * Updates scroll indicators for columns (adds "↓ Scroll for more" if needed)
     * @param {Array} columns - Array of column elements
     */
    static updateColumnScrollIndicators(columns) {
        columns.forEach(column => {
            // Preset list container is the 3rd child (after icon and ratio text)
            const presetListContainer = column.children[2];
            let scrollIndicator = column.children[3];
            
            const needsIndicator = presetListContainer && 
                                  presetListContainer.scrollHeight > presetListContainer.clientHeight;

            if (presetListContainer) {
                presetListContainer.classList.toggle('has-vertical-scrollbar', needsIndicator);
            }
            
            if (needsIndicator && !scrollIndicator) {
                scrollIndicator = document.createElement('div');
                scrollIndicator.className = 'resolution-master-aspect-ratio-column-scroll-indicator';
                scrollIndicator.textContent = '↓ Scroll for more';
                column.appendChild(scrollIndicator);
            } else if (!needsIndicator && scrollIndicator) {
                column.removeChild(scrollIndicator);
            }
        });
    }

    /**
     * Creates and manages horizontal scroll indicator ("→ Scroll right for more")
     * @param {HTMLElement} scrollWrapper - The scrollable wrapper element
     * @param {HTMLElement} container - The parent container to append indicator to
     * @param {Object} state - Object to store indicator reference {indicator: null}
     * @returns {Function} Update function to call when checking if indicator is needed
     */
    static createHorizontalScrollManager(scrollWrapper, container, state) {
        const updateIndicator = () => {
            const needsIndicator = scrollWrapper.scrollWidth > scrollWrapper.clientWidth;
            
            if (needsIndicator && !state.indicator) {
                // Create and add indicator
                state.indicator = document.createElement('div');
                state.indicator.className = 'resolution-master-aspect-ratio-horizontal-scroll-indicator';
                state.indicator.textContent = '→ Scroll right for more';
                
                // Enable horizontal scrolling with mouse wheel over the indicator
                state.indicator.addEventListener('wheel', (e) => {
                    e.preventDefault();
                    scrollWrapper.scrollLeft += e.deltaY;
                }, { passive: false });
                
                container.appendChild(state.indicator);
            } else if (!needsIndicator && state.indicator) {
                // Remove indicator (with safety check to prevent errors)
                if (state.indicator.parentNode === container) {
                    container.removeChild(state.indicator);
                }
                state.indicator = null;
            }
        };
        
        return updateIndicator;
    }
}
