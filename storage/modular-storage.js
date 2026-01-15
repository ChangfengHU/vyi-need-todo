/* =========================================
   模块化存储系统 - 统一数据访问层
   ========================================= */

// =====================================
// Part 管理（字段定义）
// =====================================

/**
 * 获取所有 Parts
 */
async function getParts() {
    const result = await chrome.storage.local.get('parts');
    return result.parts || {};
}

/**
 * 获取单个 Part
 */
async function getPart(partId) {
    const parts = await getParts();
    return parts[partId] || null;
}

/**
 * 添加或更新 Part
 */
async function savePart(part) {
    if (!part.id) {
        throw new Error('Part must have an id');
    }

    const parts = await getParts();
    parts[part.id] = {
        id: part.id,
        label: part.label,
        type: part.type, // text | textarea | date | datetime | select | multiselect | number | url | module-reference
        required: part.required || false,
        placeholder: part.placeholder || '',
        defaultValue: part.defaultValue || '',
        validation: part.validation || {},
        options: part.options || [], // for select/multiselect
        config: part.config || {} // for module-reference
    };

    await chrome.storage.local.set({ parts });
    return parts[part.id];
}

/**
 * 删除 Part（带引用检查）
 */
async function deletePart(partId) {
    // 检查是否被模块引用
    const modules = await getModules();
    const referencingModules = Object.values(modules).filter(module =>
        module.parts.includes(partId)
    );

    if (referencingModules.length > 0) {
        throw new Error(`Part "${partId}" is referenced by ${referencingModules.length} module(s)`);
    }

    const parts = await getParts();
    delete parts[partId];
    await chrome.storage.local.set({ parts });
    return true;
}

/**
 * 获取 Part 的引用关系
 */
async function getPartReferences(partId) {
    const modules = await getModules();
    const references = {
        modules: [],
        count: 0
    };

    for (const [moduleId, module] of Object.entries(modules)) {
        if (module.parts.includes(partId)) {
            references.modules.push({
                id: moduleId,
                name: module.name
            });
        }
    }

    references.count = references.modules.length;
    return references;
}

// =====================================
// Module 管理（模块定义）
// =====================================

/**
 * 获取所有 Modules
 */
async function getModules() {
    const result = await chrome.storage.local.get('modules');
    return result.modules || {};
}

/**
 * 获取单个 Module
 */
async function getModule(moduleId) {
    const modules = await getModules();
    return modules[moduleId] || null;
}

/**
 * 添加或更新 Module
 */
async function saveModule(module) {
    if (!module.id) {
        throw new Error('Module must have an id');
    }

    const modules = await getModules();
    modules[module.id] = {
        id: module.id,
        name: module.name,
        icon: module.icon || '📦',
        color: module.color || '#6c5ce7',
        parts: module.parts || [],
        displayOptions: {
            floatingBall: module.displayOptions?.floatingBall !== false,
            contextMenu: module.displayOptions?.contextMenu !== false,
            tabOrder: module.displayOptions?.tabOrder || 99
        },
        partConfig: module.partConfig || {}, // 模块级别覆盖
        layout: module.layout || { type: 'vertical' }
    };

    await chrome.storage.local.set({ modules });
    return modules[module.id];
}

/**
 * 删除 Module（带数据检查）
 */
async function deleteModule(moduleId) {
    // 检查是否有关联的 items
    const items = await getItems({ moduleId });
    if (items.length > 0) {
        throw new Error(`Module "${moduleId}" has ${items.length} item(s). Please delete items first.`);
    }

    // 检查是否被其他模块的 module-reference Part 引用
    const parts = await getParts();
    for (const [partId, part] of Object.entries(parts)) {
        if (part.type === 'module-reference' && part.config.targetModuleId === moduleId) {
            const refs = await getPartReferences(partId);
            if (refs.count > 0) {
                throw new Error(`Module "${moduleId}" is referenced by Part "${partId}"`);
            }
        }
    }

    const modules = await getModules();
    delete modules[moduleId];
    await chrome.storage.local.set({ modules });
    return true;
}

/**
 * 获取启用的模块（用于 UI 渲染）
 * 使用保存的 moduleOrder 排序
 */
async function getEnabledModules() {
    const modules = await getModules();
    const { moduleOrder = [] } = await chrome.storage.local.get('moduleOrder');

    let enabledModules = Object.values(modules)
        .filter(m => m.enabled !== false); // 启用的模块

    // 按 moduleOrder 排序
    enabledModules.sort((a, b) => {
        const indexA = moduleOrder.indexOf(a.id);
        const indexB = moduleOrder.indexOf(b.id);
        if (indexA === -1 && indexB === -1) return 0;
        if (indexA === -1) return 1;
        if (indexB === -1) return -1;
        return indexA - indexB;
    });

    return enabledModules;
}

// =====================================
// Item 管理（统一数据存储）
// =====================================

/**
 * 获取 Items（支持筛选）
 * @param {Object} filter - { moduleId, limit, offset }
 */
async function getItems(filter = {}) {
    const result = await chrome.storage.local.get('items');
    let items = result.items || [];

    // 按 moduleId 筛选
    if (filter.moduleId) {
        items = items.filter(item => item.moduleId === filter.moduleId);
    }

    // 按创建时间倒序
    items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    // 分页
    if (filter.offset !== undefined || filter.limit !== undefined) {
        const offset = filter.offset || 0;
        const limit = filter.limit || items.length;
        items = items.slice(offset, offset + limit);
    }

    return items;
}

/**
 * 获取单个 Item
 */
async function getItem(itemId) {
    const result = await chrome.storage.local.get('items');
    const items = result.items || [];
    return items.find(item => item.id === itemId) || null;
}

/**
 * 添加 Item
 */
async function addItem(moduleId, data) {
    const module = await getModule(moduleId);
    if (!module) {
        throw new Error(`Module "${moduleId}" not found`);
    }

    // 验证必填字段
    const parts = await getParts();
    for (const partId of module.parts) {
        const part = parts[partId];
        if (!part) continue;

        const isRequired = (module.partConfig && module.partConfig[partId]) ? module.partConfig[partId].required : part.required;
        if (isRequired && !data[partId]) {
            throw new Error(`Required field "${part.label}" is missing`);
        }
    }

    const result = await chrome.storage.local.get('items');
    const items = result.items || [];

    const newItem = {
        id: generateId(),
        moduleId,
        data,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
    };

    items.push(newItem);
    await chrome.storage.local.set({ items });
    return newItem;
}

/**
 * 更新 Item
 */
async function updateItem(itemId, data) {
    const result = await chrome.storage.local.get('items');
    const items = result.items || [];
    const index = items.findIndex(item => item.id === itemId);

    if (index === -1) {
        throw new Error(`Item "${itemId}" not found`);
    }

    const item = items[index];
    const module = await getModule(item.moduleId);

    // 验证必填字段
    const parts = await getParts();
    for (const partId of module.parts) {
        const part = parts[partId];
        if (!part) continue;

        const isRequired = (module.partConfig && module.partConfig[partId]) ? module.partConfig[partId].required : part.required;
        const value = data[partId] !== undefined ? data[partId] : item.data[partId];
        if (isRequired && !value) {
            throw new Error(`Required field "${part.label}" is missing`);
        }
    }

    items[index] = {
        ...item,
        data: { ...item.data, ...data },
        updatedAt: new Date().toISOString()
    };

    await chrome.storage.local.set({ items });
    return items[index];
}

/**
 * 删除 Item
 */
async function deleteItem(itemId) {
    const result = await chrome.storage.local.get('items');
    const items = result.items || [];
    const filteredItems = items.filter(item => item.id !== itemId);

    if (filteredItems.length === items.length) {
        throw new Error(`Item "${itemId}" not found`);
    }

    await chrome.storage.local.set({ items: filteredItems });
    return true;
}

/**
 * 搜索 Items
 */
async function searchItems(query, moduleId = null) {
    let items = await getItems({ moduleId });

    if (!query || query.trim() === '') {
        return items;
    }

    const lowerQuery = query.toLowerCase();
    const parts = await getParts();

    return items.filter(item => {
        // 搜索所有文本类型的字段
        for (const [partId, value] of Object.entries(item.data)) {
            if (!value) continue;

            const part = parts[partId];
            if (!part) continue;

            // 只搜索文本类型
            if (['text', 'textarea', 'url'].includes(part.type)) {
                if (String(value).toLowerCase().includes(lowerQuery)) {
                    return true;
                }
            }
        }
        return false;
    });
}

// =====================================
// Module-Reference 关联逻辑
// =====================================

/**
 * 解析 module-reference 类型的值
 * @param {string|string[]} value - Item ID 或 IDs
 * @returns {Object|Object[]} - 完整的关联 Item 对象
 */
async function resolveModuleReference(value, config) {
    if (!value) return config.allowMultiple ? [] : null;

    const ids = Array.isArray(value) ? value : [value];
    const items = [];

    for (const id of ids) {
        const item = await getItem(id);
        if (item) {
            items.push(item);
        }
    }

    return config.allowMultiple ? items : items[0] || null;
}

/**
 * 获取可选的关联 Items（用于 module-reference 选择器）
 */
async function getReferencableItems(targetModuleId, displayFields = []) {
    const items = await getItems({ moduleId: targetModuleId });
    const parts = await getParts();

    return items.map(item => {
        const display = displayFields
            .map(fieldId => {
                const value = item.data[fieldId];
                const part = parts[fieldId];
                return value ? `${part?.label || fieldId}: ${value}` : '';
            })
            .filter(Boolean)
            .join(' | ');

        return {
            id: item.id,
            display: display || item.id,
            data: item.data
        };
    });
}

// =====================================
// 工具函数
// =====================================

function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

// =====================================
// 导出（如果在模块环境）
// =====================================

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        // Parts
        getParts,
        getPart,
        savePart,
        deletePart,
        getPartReferences,

        // Modules
        getModules,
        getModule,
        saveModule,
        deleteModule,
        getEnabledModules,

        // Items
        getItems,
        getItem,
        addItem,
        updateItem,
        deleteItem,
        searchItems,

        // Module-Reference
        resolveModuleReference,
        getReferencableItems
    };
} else {
    // 暴露到全局或 window
    window.ModularStorage = {
        getParts, getPart, savePart, deletePart, getPartReferences,
        getModules, getModule, saveModule, deleteModule, getEnabledModules,
        getItems, getItem, addItem, updateItem, deleteItem, searchItems,
        resolveModuleReference, getReferencableItems
    };
    // 为兼容之前的直接调用，也可以保留全局函数
    // 但建议后续统一使用 ModularStorage.getParts()
}

// =====================================
// 规则相关 (Rules)
// =====================================

async function getRules() {
    const result = await chrome.storage.local.get('xpathRules');
    return result.xpathRules || [];
}

async function getMatchingRule(url) {
    const rules = await getRules();
    const enabledRules = rules.filter(r => r.enabled);

    for (const rule of enabledRules) {
        if (matchUrl(url, rule.urlPattern)) {
            return rule;
        }
    }
    return null;
}

/**
 * URL 匹配模式校验 (通配符)
 */
function matchUrl(url, pattern) {
    if (!pattern) return false;
    // 将通配符模式转换为正则
    const regex = new RegExp('^' + pattern.replace(/\./g, '\\.').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
    return regex.test(url);
}

// 更新 ModularStorage 导出
if (typeof window !== 'undefined' && window.ModularStorage) {
    window.ModularStorage = {
        ...window.ModularStorage,
        getRules,
        getMatchingRule
    };
}

