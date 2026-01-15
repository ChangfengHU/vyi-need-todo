/* =========================================
   XPath 可视化选择器 - Content Script
   用于在目标页面上选择元素并生成 XPath
   ========================================= */

class XPathSelector {
    constructor() {
        this.overlay = null;
        this.highlightBox = null;
        this.currentElement = null;
        this.activePartId = null;
        this.activePartLabel = null;
        this.isActive = false;
    }

    /**
     * 激活选择器
     */
    activate(partId, partLabel) {
        if (this.isActive) return;

        this.activePartId = partId;
        this.activePartLabel = partLabel;
        this.isActive = true;

        this.addCursorStyle();
        this.createOverlay();
        this.createHighlightBox();
        this.attachEventHandlers();

        console.log(`XPath Selector activated for: ${partLabel}`);
    }

    /**
     * 停用选择器
     */
    deactivate() {
        if (!this.isActive) return;

        this.removeEventHandlers();
        this.removeCursorStyle();

        if (this.overlay) {
            this.overlay.remove();
            this.overlay = null;
        }

        if (this.highlightBox) {
            this.highlightBox.remove();
            this.highlightBox = null;
        }

        this.isActive = false;
        this.currentElement = null;

        console.log('XPath Selector deactivated');
    }

    addCursorStyle() {
        if (!this.cursorStyle) {
            this.cursorStyle = document.createElement('style');
            this.cursorStyle.textContent = `
                * { cursor: crosshair !important; }
                #xpath-selector-overlay { pointer-events: none; }
            `;
            document.head.appendChild(this.cursorStyle);
        }
    }

    removeCursorStyle() {
        if (this.cursorStyle) {
            this.cursorStyle.remove();
            this.cursorStyle = null;
        }
    }

    /**
     * 创建半透明遮罩
     */
    createOverlay() {
        this.overlay = document.createElement('div');
        this.overlay.id = 'xpath-selector-overlay';
        this.overlay.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.3);
            z-index: 999998;
            pointer-events: none;
        `;

        // 添加提示文字
        const hint = document.createElement('div');
        hint.style.cssText = `
            position: fixed;
            top: 20px;
            left: 50%;
            transform: translateX(-50%);
            background: rgba(0, 0, 0, 0.9);
            color: white;
            padding: 16px 24px;
            border-radius: 8px;
            font-family: system-ui, -apple-system, sans-serif;
            font-size: 14px;
            z-index: 1000000;
            box-shadow: 0 4px 12px rgba(0,0,0,0.3);
            pointer-events: none;
        `;
        hint.innerHTML = `
            <div style="font-weight: bold; margin-bottom: 4px;">🎯 XPath 选择器已激活</div>
            <div style="opacity: 0.8;">正在选择：<strong>${this.activePartLabel}</strong></div>
            <div style="opacity: 0.6; font-size: 12px; margin-top: 8px;">鼠标悬停高亮元素 · 点击选择 · 按 ESC 取消</div>
        `;

        this.overlay.appendChild(hint);
        document.body.appendChild(this.overlay);
    }

    /**
     * 创建高亮框
     */
    createHighlightBox() {
        this.highlightBox = document.createElement('div');
        this.highlightBox.id = 'xpath-selector-highlight';
        this.highlightBox.style.cssText = `
            position: absolute;
            border: 2px solid #4CAF50;
            background: rgba(76, 175, 80, 0.1);
            pointer-events: none;
            z-index: 999999;
            transition: all 0.1s ease;
            box-shadow: 0 0 0 2px rgba(76, 175, 80, 0.3);
        `;
        document.body.appendChild(this.highlightBox);
    }

    /**
     * 绑定事件处理器
     */
    attachEventHandlers() {
        this._mouseMoveHandler = this.handleMouseMove.bind(this);
        this._clickHandler = this.handleClick.bind(this);
        this._keyDownHandler = this.handleKeyDown.bind(this);

        document.addEventListener('mousemove', this._mouseMoveHandler, true);
        document.addEventListener('click', this._clickHandler, true);
        document.addEventListener('keydown', this._keyDownHandler, true);
    }

    /**
     * 移除事件处理器
     */
    removeEventHandlers() {
        document.removeEventListener('mousemove', this._mouseMoveHandler, true);
        document.removeEventListener('click', this._clickHandler, true);
        document.removeEventListener('keydown', this._keyDownHandler, true);
    }

    /**
     * 鼠标移动事件 - 高亮元素
     */
    handleMouseMove(e) {
        if (!this.isActive) return;

        const element = e.target;

        // 忽略我们自己创建的元素
        if (element === this.overlay || element === this.highlightBox ||
            this.overlay?.contains(element)) {
            return;
        }

        this.currentElement = element;
        this.updateHighlight(element);
    }

    /**
     * 更新高亮位置
     */
    updateHighlight(element) {
        const rect = element.getBoundingClientRect();
        const scrollX = window.pageXOffset || document.documentElement.scrollLeft;
        const scrollY = window.pageYOffset || document.documentElement.scrollTop;

        this.highlightBox.style.left = (rect.left + scrollX) + 'px';
        this.highlightBox.style.top = (rect.top + scrollY) + 'px';
        this.highlightBox.style.width = rect.width + 'px';
        this.highlightBox.style.height = rect.height + 'px';
    }

    /**
     * 点击事件 - 选择元素
     */
    handleClick(e) {
        if (!this.isActive || !this.currentElement) return;

        e.preventDefault();
        e.stopPropagation();

        const xpath = this.generateXPath(this.currentElement);
        const preview = this.getElementPreview(this.currentElement);

        // 发送 XPath 回设置页
        chrome.runtime.sendMessage({
            action: 'xpathSelected',
            partId: this.activePartId,
            xpath: xpath,
            preview: preview
        });

        // 停用选择器
        this.deactivate();
    }

    /**
     * 键盘事件 - ESC 取消
     */
    handleKeyDown(e) {
        if (!this.isActive) return;

        if (e.key === 'Escape') {
            e.preventDefault();
            this.deactivate();
        }
    }

    /**
     * 生成 XPath
     * 优先级：id > class > 相对路径
     */
    generateXPath(element) {
        // 优先使用 id
        if (element.id) {
            return `//*[@id="${element.id}"]`;
        }

        // 尝试使用 class（如果 class 相对唯一）
        if (element.className && typeof element.className === 'string') {
            const classes = element.className.trim().split(/\s+/).filter(c => c);
            if (classes.length > 0) {
                const classXPath = `//${element.tagName.toLowerCase()}[@class="${classes.join(' ')}"]`;
                // 检查是否唯一（简单检查）
                const elements = document.evaluate(classXPath, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
                if (elements.snapshotLength === 1) {
                    return classXPath;
                }
            }
        }

        // 使用相对路径
        return this.getFullXPath(element);
    }

    /**
     * 获取完整的相对 XPath 路径
     */
    getFullXPath(element) {
        const segments = [];
        let current = element;

        while (current && current.nodeType === Node.ELEMENT_NODE) {
            let index = 1;
            let sibling = current.previousElementSibling;

            // 计算同级元素中的位置
            while (sibling) {
                if (sibling.tagName === current.tagName) {
                    index++;
                }
                sibling = sibling.previousElementSibling;
            }

            const tagName = current.tagName.toLowerCase();
            const segment = index > 1 ? `${tagName}[${index}]` : tagName;
            segments.unshift(segment);

            current = current.parentElement;
        }

        return '/' + segments.join('/');
    }

    /**
     * 获取元素预览文本
     */
    getElementPreview(element) {
        let text = element.textContent || element.innerText || '';
        text = text.trim().replace(/\s+/g, ' ');

        // 限制长度
        if (text.length > 50) {
            text = text.substring(0, 50) + '...';
        }

        // 如果没有文本，使用 tag 名称
        if (!text) {
            text = `<${element.tagName.toLowerCase()}>`;
        }

        return text;
    }
}

// 创建全局实例
const xpathSelector = new XPathSelector();

// 监听来自 background 或 settings 的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'startXPathPicker') {
        xpathSelector.activate(message.partId, message.partLabel);
        sendResponse({ success: true });
    } else if (message.action === 'stopXPathPicker') {
        xpathSelector.deactivate();
        sendResponse({ success: true });
    }

    return true;
});

console.log('XPath Selector content script loaded');
