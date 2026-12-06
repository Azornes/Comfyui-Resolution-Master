import { glyphMarkup } from "../../utils/semantic_glyphs.js";
// preset_ui_components.js - UI component creation helpers for preset_manager_dialog

/**
 * Helper class for creating UI components used in preset_manager_dialog
 */
export class PresetUIComponents {
    /**
     * Adds hover effects to a button element
     * @param {HTMLElement} button - The button element
     * @param {string} hoverBg - Background color on hover
     * @param {string} normalBg - Normal background color
     * @param {string} hoverBorder - Border color on hover (optional)
     * @param {string} normalBorder - Normal border color (optional)
     */
    static addButtonHoverEffects(button, hoverBg, normalBg, hoverBorder = null, normalBorder = null) {
        button.addEventListener('mouseenter', () => {
            button.style.background = hoverBg;
            if (hoverBorder) button.style.borderColor = hoverBorder;
        });
        button.addEventListener('mouseleave', () => {
            button.style.background = normalBg;
            if (normalBorder) button.style.borderColor = normalBorder;
        });
    }

    /**
     * Creates a form group (label + input)
     * @param {string} label - Label text
     * @param {string} id - Input ID
     * @param {string} type - Input type
     * @param {string} placeholder - Placeholder text
     * @param {string} value - Initial value
     * @returns {HTMLElement} The form group element
     */
    static createFormGroup(label, id, type, placeholder, value = '') {
        const group = document.createElement('div');
        group.className = 'resolution-master-preset-ui-form-group';

        const labelEl = document.createElement('label');
        labelEl.htmlFor = id;
        labelEl.textContent = label;
        labelEl.className = 'resolution-master-preset-ui-form-label';

        const input = document.createElement('input');
        input.id = id;
        input.type = type;
        input.placeholder = placeholder;
        input.value = value;
        input.className = 'resolution-master-preset-ui-form-input';
        
        if (type === 'number') {
            input.min = '64';
            input.step = '1';
        }

        group.appendChild(labelEl);
        group.appendChild(input);

        return group;
    }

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
