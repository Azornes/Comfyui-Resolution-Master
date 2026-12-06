// drag_drop_handler.js - Drag & Drop handling for preset_manager_dialog

/**
 * Helper class for handling drag & drop operations
 */
export class DragDropHandler {
    /**
     * Sets a drop indicator line at the top of an element
     * @param {HTMLElement} element - The element to show the indicator on
     * @param {string} operation - reorder, move, error, or clone
     */
    static setDropIndicatorTop(element, operation = 'reorder') {
        if (!element) return;
        
        // Remove all indicator classes first
        element.classList.remove('resolution-master-drag-drop-indicator-top', 'resolution-master-drag-drop-indicator-top-move', 'resolution-master-drag-drop-indicator-top-error', 'resolution-master-drag-drop-indicator-top-clone');
        
        // Add appropriate class based on color
        if (operation === 'move') {
            element.classList.add('resolution-master-drag-drop-indicator-top-move');
        } else if (operation === 'error') {
            element.classList.add('resolution-master-drag-drop-indicator-top-error');
        } else if (operation === 'clone') {
            element.classList.add('resolution-master-drag-drop-indicator-top-clone');
        } else {
            element.classList.add('resolution-master-drag-drop-indicator-top');
        }
    }

    /**
     * Sets a drop indicator line at the bottom of an element
     * @param {HTMLElement} element - The element to show the indicator on
     * @param {string} operation - reorder, move, error, or clone
     */
    static setDropIndicatorBottom(element, operation = 'reorder') {
        if (!element) return;
        
        // Remove all indicator classes first
        element.classList.remove('resolution-master-drag-drop-indicator-bottom', 'resolution-master-drag-drop-indicator-bottom-move', 'resolution-master-drag-drop-indicator-bottom-error', 'resolution-master-drag-drop-indicator-bottom-clone');
        
        // Add appropriate class based on color
        if (operation === 'move') {
            element.classList.add('resolution-master-drag-drop-indicator-bottom-move');
        } else if (operation === 'error') {
            element.classList.add('resolution-master-drag-drop-indicator-bottom-error');
        } else if (operation === 'clone') {
            element.classList.add('resolution-master-drag-drop-indicator-bottom-clone');
        } else {
            element.classList.add('resolution-master-drag-drop-indicator-bottom');
        }
    }

    /**
     * Clears the drop indicator from an element
     * @param {HTMLElement} element - The element to clear the indicator from
     */
    static clearDropIndicator(element) {
        if (!element) return;
        
        // Remove all indicator classes
        element.classList.remove(
            'resolution-master-drag-drop-indicator-top',
            'resolution-master-drag-drop-indicator-top-move',
            'resolution-master-drag-drop-indicator-top-error',
            'resolution-master-drag-drop-indicator-top-clone',
            'resolution-master-drag-drop-indicator-bottom',
            'resolution-master-drag-drop-indicator-bottom-move',
            'resolution-master-drag-drop-indicator-bottom-error',
            'resolution-master-drag-drop-indicator-bottom-clone'
        );
    }

    /**
     * Gets the first category header element
     * @param {HTMLElement} container - The container to search in
     * @returns {HTMLElement|null} The first category header or null
     */
    static getFirstCategoryHeader(container) {
        const firstCategorySection = container.querySelector('[data-category-index="0"]');
        if (firstCategorySection) {
            return firstCategorySection.querySelector('div[draggable="true"]');
        }
        return null;
    }

    /**
     * Gets the next category header element
     * @param {HTMLElement} container - The container to search in
     * @param {number} currentIndex - The current category index
     * @returns {HTMLElement|null} The next category header or null
     */
    static getNextCategoryHeader(container, currentIndex) {
        const nextCategorySection = container.querySelector(`[data-category-index="${currentIndex + 1}"]`);
        if (nextCategorySection) {
            return nextCategorySection.querySelector('div[draggable="true"]');
        }
        return null;
    }
}
