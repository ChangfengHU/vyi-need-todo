/* =========================================
   智能待办管理 - 后台服务脚本
   ========================================= */


// 监听消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    switch (message.action) {
        case 'setReminder':
            setReminder(message.data);
            sendResponse({ success: true });
            break;
        case 'cancelReminder':
            cancelReminder(message.data.id);
            sendResponse({ success: true });
            break;
        case 'checkUrl':
            checkUrlMatch(message.url, sendResponse);
            return true; // 保持消息通道打开
        case 'getExtractedData':
            sendResponse({ success: true });
            break;
        case 'testNotification':
            chrome.notifications.create({
                type: 'basic',
                iconUrl: 'icons/icon128.png',
                title: message.data.title || 'Test Notification',
                message: message.data.message || 'This is a test.',
                priority: 2
            });
            sendResponse({ success: true });
            break;
        case 'triggerManualReminder':
            triggerManualReminder(message.itemId, message.moduleId);
            sendResponse({ success: true });
            break;
    }
});

// 设置提醒
async function setReminder(data) {
    const { id, title, time, requirementId } = data;
    const alarmName = `reminder_${id}`;

    // 计算触发时间（毫秒）
    const triggerTime = new Date(time).getTime();

    if (triggerTime > Date.now()) {
        chrome.alarms.create(alarmName, {
            when: triggerTime
        });

        // 保存提醒信息
        const reminders = await getReminders();
        reminders[alarmName] = { id, title, time, requirementId };
        await chrome.storage.local.set({ reminders });
    }
}

// 取消提醒
async function cancelReminder(id) {
    const alarmName = `reminder_${id}`;
    chrome.alarms.clear(alarmName);

    const reminders = await getReminders();
    delete reminders[alarmName];
    await chrome.storage.local.set({ reminders });
}

// 获取所有提醒
async function getReminders() {
    return new Promise((resolve) => {
        chrome.storage.local.get('reminders', (result) => {
            resolve(result.reminders || {});
        });
    });
}

// 监听闹钟触发
chrome.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name.startsWith('reminder_')) {
        const reminders = await getReminders();
        const reminder = reminders[alarm.name];

        if (reminder) {
            let message = reminder.title;
            let contextMessage = '';

            // 如果关联了需求，获取需求详情
            if (reminder.requirementId) {
                try {
                    const result = await chrome.storage.local.get('requirements');
                    const requirements = result.requirements || [];
                    const req = requirements.find(r => r.id === reminder.requirementId);
                    if (req) {
                        message = `${reminder.title}\n关联需求: ${req.title}`;
                        contextMessage = `状态: ${getStatusText(req.status)}`;
                    }
                } catch (e) {
                    console.error('获取关联需求失败:', e);
                }
            }

            // 显示通知
            chrome.notifications.create(alarm.name, {
                type: 'basic',
                iconUrl: 'icons/icon128.png',
                title: '⏰ 待办提醒',
                message: message,
                contextMessage: contextMessage,
                priority: 2,
                requireInteraction: true
            });

            // 清除已触发的提醒
            delete reminders[alarm.name];
            await chrome.storage.local.set({ reminders });
        }
    }
});

function getStatusText(status) {
    const statusMap = {
        'pending': '待开发',
        'in-progress': '开发中',
        'completed': '已完成'
    };
    return statusMap[status] || status;
}

// 点击通知时打开扩展
chrome.notifications.onClicked.addListener((notificationId) => {
    chrome.notifications.clear(notificationId);
    chrome.action.openPopup();
});

// 检查URL是否匹配规则
async function checkUrlMatch(url, sendResponse) {
    try {
        const result = await chrome.storage.local.get('xpathRules');
        const rules = result.xpathRules || [];

        const matchedRule = rules.find(rule => {
            if (!rule.enabled) return false;
            try {
                const pattern = rule.urlPattern
                    .replace(/\./g, '\\.')
                    .replace(/\*/g, '.*')
                    .replace(/\?/g, '.');
                const regex = new RegExp('^' + pattern + '$');
                return regex.test(url);
            } catch (e) {
                return false;
            }
        });

        sendResponse({ matched: !!matchedRule, rule: matchedRule });
    } catch (error) {
        sendResponse({ matched: false, error: error.message });
    }
}

// 扩展安装/更新时初始化和迁移
chrome.runtime.onInstalled.addListener(async (details) => {
    console.log('Extension installed/updated:', details.reason);

    // 执行数据迁移
    try {
        const migrationStatus = await chrome.storage.local.get('_migration_completed');

        if (!migrationStatus._migration_completed) {
            console.log('🔄 开始数据迁移和初始化...');

            // 初始化默认 Parts
            const defaultParts = {
                'title': { id: 'title', label: '标题', type: 'text', required: true, placeholder: '请输入标题' },
                'description': { id: 'description', label: '描述', type: 'textarea', required: false },
                'status': {
                    id: 'status', label: '状态', type: 'select', required: false, options: [
                        { value: 'pending', label: '待处理' },
                        { value: 'in-progress', label: '进行中' },
                        { value: 'completed', label: '已完成' }
                    ], defaultValue: 'pending'
                },
                'priority': {
                    id: 'priority', label: '优先级', type: 'select', required: false, options: [
                        { value: 'low', label: '低' },
                        { value: 'medium', label: '中' },
                        { value: 'high', label: '高' }
                    ], defaultValue: 'medium'
                },
                'targetDate': { id: 'targetDate', label: '上线目标', type: 'date', required: false },
                'dueDate': { id: 'dueDate', label: '截止时间', type: 'datetime', required: false },
                'completed': {
                    id: 'completed', label: '完成状态', type: 'select', required: false, options: [
                        { value: 'false', label: '未完成' },
                        { value: 'true', label: '已完成' }
                    ], defaultValue: 'false'
                },
                'content': { id: 'content', label: '笔记内容', type: 'textarea', required: true },
                'sourceUrl': { id: 'sourceUrl', label: '来源链接', type: 'url', required: false },
                'tags': { id: 'tags', label: '标签', type: 'multiselect', required: false, options: [] }
            };

            // 初始化默认 Modules
            const defaultModules = {
                'requirement': {
                    id: 'requirement',
                    name: '需求管理',
                    icon: '📥',
                    color: '#6c5ce7',
                    parts: ['title', 'status', 'targetDate', 'priority', 'description', 'sourceUrl', 'tags'],
                    partConfig: {
                        'title': { showInCard: true },
                        'status': { showInCard: true },
                        'targetDate': { showInCard: true },
                        'priority': { showInCard: true },
                        'description': { showInCard: false },
                        'sourceUrl': { showInCard: true },
                        'tags': { showInCard: true }
                    },
                    options: { showCheckbox: false },
                    displayOptions: { floatingBall: true, contextMenu: true, tabOrder: 1 },
                    layout: { type: 'vertical' }
                },
                'todo': {
                    id: 'todo',
                    name: '待办事项',
                    icon: '📅',
                    color: '#FF6B6B',
                    parts: ['title', 'dueDate', 'completed', 'priority', 'description', 'tags'],
                    partConfig: {
                        'title': { showInCard: true },
                        'dueDate': { showInCard: true },
                        'completed': { showInCard: false },
                        'priority': { showInCard: true },
                        'description': { showInCard: false },
                        'tags': { showInCard: true }
                    },
                    options: { showCheckbox: true },
                    displayOptions: { floatingBall: true, contextMenu: true, tabOrder: 2 },
                    layout: { type: 'vertical' }
                },
                'note': {
                    id: 'note',
                    name: '笔记',
                    icon: '📝',
                    color: '#4ECDC4',
                    parts: ['content', 'sourceUrl', 'tags'],
                    partConfig: {
                        'content': { showInCard: true },
                        'sourceUrl': { showInCard: true },
                        'tags': { showInCard: true }
                    },
                    options: { showCheckbox: false },
                    displayOptions: { floatingBall: true, contextMenu: false, tabOrder: 3 },
                    layout: { type: 'vertical' }
                }
            };

            await chrome.storage.local.set({
                parts: defaultParts,
                modules: defaultModules,
                _migration_completed: true,
                _migration_date: new Date().toISOString()
            });

            console.log('✅ 默认 Parts 和 Modules 初始化完成');
        }
    } catch (error) {
        console.error('❌ 迁移失败:', error);
    }

    // 原有的初始化逻辑
    if (details.reason === 'install') {
        chrome.storage.local.set({
            todos: [],
            requirements: [],
            notes: [],
            xpathRules: [],
            settings: {
                theme: 'dark',
                notifications: true
            },
            reminders: {}
        });

        console.log('智能待办管理插件已安装');
    }
});

// 监听标签页更新，检查是否需要显示快速录入按钮
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status === 'complete' && tab.url) {
        checkAndNotifyContentScript(tabId, tab.url);
    }
});

async function checkAndNotifyContentScript(tabId, url) {
    try {
        const result = await chrome.storage.local.get('xpathRules');
        const rules = result.xpathRules || [];

        const matchedRule = rules.find(rule => {
            if (!rule.enabled) return false;
            try {
                // 将通配符模式转换为正则 (处理 * 和 ?)
                const pattern = rule.urlPattern
                    .replace(/\./g, '\\.')
                    .replace(/\*/g, '.*')
                    .replace(/\?/g, '.');
                const regex = new RegExp('^' + pattern + '$');
                return regex.test(url);
            } catch (e) {
                return false;
            }
        });

        if (matchedRule) {
            chrome.tabs.sendMessage(tabId, {
                action: 'showQuickAddButton',
                rule: matchedRule
            });
        }
    } catch (error) {
        console.error('检查URL匹配失败:', error);
    }
}

/* =========================================
   模块提醒系统
   ========================================= */

// 导入 ReminderManager
importScripts('utils/reminder-manager.js');

// 初始化提醒检查闹钟
chrome.alarms.create('checkReminders', {
    periodInMinutes: 1
});

// 监听提醒检查闹钟
chrome.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name === 'checkReminders') {
        await checkAndSendReminders();
    }
});

// 检查并发送提醒
async function checkAndSendReminders() {
    try {
        const dueItems = await reminderManager.checkDueReminders();

        for (const { item, module } of dueItems) {
            await reminderManager.sendReminder(item, module);
        }

        if (dueItems.length > 0) {
            console.log(`✅ 已发送 ${dueItems.length} 条提醒`);
        }
    } catch (error) {
        console.error('❌ 检查提醒失败:', error);
    }
}

// 手动触发提醒
async function triggerManualReminder(itemId, moduleId) {
    try {
        const result = await chrome.storage.local.get(['items', 'modules']);
        const items = result.items || [];
        const modules = result.modules || {};

        const item = items.find(i => i.id === itemId);
        const module = modules[moduleId];

        if (item && module) {
            // 立即发送提醒
            await reminderManager.sendReminder(item, module);
        }
    } catch (error) {
        console.error('❌ 手动触发提醒失败:', error);
    }
}

// 监听通知按钮点击
chrome.notifications.onButtonClicked.addListener(async (notificationId, buttonIndex) => {
    if (notificationId.startsWith('reminder_')) {
        if (buttonIndex === 0) {
            // 查看 - 打开popup
            await openPopupAndHighlight(notificationId);
        } else if (buttonIndex === 1) {
            // 稍后提醒
            await reminderManager.snoozeReminder(notificationId, 10);
            chrome.notifications.clear(notificationId);
        }
    }
});

// 监听通知点击
chrome.notifications.onClicked.addListener(async (notificationId) => {
    if (notificationId.startsWith('reminder_')) {
        await openPopupAndHighlight(notificationId);
    }
});

// 打开 Popup 并高亮显示项目
async function openPopupAndHighlight(notificationId) {
    const itemId = notificationId.replace('reminder_', '');

    // 设置高亮 ID，Popup 打开时会检查
    await chrome.storage.local.set({ highlightItemId: itemId });

    // 尝试打开 Popup
    try {
        await chrome.action.openPopup();
    } catch (e) {
        console.warn('Open popup failed, fallback to window creation', e);
        // 降级方案：打开新窗口
        chrome.windows.create({
            url: chrome.runtime.getURL('popup.html'),
            type: 'popup',
            width: 800,
            height: 600
        });
    }

    chrome.notifications.clear(notificationId);
}

