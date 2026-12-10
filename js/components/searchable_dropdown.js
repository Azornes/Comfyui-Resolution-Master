import { createModuleLogger } from "../log_system/log_funcs.js";
import { glyphMarkup } from "../utils/semantic_glyphs.js";
import { createModalWrapper } from "../utils/dialog_helper.js";

const log = createModuleLogger('searchable_dropdown');
const itemText=item=>typeof item==="string"?item:item.text;
const itemKey=item=>typeof item==="string"?item:item.key??item.text;
const searchText=value=>String(value??"").toLowerCase().replaceAll("×","x");

export class SearchableDropdown {
    constructor() {
        this.modalWrapper = null;
        this.overlay = null;
        this.container = null;
        this.searchInput = null;
        this.itemsContainer = null;
        this.isActive = false;
        this.items = [];
        this.filteredItems = [];
        this.selectedIndex = -1;
        this.callback = null;
        this.isExpanded = false;
        this.expandTimer = null;
        this.focusTimer = null;

        this.ITEM_HEIGHT = 28; // Height per item in pixels (padding + line-height)
        this.DEFAULT_MAX_HEIGHT = 300; // Default max-height of itemsContainer
        this.EXPANDED_BOTTOM_MARGIN = 0; // Bottom margin when expanded
        
    }

    /**
     * Shows a searchable dropdown menu
     * @param {Array<string>} items - Array of items to display
     * @param {Object} options - Configuration options
     * @param {Event} options.event - Mouse event for positioning
     * @param {Function} options.callback - Callback function when item is selected
     * @param {string} options.title - Optional title for the dropdown
     * @param {boolean} options.allowCustomValues - Whether to allow custom values via Enter key (default: false)
     * @param {boolean} options.initialExpanded - Initial expanded state (default: false)
     * @param {Function} options.onExpandedChange - Callback when expanded state changes
     */
    show(items, options = {}) {
        // Always ensure we're fully cleaned up before showing
        if (this.isActive || this.container) {
            this.hide();
        }

        this.items = items || [];
        this.filteredItems = [...this.items];
        this.callback = options.callback;
        this.allowCustomValues = options.allowCustomValues || false;
        this.onExpandedChange = options.onExpandedChange;
        this.isActive = true;
        this.selectedIndex = -1;
        this.isExpanded = options.initialExpanded || false;

        this.modalWrapper = createModalWrapper({
            className: 'resolution-master-searchable-dropdown',
            overlayClassName: 'resolution-master-searchable-dropdown-overlay',
            onClose: () => {
                if (this.isActive) {
                    this.hide();
                }
            }
        });
        this.overlay = this.modalWrapper.overlay;
        this.container = this.modalWrapper.dialog;

        const event = options.event;
        let x = 100;
        let y = 100;
        
        if (event) {
            x = event.clientX || event.pageX || 100;
            y = event.clientY || event.pageY || 100;
        }
        
        const initialTop = Math.max(10, Math.min(y, window.innerHeight - 400));
        this.container.style.left = `${Math.max(10, Math.min(x, window.innerWidth - 300))}px`;
        this.container.style.top = `${initialTop}px`;
        this.originalTop = initialTop; // Store original position for later restoration

        if (options.title) {
            const titleContainer = document.createElement('div');
            titleContainer.className = 'resolution-master-searchable-dropdown-title-container';
            
            const title = document.createElement('div');
            title.className = 'resolution-master-searchable-dropdown-title';
            title.textContent = options.title;
            
            const closeButton = document.createElement('button');
            closeButton.className = 'resolution-master-searchable-dropdown-close-btn';
            closeButton.textContent = '×';
            closeButton.addEventListener('click', (e) => {
                e.stopPropagation();
                this.hide();
            });
            
            titleContainer.appendChild(title);
            titleContainer.appendChild(closeButton);
            this.container.appendChild(titleContainer);
        }

        this.searchInput = document.createElement('input');
        this.searchInput.type = 'text';
        this.searchInput.placeholder = 'Search...';
        this.searchInput.className = 'resolution-master-searchable-dropdown-search';
        this.searchInput.addEventListener('input', () => this.filterItems());
        this.searchInput.addEventListener('keydown', (e) => this.handleKeyDown(e));
        this.container.appendChild(this.searchInput);

        this.itemsContainer = document.createElement('div');
        this.itemsContainer.className = 'resolution-master-searchable-dropdown-items';
        this.container.appendChild(this.itemsContainer);

        this.expandButton = document.createElement('button');
        this.expandButton.className = 'resolution-master-searchable-dropdown-expand-btn';
        this.expandButton.textContent = 'Show All';
        this.expandButton.addEventListener('click', (e) => {
            e.stopPropagation();
            this.toggleExpand();
        });
        this.container.appendChild(this.expandButton);

        this.countIndicator = document.createElement('div');
        this.countIndicator.className = 'resolution-master-searchable-dropdown-count';
        this.container.appendChild(this.countIndicator);

        this.renderItems();
        
        if (this.isExpanded) {
            // Deferred layout belongs to this open session.
            this.expandTimer = setTimeout(() => {
                this.expandTimer = null;
                if (this.expandButton.style.display !== 'none') {
                    this.applyExpandedState();
                }
            }, 0);
        }

        this.focusTimer = setTimeout(() => {
            this.focusTimer = null;
            this.searchInput.focus();
        }, 50);
    }

    renderItems() {
        this.itemsContainer.innerHTML = '';

        if (this.filteredItems.length === 0) {
            const noResults = document.createElement('div');
            noResults.className = 'resolution-master-searchable-dropdown-no-results';
            
            if (this.allowCustomValues && this.searchInput.value.trim()) {
                const noResultsText = document.createElement('div');
                noResultsText.textContent = 'No results found';
                noResults.appendChild(noResultsText);
                
                const useCustomButton = document.createElement('button');
                useCustomButton.className = 'resolution-master-searchable-dropdown-use-custom-btn';
                useCustomButton.textContent = 'Use Custom Value';
                useCustomButton.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.selectItem(this.searchInput.value.trim());
                });
                noResults.appendChild(useCustomButton);
                
                const hintText = document.createElement('div');
                hintText.className = 'resolution-master-searchable-dropdown-hint';
                hintText.textContent = 'Press Enter to use custom value';
                noResults.appendChild(hintText);
            } else {
                noResults.textContent = 'No results found';
            }
            
            this.itemsContainer.appendChild(noResults);
            this.updateCountIndicator();
            return;
        }

        const searchTerm = this.searchInput.value.toLowerCase().trim();

        let group;
        this.filteredItems.forEach((item, index) => {
            // Group headings are not options and never consume a keyboard index.
            const itemGroup=typeof item==="object"?item.group:undefined;
            if(itemGroup&&itemGroup!==group){
                const heading=document.createElement("div");
                heading.className="resolution-master-searchable-dropdown-group";
                heading.textContent=itemGroup;
                this.itemsContainer.appendChild(heading);
            }
            group=itemGroup;
            const text = itemText(item);
            const isCustom = typeof item === 'object' && item.isCustom;
            
            const itemElement = document.createElement('div');
            itemElement.className = 'resolution-master-searchable-dropdown-item';

            const customIndicator = isCustom ? glyphMarkup("custom",{before:6}) : '';

            if (searchTerm) {
                const lowerItem = text.toLowerCase();
                const matchIndex = lowerItem.indexOf(searchTerm);
                
                if (matchIndex !== -1) {
                    const before = text.substring(0, matchIndex);
                    const match = text.substring(matchIndex, matchIndex + searchTerm.length);
                    const after = text.substring(matchIndex + searchTerm.length);
                    
                    itemElement.innerHTML = `${this.escapeHtml(before)}<span class="resolution-master-searchable-dropdown-highlight">${this.escapeHtml(match)}</span>${this.escapeHtml(after)}${customIndicator}`;
                } else {
                    itemElement.innerHTML = `${this.escapeHtml(text)}${customIndicator}`;
                }
            } else {
                itemElement.innerHTML = `${this.escapeHtml(text)}${customIndicator}`;
            }

            if(typeof item==="object"&&Number.isFinite(item.width)&&Number.isFinite(item.height)&&item.width>0&&item.height>0){
                const thumb=document.createElement("span");
                thumb.className="resolution-master-searchable-dropdown-aspect";
                const frame=document.createElement("span");
                const scale=22/Math.max(item.width,item.height);
                frame.style.width=Math.max(2,item.width*scale)+"px";
                frame.style.height=Math.max(2,item.height*scale)+"px";
                thumb.appendChild(frame);
                itemElement.insertBefore(thumb,itemElement.firstChild);
                itemElement.classList.add("preset");
            }
            itemElement.addEventListener('mouseenter', () => {
                this.selectedIndex = index;
                this.updateSelection();
            });

            itemElement.addEventListener('mouseleave', () => {
                if (this.selectedIndex === index) {
                    this.selectedIndex = -1;
                    this.updateSelection();
                }
            });

            // Click handler - return the text value, not the object
            itemElement.addEventListener('click', () => {
                this.selectItem(itemKey(item));
            });

            this.itemsContainer.appendChild(itemElement);
        });

        this.updateSelection();
        this.updateCountIndicator();
    }

    filterItems() {
        const searchTerm = this.searchInput.value.toLowerCase().trim();
        
        if (!searchTerm) {
            this.filteredItems = [...this.items];
        } else {
            this.filteredItems = this.items.filter(item => {
                const searchable=searchText(itemText(item)+" "+(typeof item==="object"?item.group??"":""));
                return searchTerm.split(/\s+/).every(term=>searchable.includes(searchText(term)));
            });
        }

        this.selectedIndex = -1;
        this.renderItems();
    }

    updateSelection() {
        const items = this.itemsContainer.querySelectorAll('.resolution-master-searchable-dropdown-item');
        items.forEach((item, index) => {
            if (index === this.selectedIndex) {
                item.classList.add('selected');
                item.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            } else {
                item.classList.remove('selected');
            }
        });
    }

    updateCountIndicator() {
        const total = this.items.length;
        const shown = this.filteredItems.length;
        
        if (shown === total) {
            this.countIndicator.textContent = `${total} item${total !== 1 ? 's' : ''}`;
        } else {
            this.countIndicator.textContent = `${shown} of ${total} item${total !== 1 ? 's' : ''}`;
        }
        
        if (this.expandButton) {
            const neededHeight = Math.max(this.filteredItems.length * this.ITEM_HEIGHT,this.itemsContainer.scrollHeight||0);
            
            if (neededHeight > this.DEFAULT_MAX_HEIGHT) {
                this.expandButton.style.display = 'block';
            } else {
                this.expandButton.style.display = 'none';
                if (this.isExpanded) {
                    this.isExpanded = false;
                    this.itemsContainer.style.maxHeight = `${this.DEFAULT_MAX_HEIGHT}px`;
                    this.container.style.maxHeight = '400px';
                }
            }
        }
    }

    handleKeyDown(e) {
        switch (e.key) {
            case 'ArrowDown':
                e.preventDefault();
                if (this.filteredItems.length > 0) {
                    this.selectedIndex = Math.min(this.selectedIndex + 1, this.filteredItems.length - 1);
                    this.updateSelection();
                }
                break;

            case 'ArrowUp':
                e.preventDefault();
                if (this.filteredItems.length > 0) {
                    this.selectedIndex = Math.max(this.selectedIndex - 1, -1);
                    this.updateSelection();
                }
                break;

            case 'Enter':
                e.preventDefault();
                if (this.selectedIndex >= 0 && this.selectedIndex < this.filteredItems.length) {
                    this.selectItem(itemKey(this.filteredItems[this.selectedIndex]));
                } else if (this.filteredItems.length === 1) {
                    this.selectItem(itemKey(this.filteredItems[0]));
                } else if (this.allowCustomValues && this.searchInput.value.trim()) {
                    this.selectItem(this.searchInput.value.trim());
                }
                break;

            case 'Escape':
                e.preventDefault();
                this.hide();
                break;

            case 'Home':
                e.preventDefault();
                if (this.filteredItems.length > 0) {
                    this.selectedIndex = 0;
                    this.updateSelection();
                }
                break;

            case 'End':
                e.preventDefault();
                if (this.filteredItems.length > 0) {
                    this.selectedIndex = this.filteredItems.length - 1;
                    this.updateSelection();
                }
                break;
        }
    }

    applyExpandedState() {
        if (!this.isExpanded) return;
        
        // Get current dimensions BEFORE making any changes
        const currentRect = this.container.getBoundingClientRect();
        const currentItemsHeight = this.itemsContainer.getBoundingClientRect().height;
        
        const overhead = currentRect.height - currentItemsHeight;
        
        // Calculate how much height we need for all items (no extra padding)
        const neededHeight = Math.max(this.filteredItems.length * this.ITEM_HEIGHT,this.itemsContainer.scrollHeight||0);
        
        const maxAllowedItemsHeight = window.innerHeight - this.EXPANDED_BOTTOM_MARGIN - overhead;
        const expandedItemsHeight = Math.min(neededHeight, maxAllowedItemsHeight);
        
        const totalContainerHeight = expandedItemsHeight + overhead;
        
        // Use viewport-relative position (getBoundingClientRect gives us position relative to viewport)
        const currentViewportTop = currentRect.top;
        
        // Calculate what the bottom would be if we expand from current viewport position
        const potentialBottom = currentViewportTop + totalContainerHeight;
        
        // If it would overflow viewport, calculate new position BEFORE setting heights
        if (potentialBottom > window.innerHeight - this.EXPANDED_BOTTOM_MARGIN) {
            let newViewportTop = window.innerHeight - totalContainerHeight - this.EXPANDED_BOTTOM_MARGIN;
            newViewportTop = Math.max(10, newViewportTop);
            
            // Convert viewport-relative position to document-relative position
            const newDocumentTop = newViewportTop + window.pageYOffset;
            this.container.style.top = `${newDocumentTop}px`;
        }
        
        this.itemsContainer.style.maxHeight = `${expandedItemsHeight}px`;
        this.container.style.maxHeight = `${totalContainerHeight}px`;
        this.expandButton.textContent = 'Show Less';
    }

    toggleExpand() {
        this.isExpanded = !this.isExpanded;
        
        if (this.onExpandedChange) {
            this.onExpandedChange(this.isExpanded);
        }
        
        if (this.isExpanded) {
            this.applyExpandedState();
        } else {
            this.itemsContainer.style.maxHeight = `${this.DEFAULT_MAX_HEIGHT}px`;
            this.container.style.maxHeight = '400px';
            this.expandButton.textContent = 'Show All';
            
            this.container.style.top = `${this.originalTop}px`;
        }
    }

    selectItem(item) {
        log.debug(`Item selected: ${item}`);
        
        if (this.callback) {
            this.callback(item);
        }
        
        this.hide();
    }

    hide() {
        // Cancel both actions before removing DOM or notifying the wrapper.
        clearTimeout(this.expandTimer);
        clearTimeout(this.focusTimer);
        this.expandTimer = null;
        this.focusTimer = null;
        this.isActive = false;
        if (this.modalWrapper) {
            const wrapper = this.modalWrapper;
            this.modalWrapper = null;
            wrapper.close();
        } else {
            if (this.container && this.container.parentNode) {
                document.body.removeChild(this.container);
            }
            if (this.overlay && this.overlay.parentNode) {
                document.body.removeChild(this.overlay);
            }
        }
        
        this.container = null;
        this.overlay = null;
        this.modalWrapper = null;
        this.searchInput = null;
        this.itemsContainer = null;
        this.expandButton = null;
        this.countIndicator = null;
        this.items = [];
        this.filteredItems = [];
        this.selectedIndex = -1;
        this.callback = null;
        this.onExpandedChange = null;
        this.allowCustomValues = false;
        this.isExpanded = false;
    }

    /**
     * Escapes HTML to prevent XSS
     */
    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
}
