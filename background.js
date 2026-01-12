/* =========================================
   智能待办管理 - 后台服务脚本
   ========================================= */

// 导入迁移脚本
importScripts('storage/migration.js');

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
                    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
                    .replace(/\*/g, '.*');
                const regex = new RegExp(pattern);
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

// 扩展安装/更新时初始化
chrome.runtime.onInstalled.addListener((details) => {
    if (details.reason === 'install') {
        // 首次安装，初始化默认数据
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
                const pattern = rule.urlPattern
                    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
                    .replace(/\*/g, '.*');
                const regex = new RegExp(pattern);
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
