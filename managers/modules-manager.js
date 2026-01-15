/* =========================================
   模块管理界面逻辑
   ========================================= */

let currentEditingModuleId = null;
let allParts = {};
let allModules = {};
let currentLayoutType = 'vertical';
let selectedParts = [];

const ICON_OPTIONS = [
    '📥', '📅', '📝', '🐛', '🎯', '📊', '💡', '🔧', '📦', '🚀', '⭐', '🎨', '📱', '💻', '🌟', '🔔',
    '✅', '🕙', '📍', '📌', '📎', '🔍', '⚙️', '🛠️', '🏗️', '🧪', '🧬', '🛡️', '🔑', '🏷️', '🏷️', '💎',
    '📁', '📂', '📜', '📄', '📝', '🗓️', '📈', '📉', '🔥', '⚡', '🌈', '☀', '🌙', '☁️', '🌊', '🌳'
];

// 初始化
document.addEventListener('DOMContentLoaded', async () => {
    try {
        await loadMetadata();
        await renderModules();
    } catch (error) {
        console.error('初始化失败:', error);
    }
    // 确保图标选择器总是被渲染
    renderIconPicker();
});

async function loadMetadata() {
    allParts = await ModularStorage.getParts();
    allModules = await ModularStorage.getModules();
}

/**
 * 渲染模块列表
 */
async function renderModules() {
    const container = document.getElementById('modulesContainer');
    const modules = await ModularStorage.getModules();

    if (Object.keys(modules).length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <div style="font-size: 64px; margin-bottom: 16px;">🎯</div>
                <p>还没有任何模块</p>
                <p>点击右上角"新增模块"按钮开始创建</p>
            </div>
        `;
        return;
    }

    container.innerHTML = '';

    for (const [id, module] of Object.entries(modules)) {
        const card = createModuleCard(module);
        container.appendChild(card);
    }
}

/**
 * 创建模块卡片
 */
function createModuleCard(module) {
    const card = document.createElement('div');
    card.className = 'module-card';
    card.style.borderColor = module.color + '40';

    const partsHtml = module.parts.map(partId => {
        const part = allParts[partId];
        return part ? `<span class="part-badge">${part.label}</span>` : '';
    }).join('');

    const layoutTypeLabels = {
        'vertical': '垂直布局',
        'horizontal': '水平布局',
        'grid': '网格布局'
    };

    card.innerHTML = `
        <div class="module-icon">${module.icon}</div>
        <h3 class="module-name" style="color: ${module.color};">${module.name}</h3>
        <div class="module-meta">ID: <code>${module.id}</code></div>
        <div class="module-meta">布局: ${layoutTypeLabels[module.layout?.type] || '垂直布局'}</div>
        <div class="module-parts">${partsHtml}</div>
        <div class="module-meta">
            ${module.displayOptions.floatingBall ? '✓ 悬浮球' : ''} 
            ${module.displayOptions.contextMenu ? '✓ 右键菜单' : ''}
        </div>
        <div class="module-actions">
            <button class="btn btn-small btn-secondary" onclick="editModule('${module.id}')">✏️ 编辑</button>
            <button class="btn btn-small btn-danger" onclick="confirmDeleteModule('${module.id}')">🗑️ 删除</button>
        </div>
    `;

    return card;
}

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
 * 渲染 Parts 选择器
 */
function renderPartsSelector(selectedPartIds = []) {
    const container = document.getElementById('partsSelector');
    container.innerHTML = '';

    if (Object.keys(allParts).length === 0) {
        container.innerHTML = '<p style="color: rgba(255, 255, 255, 0.5); text-align: center;">没有可用的 Parts</p>';
        return;
    }

    for (const [id, part] of Object.entries(allParts)) {
        const isChecked = selectedPartIds.includes(id);
        const item = document.createElement('div');
        item.className = 'part-item';
        item.draggable = true;
        item.dataset.partId = id;

        const isShowInCard = currentEditingModuleId ?
            (allModules[currentEditingModuleId]?.partConfig?.[id]?.showInCard !== false) : true;

        item.innerHTML = `
            <input type="checkbox" id="part_${id}" ${isChecked ? 'checked' : ''} onchange="handlePartSelection()">
            <label for="part_${id}" style="color: white; cursor: pointer; flex: 1;">${part.icon || ''} ${part.label} (${part.type})</label>
            <div class="part-config-inline" style="display: ${isChecked ? 'flex' : 'none'};">
                <input type="checkbox" class="show-in-card-toggle" id="show_card_${id}" ${isShowInCard ? 'checked' : ''}>
                <label for="show_card_${id}" style="font-size: 11px; color: #aaa; cursor: pointer;">卡片展示</label>
            </div>
            <span style="color: rgba(255, 255, 255, 0.4); font-size: 12px; margin-left: 8px; cursor: move;">☰</span>
        `;

        container.appendChild(item);
    }

    // 拖拽排序
    setupDragAndDrop(container);
}

/**
 * 设置拖拽排序
 */
function setupDragAndDrop(container) {
    let draggedItem = null;

    container.querySelectorAll('.part-item').forEach(item => {
        item.addEventListener('dragstart', (e) => {
            draggedItem = item;
            item.style.opacity = '0.5';
        });

        item.addEventListener('dragend', () => {
            item.style.opacity = '1';
        });

        item.addEventListener('dragover', (e) => {
            e.preventDefault();
        });

        item.addEventListener('drop', (e) => {
            e.preventDefault();
            if (draggedItem !== item) {
                const items = Array.from(container.children);
                const draggedIndex = items.indexOf(draggedItem);
                const dropIndex = items.indexOf(item);

                if (draggedIndex < dropIndex) {
                    item.after(draggedItem);
                } else {
                    item.before(draggedItem);
                }
            }
        });
    });
}

/**
 * 处理 Part 选择
 */
function handlePartSelection() {
    selectedParts = [];
    document.querySelectorAll('#partsSelector input[type="checkbox"]:checked').forEach(checkbox => {
        const partId = checkbox.id.replace('part_', '');
        selectedParts.push(partId);
    });

    // 更新布局预览
    if (currentLayoutType === 'grid') {
        updateGridPreview();
    }

    // 更新配置项显示隐藏
    document.querySelectorAll('#partsSelector .part-item').forEach(item => {
        const isChecked = item.querySelector('input[type="checkbox"]').checked;
        const configInline = item.querySelector('.part-config-inline');
        if (configInline) {
            configInline.style.display = isChecked ? 'flex' : 'none';
        }
    });
}

/**
 * 选择布局类型
 */
function selectLayoutType(type) {
    currentLayoutType = type;

    document.querySelectorAll('.layout-type-btn').forEach(btn => {
        btn.classList.remove('active');
        if (btn.dataset.type === type) {
            btn.classList.add('active');
        }
    });

    updateLayoutPreview();
}

/**
 * 更新布局预览
 */
function updateLayoutPreview() {
    const preview = document.getElementById('layoutPreview');

    if (currentLayoutType === 'vertical') {
        preview.innerHTML = '<p style="color: rgba(255, 255, 255, 0.5); text-align: center;">垂直布局：各字段按顺序纵向排列</p>';
    } else if (currentLayoutType === 'horizontal') {
        preview.innerHTML = '<p style="color: rgba(255, 255, 255, 0.5); text-align: center;">水平布局：各字段按顺序横向排列</p>';
    } else if (currentLayoutType === 'grid') {
        updateGridPreview();
    }
}

/**
 * 更新网格预览
 */
function updateGridPreview() {
    const preview = document.getElementById('layoutPreview');
    const selected = selectedParts.length || 4; // 默认显示 4 格

    preview.innerHTML = `<div class="grid-preview" style="grid-template-columns: repeat(2, 1fr);"></div>`;
    const grid = preview.querySelector('.grid-preview');

    for (let i = 0; i < Math.max(selected, 4); i++) {
        const cell = document.createElement('div');
        cell.className = 'grid-cell';
        const part = allParts[selectedParts[i]];
        cell.textContent = part ? part.label : '空';
        grid.appendChild(cell);
    }
}

/**
 * 显示新增模块模态框
 */
function showAddModuleModal() {
    currentEditingModuleId = null;
    document.getElementById('modalTitle').textContent = '新增模块';
    document.getElementById('moduleForm').reset();
    document.getElementById('moduleId').disabled = false;
    document.getElementById('moduleColor').value = '#6c5ce7';

    document.getElementById('iconPickerPopover').style.display = 'none';
    selectIcon(ICON_OPTIONS[0]);
    renderPartsSelector([]);
    selectLayoutType('vertical');

    document.getElementById('moduleModal').style.display = 'flex';
}

/**
 * 编辑模块
 */
async function editModule(moduleId) {
    currentEditingModuleId = moduleId;
    const module = await ModularStorage.getModule(moduleId);

    if (!module) {
        alert('模块不存在');
        return;
    }

    document.getElementById('modalTitle').textContent = '编辑模块';
    document.getElementById('moduleId').value = module.id;
    document.getElementById('moduleId').disabled = true;
    document.getElementById('moduleName').value = module.name;
    document.getElementById('moduleColor').value = module.color;
    document.getElementById('showInFloatingBall').checked = module.displayOptions.floatingBall;
    document.getElementById('showInContextMenu').checked = module.displayOptions.contextMenu;

    document.getElementById('iconPickerPopover').style.display = 'none';
    selectIcon(module.icon);
    renderPartsSelector(module.parts);
    selectLayoutType(module.layout?.type || 'vertical');

    // 选项
    document.getElementById('showCheckbox').checked = module.options?.showCheckbox || false;

    document.getElementById('moduleModal').style.display = 'flex';
}

/**
 * 关闭模态框
 */
function closeModuleModal() {
    document.getElementById('moduleModal').style.display = 'none';
    currentEditingModuleId = null;
}

/**
 * 保存模块
 */
async function handleSaveModule() {
    try {
        const id = document.getElementById('moduleId').value.trim();
        const name = document.getElementById('moduleName').value.trim();
        const selectedIcon = document.querySelector('.icon-option.selected')?.textContent || ICON_OPTIONS[0];
        const color = document.getElementById('moduleColor').value;

        if (!id || !name) {
            alert('模块 ID 和名称不能为空');
            return;
        }

        // 验证 ID 格式
        if (!/^[a-zA-Z0-9_]+$/.test(id)) {
            alert('ID 只能包含字母、数字和下划线');
            return;
        }

        // 收集选中的 Parts（按照拖拽后的顺序）
        const parts = [];
        document.querySelectorAll('#partsSelector .part-item').forEach(item => {
            const checkbox = item.querySelector('input[type="checkbox"]');
            if (checkbox.checked) {
                parts.push(item.dataset.partId);
            }
        });

        if (parts.length === 0) {
            alert('请至少选择一个 Part');
            return;
        }

        const moduleData = {
            id,
            name,
            icon: selectedIcon,
            color,
            parts,
            displayOptions: {
                floatingBall: document.getElementById('showInFloatingBall').checked,
                contextMenu: document.getElementById('showInContextMenu').checked,
                tabOrder: 99 // 默认排序
            },
            options: {
                showCheckbox: document.getElementById('showCheckbox').checked
            },
            layout: {
                type: currentLayoutType
            },
            partConfig: {}
        };

        // 收集每个字段的配置
        document.querySelectorAll('#partsSelector .part-item').forEach(item => {
            const partId = item.dataset.partId;
            const isChecked = item.querySelector('input[type="checkbox"]').checked;
            if (isChecked) {
                const showInCard = item.querySelector('.show-in-card-toggle').checked;
                moduleData.partConfig[partId] = { showInCard };
            }
        });

        // 如果是网格布局，添加简单的布局配置
        if (currentLayoutType === 'grid') {
            moduleData.layout.columns = 2;
            moduleData.layout.partLayouts = {};
            // 简单布局：每个字段占一格
            parts.forEach((partId, index) => {
                const row = Math.floor(index / 2) + 1;
                const col = (index % 2) + 1;
                moduleData.layout.partLayouts[partId] = { row, col };
            });
        }

        await ModularStorage.saveModule(moduleData); // 调用 modular-storage.js 的 API
        await loadMetadata(); // 刷新本地缓存
        closeModuleModal();
        await renderModules();
    } catch (error) {
        alert('保存失败: ' + error.message);
        console.error(error);
    }
}

/**
 * 确认删除模块
 */
async function confirmDeleteModule(moduleId) {
    const module = await ModularStorage.getModule(moduleId);
    const items = await ModularStorage.getItems({ moduleId });

    if (items.length > 0) {
        if (!confirm(`模块 "${module.name}" 包含 ${items.length} 条数据。\n\n确定要删除吗？删除后数据将无法恢复。`)) {
            return;
        }
    }

    if (confirm(`确定要删除模块 "${module.name}" 吗？`)) {
        try {
            await ModularStorage.deleteModule(moduleId);
            await renderModules();
        } catch (error) {
            alert('删除失败: ' + error.message);
        }
    }
}
