/* =========================================
   Part 管理界面逻辑
   ========================================= */

let currentEditingPartId = null;
let allModules = {};

const ICON_OPTIONS = [
    '📥', '📅', '📝', '🐛', '🎯', '📊', '💡', '🔧', '📦', '🚀', '⭐', '🎨', '📱', '💻', '🌟', '🔔',
    '✅', '🕙', '📍', '📌', '📎', '🔍', '⚙️', '🛠️', '🏗️', '🧪', '🧬', '🛡️', '🔑', '🏷️', '🏷️', '💎',
    '📁', '📂', '📜', '📄', '📝', '🗓️', '📈', '📉', '🔥', '⚡', '🌈', '☀', '🌙', '☁️', '🌊', '🌳'
];

// 初始化
document.addEventListener('DOMContentLoaded', async () => {
    console.log('Parts Manager: DOM loaded');
    console.log('Parts Manager: Functions available:', {
        getParts: typeof ModularStorage.getParts,
        getModules: typeof ModularStorage.getModules,
        savePart: typeof ModularStorage.savePart
    });

    try {
        await loadModules();
        await renderParts();
    } catch (error) {
        console.error('初始化失败:', error);
    }
    // 确保图标选择器总是被渲染
    renderIconPicker();
});

/**
 * 渲染图标选择器
 */
function renderIconPicker() {
    const picker = document.getElementById('iconPicker');
    picker.innerHTML = ICON_OPTIONS.map(icon => `
        <div class="icon-option" onclick="selectIcon('${icon}')">${icon}</div>
    `).join('');
}

/**
 * 选择图标
 */
function selectIcon(icon) {
    document.querySelectorAll('.icon-option').forEach(el => {
        el.classList.remove('selected');
        if (el.textContent === icon) {
            el.classList.add('selected');
        }
    });

    // 更新预览
    const preview = document.getElementById('selectedIconPreview');
    if (preview) {
        preview.textContent = icon;
    }

    // 关闭弹窗
    const popover = document.getElementById('iconPickerPopover');
    if (popover) {
        popover.style.display = 'none';
    }
}

/**
 * 切换图标选择器显示
 */
function toggleIconPicker() {
    const popover = document.getElementById('iconPickerPopover');
    if (popover) {
        const isHidden = popover.style.display === 'none';
        popover.style.display = isHidden ? 'block' : 'none';
    }
}

/**
 * 加载所有模块（用于 module-reference 配置）
 */
async function loadModules() {
    allModules = await ModularStorage.getModules();
    updateModuleSelect();
}

/**
 * 更新模块选择器
 */
function updateModuleSelect() {
    const select = document.getElementById('targetModuleId');
    select.innerHTML = '';

    for (const [id, module] of Object.entries(allModules)) {
        const option = document.createElement('option');
        option.value = id;
        option.textContent = `${module.icon} ${module.name}`;
        select.appendChild(option);
    }
}

/**
 * 渲染 Parts 列表
 */
async function renderParts() {
    const container = document.getElementById('partsContainer');
    const parts = await ModularStorage.getParts();

    if (Object.keys(parts).length === 0) {
        container.innerHTML = `
            <div class="empty-state" style="grid-column: 1 / -1;">
                <div class="empty-state-icon">📦</div>
                <p>还没有任何 Part</p>
                <p>点击右上角"新增 Part"按钮开始创建</p>
            </div>
        `;
        return;
    }

    container.innerHTML = '';

    for (const [id, part] of Object.entries(parts)) {
        const references = await ModularStorage.getPartReferences(id);
        const card = createPartCard(part, references);
        container.appendChild(card);
    }
}

/**
 * 创建 Part 卡片
 */
function createPartCard(part, references) {
    const card = document.createElement('div');
    card.className = 'part-card';

    const typeLabels = {
        'text': '文本',
        'textarea': '文本域',
        'date': '日期',
        'datetime': '日期时间',
        'select': '下拉选择',
        'multiselect': '多选',
        'number': '数字',
        'url': 'URL',
        'module-reference': '模块引用'
    };

    let configInfo = '';
    if (part.type === 'module-reference' && part.config.targetModuleId) {
        const targetModule = allModules[part.config.targetModuleId];
        configInfo = `<div class="part-meta">引用模块: ${targetModule ? targetModule.name : part.config.targetModuleId}</div>`;
    } else if (part.type === 'select' || part.type === 'multiselect') {
        configInfo = `<div class="part-meta">${part.options?.length || 0} 个选项</div>`;
    }

    let referencesHtml = '';
    if (references.count > 0) {
        referencesHtml = `
            <div class="part-references">
                <div style="color: rgba(255, 255, 255, 0.5); font-size: 12px; margin-bottom: 8px;">
                    被 ${references.count} 个模块引用
                </div>
                ${references.modules.map(m => `<span class="reference-badge">${m.name}</span>`).join('')}
            </div>
        `;
    }

    card.innerHTML = `
        <div class="part-header">
            <div style="display: flex; align-items: center; gap: 8px;">
                <span style="font-size: 20px;">${part.icon || '🏷️'}</span>
                <div>
                    <h3 class="part-title">${part.label}</h3>
                    <span class="part-type">${typeLabels[part.type] || part.type}</span>
                </div>
            </div>
        </div>
        <div class="part-meta">ID: <code>${part.id}</code></div>
        <div class="part-meta">${part.required ? '✓ 必填' : '选填'}</div>
        ${configInfo}
        ${referencesHtml}
        <div class="part-actions" style="margin-top: 16px;">
            <button class="btn btn-small btn-secondary" onclick="editPart('${part.id}')">✏️ 编辑</button>
            <button class="btn btn-small btn-danger" onclick="confirmDeletePart('${part.id}')">🗑️ 删除</button>
        </div>
    `;

    return card;
}

/**
 * 显示新增 Part 模态框
 */
function showAddPartModal() {
    console.log('showAddPartModal called');
    currentEditingPartId = null;
    document.getElementById('modalTitle').textContent = '新增 Part';
    document.getElementById('partForm').reset();
    document.getElementById('partId').disabled = false;
    document.getElementById('iconPickerPopover').style.display = 'none';
    selectIcon('🏷️');

    document.getElementById('partModal').style.display = 'flex';
    console.log('Modal should be visible now');
}

/**
 * 编辑 Part
 */
async function editPart(partId) {
    currentEditingPartId = partId;
    const part = await ModularStorage.getPart(partId);

    if (!part) {
        alert('Part 不存在');
        return;
    }

    document.getElementById('modalTitle').textContent = '编辑 Part';
    document.getElementById('partId').value = part.id;
    document.getElementById('partId').disabled = true;
    document.getElementById('partLabel').value = part.label;
    document.getElementById('partType').value = part.type;
    document.getElementById('partRequired').checked = part.required;
    document.getElementById('partPlaceholder').value = part.placeholder || '';
    document.getElementById('partDefaultValue').value = part.defaultValue || '';

    document.getElementById('iconPickerPopover').style.display = 'none';
    selectIcon(part.icon || '🏷️');

    // 处理选项
    if (part.type === 'select' || part.type === 'multiselect') {
        renderOptions(part.options || []);
    }

    // 处理 module-reference 配置
    if (part.type === 'module-reference') {
        document.getElementById('targetModuleId').value = part.config.targetModuleId || '';
        document.getElementById('allowMultiple').checked = part.config.allowMultiple || false;
    }

    handleTypeChange();
    document.getElementById('partModal').style.display = 'flex';
}

/**
 * 关闭模态框
 */
function closePartModal() {
    document.getElementById('partModal').style.display = 'none';
    currentEditingPartId = null;
}

/**
 * 类型改变处理
 */
function handleTypeChange() {
    const type = document.getElementById('partType').value;

    // 显示/隐藏占位符
    const placeholderGroup = document.getElementById('placeholderGroup');
    placeholderGroup.style.display = ['text', 'textarea', 'url', 'number'].includes(type) ? 'block' : 'none';

    // 显示/隐藏选项配置
    const optionsSection = document.getElementById('optionsSection');
    optionsSection.style.display = ['select', 'multiselect'].includes(type) ? 'block' : 'none';
    if (['select', 'multiselect'].includes(type)) {
        renderOptions([]);
    }

    // 显示/隐藏 module-reference 配置
    const moduleRefSection = document.getElementById('moduleRefSection');
    moduleRefSection.style.display = type === 'module-reference' ? 'block' : 'none';
}

/**
 * 渲染选项列表
 */
function renderOptions(options = []) {
    const container = document.getElementById('optionsList');
    container.innerHTML = '';

    if (options.length === 0) {
        options = [{ value: '', label: '' }];
    }

    options.forEach((opt, index) => {
        const item = document.createElement('div');
        item.className = 'option-item';
        item.innerHTML = `
            <input type="text" placeholder="值" value="${opt.value}" data-index="${index}" data-field="value">
            <input type="text" placeholder="显示文本" value="${opt.label}" data-index="${index}" data-field="label">
            <button type="button" class="btn btn-small btn-danger" onclick="removeOption(${index})">×</button>
        `;
        container.appendChild(item);
    });
}

/**
 * 添加选项
 */
function addOption() {
    const container = document.getElementById('optionsList');
    const currentOptions = collectOptions();
    currentOptions.push({ value: '', label: '' });
    renderOptions(currentOptions);
}

/**
 * 移除选项
 */
function removeOption(index) {
    const currentOptions = collectOptions();
    currentOptions.splice(index, 1);
    renderOptions(currentOptions);
}

/**
 * 收集选项数据
 */
function collectOptions() {
    const container = document.getElementById('optionsList');
    const inputs = container.querySelectorAll('input');
    const options = [];

    inputs.forEach(input => {
        const index = parseInt(input.dataset.index);
        const field = input.dataset.field;

        if (!options[index]) {
            options[index] = { value: '', label: '' };
        }
        options[index][field] = input.value;
    });

    return options.filter(opt => opt.value || opt.label);
}

/**
 * 保存 Part
 */
async function handleSavePart() {
    try {
        const id = document.getElementById('partId').value.trim();
        const label = document.getElementById('partLabel').value.trim();
        const type = document.getElementById('partType').value;
        const required = document.getElementById('partRequired').checked;
        const placeholder = document.getElementById('partPlaceholder').value.trim();
        const defaultValue = document.getElementById('partDefaultValue').value.trim();

        if (!id || !label) {
            alert('ID 和显示名称不能为空');
            return;
        }

        // 验证 ID 格式（只允许字母、数字、下划线）
        if (!/^[a-zA-Z0-9_]+$/.test(id)) {
            alert('ID 只能包含字母、数字和下划线');
            return;
        }

        const partData = {
            id,
            label,
            icon: document.getElementById('selectedIconPreview').textContent,
            type,
            required,
            placeholder,
            defaultValue
        };

        // 处理选项
        if (type === 'select' || type === 'multiselect') {
            partData.options = collectOptions();
            if (partData.options.length === 0) {
                alert('请至少添加一个选项');
                return;
            }
        }

        // 处理 module-reference 配置
        if (type === 'module-reference') {
            partData.config = {
                targetModuleId: document.getElementById('targetModuleId').value,
                displayFields: ['title'], // 默认显示 title
                allowMultiple: document.getElementById('allowMultiple').checked
            };
        }

        await ModularStorage.savePart(partData); // 调用 modular-storage.js 的 API
        closePartModal();
        await renderParts();
    } catch (error) {
        alert('保存失败: ' + error.message);
        console.error(error);
    }
}

/**
 * 确认删除 Part
 */
async function confirmDeletePart(partId) {
    const part = await ModularStorage.getPart(partId);
    const references = await ModularStorage.getPartReferences(partId);

    if (references.count > 0) {
        alert(`无法删除：Part "${part.label}" 正在被 ${references.count} 个模块使用。\n\n使用的模块: ${references.modules.map(m => m.name).join(', ')}`);
        return;
    }

    if (confirm(`确定要删除 Part "${part.label}" 吗？此操作无法撤销。`)) {
        try {
            await ModularStorage.deletePart(partId);
            await renderParts();
        } catch (error) {
            alert('删除失败: ' + error.message);
        }
    }
}
