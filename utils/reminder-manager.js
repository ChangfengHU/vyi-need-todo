/* =========================================
   提醒管理器 - 基于模块配置的定时提醒服务
   ========================================= */

class ReminderManager {
    constructor() {
        this.reminderHistory = {};  // 记录已提醒的项 {itemId: lastRemindedTime}
    }

    /**
     * 检查到期的提醒项
     * @returns {Array} 到期的项列表 [{item, module}]
     */
    async checkDueReminders() {
        const dueItems = [];

        try {
            // 获取所有模块
            const { modules = {} } = await chrome.storage.local.get('modules');

            // 遍历所有启用了提醒的模块
            for (const module of Object.values(modules)) {
                if (!module.reminderConfig?.enabled) continue;
                if (!module.reminderConfig?.triggerField) continue;

                // 获取该模块的所有项
                const { items = [] } = await chrome.storage.local.get('items');
                const moduleItems = items.filter(item => item.moduleId === module.id);

                // 检查每个项是否需要提醒
                for (const item of moduleItems) {
                    if (this.shouldRemind(item, module)) {
                        dueItems.push({ item, module });
                    }
                }
            }
        } catch (error) {
            console.error('检查提醒失败:', error);
        }

        return dueItems;
    }

    /**
     * 判断是否应该提醒
     * @param {Object} item 数据项
     * @param {Object} module 模块配置
     * @returns {boolean}
     */
    shouldRemind(item, module) {
        const config = module.reminderConfig;
        const triggerField = config.triggerField;
        const targetTimeStr = item.data[triggerField];

        if (!targetTimeStr) return false;

        const targetTime = new Date(targetTimeStr);
        const now = new Date();

        // 检查是否在提醒时间范围内
        const advanceMs = (config.advanceTime || 0) * 60 * 1000;
        const shouldRemindTime = targetTime.getTime() - advanceMs;

        // 还没到提醒时间
        if (now.getTime() < shouldRemindTime) return false;

        // 已经过期太久（超过1天）
        if (now.getTime() > targetTime.getTime() + 24 * 60 * 60 * 1000) return false;

        // 检查是否只提醒未完成项
        if (config.onlyIncomplete && item.data.completed) return false;

        // 检查重复提醒
        const lastReminded = this.reminderHistory[item.id];
        if (lastReminded) {
            const repeatMs = (config.repeatInterval || 0) * 60 * 1000;
            if (repeatMs === 0) return false; // 不重复
            if (now.getTime() - lastReminded < repeatMs) return false;
        }

        return true;
    }

    /**
     * 发送提醒通知
     * @param {Object} item 数据项
     * @param {Object} module 模块配置
     */
    async sendReminder(item, module) {
        const config = module.reminderConfig;
        const template = config.notificationTemplate || {};

        // 替换模板占位符
        const title = this.replaceTemplate(template.title || '{title}', item.data);
        const body = this.replaceTemplate(template.body || '截止时间：{targetDate}', item.data);

        // 创建通知
        await chrome.notifications.create(`reminder_${item.id}`, {
            type: 'basic',
            iconUrl: 'icons/icon128.png',
            title: `⏰ ${module.name} - ${title}`,
            message: body,
            priority: 2,
            requireInteraction: true,
            buttons: [
                { title: '查看' },
                { title: '稍后提醒' }
            ]
        });

        // 记录提醒历史
        this.reminderHistory[item.id] = Date.now();

        // 保存提醒历史到存储
        await chrome.storage.local.set({
            reminderHistory: this.reminderHistory
        });
    }

    /**
     * 替换模板中的占位符
     * @param {string} template 模板字符串
     * @param {Object} data 数据对象
     * @returns {string}
     */
    replaceTemplate(template, data) {
        if (!template) return '';

        return template.replace(/\{(\w+)\}/g, (match, key) => {
            const value = data[key];
            if (value === undefined || value === null) return '';

            // 格式化日期时间
            if (value instanceof Date || /^\d{4}-\d{2}-\d{2}/.test(value)) {
                try {
                    const date = new Date(value);
                    return date.toLocaleString('zh-CN', {
                        year: 'numeric',
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit'
                    });
                } catch (e) {
                    return value;
                }
            }

            return value.toString();
        });
    }

    /**
     * 稍后提醒（延迟N分钟）
     * @param {string} notificationId 通知ID
     * @param {number} minutes 延迟分钟数
     */
    async snoozeReminder(notificationId, minutes = 10) {
        const itemId = notificationId.replace('reminder_', '');

        // 从提醒历史中移除，这样稍后会再次提醒
        delete this.reminderHistory[itemId];

        // 设置延迟时间
        const snoozeUntil = Date.now() + minutes * 60 * 1000;
        this.reminderHistory[itemId] = snoozeUntil - (minutes * 60 * 1000); // 让它在snoozeUntil时再次触发

        await chrome.storage.local.set({
            reminderHistory: this.reminderHistory
        });

        console.log(`⏰ 已延迟提醒 ${minutes} 分钟`);
    }

    /**
     * 忽略提醒
     * @param {string} notificationId 通知ID
     */
    async dismissReminder(notificationId) {
        const itemId = notificationId.replace('reminder_', '');

        // 标记为已提醒，不再重复
        this.reminderHistory[itemId] = Date.now();

        await chrome.storage.local.set({
            reminderHistory: this.reminderHistory
        });

        console.log(`✅ 已忽略提醒`);
    }

    /**
     * 加载提醒历史
     */
    async loadHistory() {
        const { reminderHistory = {} } = await chrome.storage.local.get('reminderHistory');
        this.reminderHistory = reminderHistory;
    }
}

// 创建全局实例
const reminderManager = new ReminderManager();

// 初始化时加载历史
reminderManager.loadHistory();
