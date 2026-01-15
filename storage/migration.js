/* =========================================
   数据迁移脚本
   从旧版 requirements/todos/notes 迁移到模块化系统
   ========================================= */

/**
 * 初始化默认 Parts
 */
async function initializeDefaultParts() {
    const defaultParts = {
        // 通用字段
        'title': {
            id: 'title',
            label: '标题',
            type: 'text',
            required: true,
            placeholder: '请输入标题',
            validation: { minLength: 1, maxLength: 200 }
        },
        'description': {
            id: 'description',
            label: '描述',
            type: 'textarea',
            required: false,
            placeholder: '详细描述...'
        },
        'tags': {
            id: 'tags',
            label: '标签',
            type: 'multiselect',
            required: false,
            options: [
                { value: '快速录入', label: '快速录入' },
                { value: '快速摘录', label: '快速摘录' },
                { value: '重要', label: '重要' },
                { value: '紧急', label: '紧急' }
            ]
        },

        // 需求相关
        'status': {
            id: 'status',
            label: '状态',
            type: 'select',
            required: false,
            options: [
                { value: 'pending', label: '待处理' },
                { value: 'in-progress', label: '进行中' },
                { value: 'completed', label: '已完成' }
            ],
            defaultValue: 'pending'
        },
        'priority': {
            id: 'priority',
            label: '优先级',
            type: 'select',
            required: false,
            options: [
                { value: 'low', label: '低' },
                { value: 'medium', label: '中' },
                { value: 'high', label: '高' }
            ],
            defaultValue: 'medium'
        },
        'targetDate': {
            id: 'targetDate',
            label: '上线目标',
            type: 'date',
            required: false
        },
        'sourceUrl': {
            id: 'sourceUrl',
            label: '来源链接',
            type: 'url',
            required: false
        },
        'assignee': {
            id: 'assignee',
            label: '负责人',
            type: 'text',
            required: false
        },

        // 待办相关
        'dueDate': {
            id: 'dueDate',
            label: '截止时间',
            type: 'datetime',
            required: false
        },
        'completed': {
            id: 'completed',
            label: '完成状态',
            type: 'select',
            required: false,
            options: [
                { value: 'false', label: '未完成' },
                { value: 'true', label: '已完成' }
            ],
            defaultValue: 'false'
        },
        'relatedRequirement': {
            id: 'relatedRequirement',
            label: '关联需求',
            type: 'module-reference',
            required: false,
            config: {
                targetModuleId: 'requirement',
                displayFields: ['title', 'status'],
                allowMultiple: false
            }
        },

        // 笔记相关
        'content': {
            id: 'content',
            label: '笔记内容',
            type: 'textarea',
            required: true,
            placeholder: '记录想法...'
        },
        'sourceTitle': {
            id: 'sourceTitle',
            label: '来源标题',
            type: 'text',
            required: false
        }
    };

    await chrome.storage.local.set({ parts: defaultParts });
    console.log('✅ 默认 Parts 初始化完成');
    return defaultParts;
}

/**
 * 初始化默认 Modules
 */
async function initializeDefaultModules() {
    const defaultModules = {
        'requirement': {
            id: 'requirement',
            name: '需求管理',
            icon: '📥',
            color: '#6c5ce7',
            parts: ['title', 'status', 'targetDate', 'priority', 'description', 'sourceUrl', 'assignee', 'tags'],
            displayOptions: {
                floatingBall: true,
                contextMenu: true,
                tabOrder: 1
            },
            partConfig: {
                'title': { required: true }
            },
            layout: {
                type: 'grid',
                columns: 2,
                partLayouts: {
                    'title': { row: 1, col: 1, colspan: 2 },
                    'status': { row: 2, col: 1 },
                    'priority': { row: 2, col: 2 },
                    'targetDate': { row: 3, col: 1 },
                    'assignee': { row: 3, col: 2 },
                    'sourceUrl': { row: 4, col: 1, colspan: 2 },
                    'description': { row: 5, col: 1, colspan: 2 },
                    'tags': { row: 6, col: 1, colspan: 2 }
                }
            }
        },
        'todo': {
            id: 'todo',
            name: '待办事项',
            icon: '📅',
            color: '#FF6B6B',
            parts: ['title', 'dueDate', 'completed', 'priority', 'relatedRequirement', 'description', 'tags'],
            displayOptions: {
                floatingBall: true,
                contextMenu: true,
                tabOrder: 2
            },
            partConfig: {
                'title': { required: true }
            },
            layout: {
                type: 'vertical'
            }
        },
        'note': {
            id: 'note',
            name: '笔记',
            icon: '📝',
            color: '#4ECDC4',
            parts: ['content', 'sourceUrl', 'sourceTitle', 'tags'],
            displayOptions: {
                floatingBall: true,
                contextMenu: false,
                tabOrder: 3
            },
            partConfig: {
                'content': { required: true }
            },
            layout: {
                type: 'vertical'
            }
        }
    };

    await chrome.storage.local.set({ modules: defaultModules });
    console.log('✅ 默认 Modules 初始化完成');
    return defaultModules;
}

/**
 * 迁移旧数据到新系统
 */
async function migrateToModularSystem() {
    console.log('🔄 开始数据迁移...');

    // 1. 检查是否已迁移
    const migrationStatus = await chrome.storage.local.get('_migration_completed');
    if (migrationStatus._migration_completed) {
        console.log('ℹ️ 数据已迁移，跳过');
        return;
    }

    // 2. 备份旧数据
    const backup = await chrome.storage.local.get(['requirements', 'todos', 'notes', 'rules', 'settings']);
    await chrome.storage.local.set({ '_backup_legacy_data': backup });
    console.log('✅ 旧数据已备份');

    // 3. 初始化默认 Parts 和 Modules
    await initializeDefaultParts();
    await initializeDefaultModules();

    // 4. 迁移数据
    const items = [];

    // 迁移 requirements
    if (backup.requirements && Array.isArray(backup.requirements)) {
        for (const req of backup.requirements) {
            items.push({
                id: req.id || generateId(),
                moduleId: 'requirement',
                data: {
                    title: req.title || '',
                    status: req.status || 'pending',
                    targetDate: req.targetDate || '',
                    priority: req.priority || 'medium',
                    description: req.description || '',
                    sourceUrl: req.sourceUrl || '',
                    assignee: req.assignee || '',
                    tags: req.tags || []
                },
                createdAt: req.createdAt || new Date().toISOString(),
                updatedAt: req.updatedAt || req.createdAt || new Date().toISOString()
            });
        }
        console.log(`✅ 迁移 ${backup.requirements.length} 条需求`);
    }

    // 迁移 todos
    if (backup.todos && Array.isArray(backup.todos)) {
        for (const todo of backup.todos) {
            items.push({
                id: todo.id || generateId(),
                moduleId: 'todo',
                data: {
                    title: todo.title || '',
                    dueDate: todo.dueDate || '',
                    completed: todo.completed ? 'true' : 'false',
                    priority: todo.priority || 'medium',
                    description: todo.description || '',
                    tags: todo.tags || []
                },
                createdAt: todo.createdAt || new Date().toISOString(),
                updatedAt: todo.updatedAt || todo.createdAt || new Date().toISOString()
            });
        }
        console.log(`✅ 迁移 ${backup.todos.length} 条待办`);
    }

    // 迁移 notes
    if (backup.notes && Array.isArray(backup.notes)) {
        for (const note of backup.notes) {
            items.push({
                id: note.id || generateId(),
                moduleId: 'note',
                data: {
                    content: note.content || '',
                    sourceUrl: note.sourceUrl || '',
                    sourceTitle: note.sourceTitle || '',
                    tags: note.tags || []
                },
                createdAt: note.createdAt || new Date().toISOString(),
                updatedAt: note.updatedAt || note.createdAt || new Date().toISOString()
            });
        }
        console.log(`✅ 迁移 ${backup.notes.length} 条笔记`);
    }

    await chrome.storage.local.set({ items });
    console.log(`✅ 总计迁移 ${items.length} 条数据`);

    // 5. 迁移规则（rules 保持兼容，先不改）
    // 规则将在 Phase 3 重构时处理

    // 6. 标记迁移完成
    await chrome.storage.local.set({
        '_migration_completed': true,
        '_migration_date': new Date().toISOString()
    });

    console.log('🎉 数据迁移完成！');
}

/**
 * 生成唯一 ID
 */
function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

/**
 * 回滚迁移（恢复旧数据）
 */
async function rollbackMigration() {
    const backup = await chrome.storage.local.get('_backup_legacy_data');
    if (!backup._backup_legacy_data) {
        throw new Error('没有找到备份数据');
    }

    await chrome.storage.local.set(backup._backup_legacy_data);
    await chrome.storage.local.remove(['parts', 'modules', 'items', '_migration_completed', '_migration_date']);
    console.log('✅ 已回滚到旧版数据');
}

// 自动执行迁移（插件启动时）
chrome.runtime.onInstalled.addListener(async (details) => {
    if (details.reason === 'update' || details.reason === 'install') {
        try {
            await migrateToModularSystem();
        } catch (error) {
            console.error('❌ 迁移失败:', error);
        }
    }
});
