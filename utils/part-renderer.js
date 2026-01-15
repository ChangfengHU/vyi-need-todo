/* =========================================
   Part 渲染器 - 动态渲染各种类型的字段
   ========================================= */

const PartRenderer = {
    /**
     * 在卡片中渲染展示内容
     * @param {Object} part - Part 定义
     * @param {any} value - 字段值
     * @returns {string} HTML 字符串
     */
    renderDisplay(part, value) {
        if (value === undefined || value === null || value === '') {
            return '';
        }

        const iconPrefix = part.icon ? `<span class="part-icon-small">${part.icon}</span> ` : '';

        switch (part.type) {
            case 'url':
                return `<a href="${this.escapeHtml(value)}" target="_blank" class="item-link" onclick="event.stopPropagation()">${iconPrefix || '🔗 '}链接</a>`;

            case 'date':
                return `<span class="item-meta-item">${iconPrefix || '📅 '}${this.formatDate(value)}</span>`;

            case 'datetime':
                return `<span class="item-meta-item">${iconPrefix || '⏰ '}${this.formatDateTime(value)}</span>`;

            case 'select':
                const option = (part.config?.options || part.options || []).find(o => o.value === value || o.label === value);
                const label = option ? (option.label || option.value) : value;
                // Card View: Use text color
                const colorStyle = option?.color ? `style="color: ${option.color}"` : '';
                return `<span class="item-tag tag-select" ${colorStyle}>${iconPrefix}${this.escapeHtml(label)}</span>`;

            case 'multiselect':
                if (!Array.isArray(value)) return '';
                const baseHtml = value.map(v => {
                    const opt = part.options?.find(o => o.value === v);
                    return `<span class="item-tag">${this.escapeHtml(opt ? opt.label : v)}</span>`;
                }).join('');
                return iconPrefix ? `<div style="display:flex;align-items:center;gap:4px;">${iconPrefix}${baseHtml}</div>` : baseHtml;

            case 'module-reference':
                // 对于引用类型，如果是简单展示，可能只展示 ID 或者由外部传入已解析的对象
                // 这里暂时展示一个占位，后续在 popup.js 中处理解析
                return `<span class="item-tag tag-ref">${iconPrefix || '🔗 '}${this.escapeHtml(value)}</span>`;

            case 'textarea':
                return `<div class="item-description">${iconPrefix}${this.escapeHtml(value)}</div>`;

            case 'placeholder':
            case 'spacer':
                // 占位符在卡片中不显示
                return '';

            case 'text':
            case 'number':
            default:
                // 特殊处理标题类字段（如果是第一个字段通常作为标题）
                return `<span class="item-text text-truncate">${iconPrefix}${this.escapeHtml(value)}</span>`;
        }
    },

    /**
     * 在表单中渲染输入组件
     * @param {Object} part - Part 定义
     * @param {any} value - 当前值
     * @param {Object} config - 模块级别覆盖的配置
     * @returns {string} HTML 字符串
     */
    renderInput(part, value = '', config = {}) {
        const isRequired = config.required ?? part.required;
        const placeholder = config.placeholder ?? part.placeholder ?? '';
        const defaultValue = value !== '' ? value : (config.defaultValue ?? part.defaultValue ?? '');
        const id = `part_${part.id}`;
        const iconPrefix = part.icon ? `<span>${part.icon}</span> ` : '';

        let html = `<div class="form-group" data-part-id="${part.id}" data-type="${part.type}">
            <label for="${id}">${iconPrefix}${this.escapeHtml(part.label)}${isRequired ? ' <span class="required">*</span>' : ''}</label>`;

        switch (part.type) {
            case 'textarea':
                html += `<div style="position: relative;">
                    <textarea id="${id}" class="form-input" placeholder="${this.escapeHtml(placeholder)}" ${isRequired ? 'required' : ''} style="min-height: 80px;">${this.escapeHtml(defaultValue)}</textarea>
                    <button type="button" class="fullscreen-btn" data-textarea-id="${id}" title="全屏编辑" style="position: absolute; right: 8px; top: 8px; background: rgba(255,255,255,0.1); border: none; border-radius: 4px; padding: 4px 8px; cursor: pointer; color: rgba(255,255,255,0.6); font-size: 12px; transition: all 0.2s;" onmouseover="this.style.background='rgba(255,255,255,0.2)'" onmouseout="this.style.background='rgba(255,255,255,0.1)'">⛶</button>
                </div>`;
                break;

            case 'select':
                html += `<select id="${id}" class="form-input" style="background: #24243e; color: white;" ${isRequired ? 'required' : ''}>
                    <option value="" style="background: #24243e; color: white;">请选择 ${this.escapeHtml(part.label)}</option>
                    ${(part.config?.options || part.options || []).map(opt => {
                    // 支持两种格式：字符串数组 ['高','中','低'] 或 对象数组 [{value,label,color}]
                    const val = typeof opt === 'string' ? opt : opt.value;
                    const label = typeof opt === 'string' ? opt : opt.label;
                    const color = typeof opt === 'object' ? opt.color : null;
                    // 在 option 上添加文字颜色样式和深色背景
                    const style = color ? `style="color: ${color}; background: #24243e;"` : 'style="background: #24243e; color: white;"';
                    return `<option value="${this.escapeHtml(val)}" ${val === defaultValue ? 'selected' : ''} ${style}>${this.escapeHtml(label)}</option>`;
                }).join('')}
                </select>`;
                break;

            case 'multiselect':
                // 多选比较复杂，这里暂时用复选框列表
                html += `<div class="checkbox-group">
                    ${(part.options || []).map(opt => `
                        <label class="checkbox-item">
                            <input type="checkbox" value="${this.escapeHtml(opt.value)}" ${Array.isArray(defaultValue) && defaultValue.includes(opt.value) ? 'checked' : ''}>
                            <span>${this.escapeHtml(opt.label)}</span>
                        </label>
                    `).join('')}
                </div>`;
                break;

            case 'date':
                html += `<input type="date" id="${id}" class="form-input" value="${this.escapeHtml(defaultValue)}" ${isRequired ? 'required' : ''}>`;
                break;

            case 'datetime-local':
            case 'datetime':
                // 使用 datetime-local 适配
                html += `<input type="datetime-local" id="${id}" class="form-input" value="${this.escapeHtml(defaultValue)}" ${isRequired ? 'required' : ''}>`;
                break;

            case 'number':
                html += `<input type="number" id="${id}" class="form-input" value="${this.escapeHtml(defaultValue)}" placeholder="${this.escapeHtml(placeholder)}" ${isRequired ? 'required' : ''}>`;
                break;

            case 'module-reference':
                // 引用类型将渲染为一个 Loading 状态的下拉框，后续由 JS 加载选项
                html += `<select id="${id}" class="form-input ref-select" data-module-id="${part.config?.targetModuleId || ''}" ${isRequired ? 'required' : ''}>
                    <option value="">加载中...</option>
                </select>`;
                break;

            case 'placeholder':
            case 'spacer':
                // 占位符：在表单中渲染为空白区域用于布局
                html = `<div class="form-group spacer-part" data-part-id="${part.id}" data-type="placeholder" style="min-height: 20px;"></div>`;
                return html; // 直接返回，不需要闭合标签

            case 'url':
            case 'text':
            default:
                html += `<input type="text" id="${id}" class="form-input" value="${this.escapeHtml(defaultValue)}" placeholder="${this.escapeHtml(placeholder)}" ${isRequired ? 'required' : ''}>`;
                break;
        }

        html += `</div>`;
        return html;
    },

    /**
     * 从 DOM 中获取解析后的值
     * @param {HTMLElement} container - 包含输入组件的容器
     * @returns {any}
     */
    getValue(container) {
        const type = container.dataset.type;
        const input = container.querySelector('.form-input');

        if (!input && type !== 'multiselect') return null;

        switch (type) {
            case 'multiselect':
                const checkboxes = container.querySelectorAll('input[type="checkbox"]:checked');
                return Array.from(checkboxes).map(cb => cb.value);
            case 'number':
                return input.value === '' ? null : Number(input.value);
            default:
                return input.value;
        }
    },

    // 辅助函数
    escapeHtml(str) {
        if (!str) return '';
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    },

    formatDate(dateStr) {
        if (!dateStr) return '';
        const d = new Date(dateStr);
        return d.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
    },

    formatDateTime(dateStr) {
        if (!dateStr) return '';
        const d = new Date(dateStr);
        return d.toLocaleString('zh-CN', {
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit'
        });
    }
};

// 导出
if (typeof module !== 'undefined' && module.exports) {
    module.exports = PartRenderer;
} else {
    window.PartRenderer = PartRenderer;
}
