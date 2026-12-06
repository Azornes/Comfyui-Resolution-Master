import { glyphMarkup } from "../../utils/semantic_glyphs.js";
// preset_ui_components.js - UI component creation helpers for preset_manager_dialog

/**
 * Helper class for creating UI components used in preset_manager_dialog
 */
export class PresetUIComponents {
    /**
     * Creates an action button for preset items
     * @param {string} role - Semantic glyph role
     * @param {string} tooltip - Tooltip text
     * @param {Function} onClick - Click handler
     * @returns {HTMLElement} The button element
     */
    static createActionButton(role, tooltip, onClick) {
        const btn = document.createElement('button');
        btn.className = 'resolution-master-preset-ui-action-btn';
        
        btn.innerHTML = glyphMarkup(role);
        btn.setAttribute("aria-label",tooltip);

        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            onClick();
        });

        return btn;
    }

    /**
     * Creates a footer button
     * @param {string} text - Button text
     * @param {string} style - Button style ('primary' or 'secondary')
     * @param {Function} onClick - Click handler
     * @returns {HTMLElement} The button element
     */
    static createFooterButton(text, style, onClick) {
        const btn = document.createElement('button');
        btn.className = `resolution-master-preset-ui-footer-btn resolution-master-preset-ui-footer-btn-${style}`;
        
        btn.textContent = text;

        btn.addEventListener('click', onClick);

        return btn;
    }

}
