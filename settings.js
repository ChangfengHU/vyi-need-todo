/* =========================================
   智能待办管理 - 设置页面脚本
   ========================================= */

class SettingsManager {
    constructor() {
        this.rules = [];
        this.modules = {};
        this.parts = {};
        this.editingRuleId = null;
        this.deleteTargetId = null;

        this.init();
    }

    async init() {
        await this.loadRules();
        await this.loadModules();
        await this.loadParts();
        await this.loadSettings();
        this.bindEvents();
        this.render();
    }

    async loadModules() {
        const result = await chrome.storage.local.get('modules');
        this.modules = result.modules || {};
    }

    async loadParts() {
        const result = await chrome.storage.local.get('parts');
        this.parts = result.parts || {};
    }

    async loadSettings() {
        return new Promise((resolve) => {
            chrome.storage.local.get('settings', (result) => {
                const settings = result.settings || { autoUpdate: false };
                const toggle = document.getElementById('autoUpdateToggle');
                if (toggle) {
                    toggle.checked = settings.autoUpdate === true;
                }
                resolve();
            });
        });
    }

    bindSettingsEvents() {
        // Auto Update Toggle
        const toggle = document.getElementById('autoUpdateToggle');
        if (toggle) {
            toggle.addEventListener('change', async (e) => {
                const result = await chrome.storage.local.get('settings');
                const settings = result.settings || {};
                settings.autoUpdate = e.target.checked;
                await chrome.storage.local.set({ settings });
                this.showToast('设置已保存');
            });
        }

        // Test Notification Button
        const testBtn = document.getElementById('testNotificationBtn');
        if (testBtn) {
            testBtn.addEventListener('click', () => {
                chrome.runtime.sendMessage({
                    action: 'testNotification',
                    data: {
                        title: '测试提醒',
                        message: '这是一个测试通知，如果你能看到它，说明通知功能正常。'
                    }
                });
                this.showToast('已发送测试通知');
            });
        }
    }

    // 默认SendPM规则
    defaultRule = {
        id: 'default-sendpm',
        name: 'SendPM需求页（默认）',
        urlPattern: '*://sendpm.sendinfo.nb/*/requirement/detail*',
        extractRules: {
            title: '/html/body/div[1]/div[2]/div[2]/div/div[1]/div/div[1]/h2',
            targetDate: '/html/body/div[1]/div[2]/div[2]/div/div[1]/div/div[1]/div[4]/span',
            status: '/html/body/div[1]/div[2]/div[2]/div/div[1]/div/div[1]/div[1]/span'
        },
        enabled: true,
        isDefault: true
    };

    async loadRules() {
        return new Promise((resolve) => {
            chrome.storage.local.get('xpathRules', (result) => {
                let rules = result.xpathRules || [];

                // 检查是否已有默认规则
                const defaultRuleIndex = rules.findIndex(r => r.id === 'default-sendpm' || r.isDefault);

                if (defaultRuleIndex === -1) {
                    // 如果没有默认规则，添加到列表开头
                    rules = [this.defaultRule, ...rules];
                } else {
                    // 更新默认规则的extractRules以确保包含最新字段（如status）
                    rules[defaultRuleIndex] = {
                        ...rules[defaultRuleIndex],
                        extractRules: this.defaultRule.extractRules
                    };
                }

                // 保存到存储
                chrome.storage.local.set({ xpathRules: rules });

                this.rules = rules;
                resolve();
            });
        });
    }

    async saveRules() {
        return new Promise((resolve) => {
            chrome.storage.local.set({ xpathRules: this.rules }, () => {
                resolve();
            });
        });
    }

    bindEvents() {
        this.bindSettingsEvents();

        // 添加规则按钮
        document.getElementById('addRuleBtn').addEventListener('click', () => {
            this.openModal();
        });

        // 模态框事件
        document.getElementById('modalClose').addEventListener('click', () => this.closeModal());
        document.getElementById('modalCancel').addEventListener('click', () => this.closeModal());
        document.getElementById('modalSave').addEventListener('click', () => this.saveRule());
        document.getElementById('modalOverlay').addEventListener('click', (e) => {
            if (e.target.id === 'modalOverlay') this.closeModal();
        });

        // 删除确认模态框事件
        document.getElementById('deleteModalClose').addEventListener('click', () => this.closeDeleteModal());
        document.getElementById('deleteCancel').addEventListener('click', () => this.closeDeleteModal());
        document.getElementById('deleteConfirm').addEventListener('click', () => this.confirmDelete());
        document.getElementById('deleteModalOverlay').addEventListener('click', (e) => {
            if (e.target.id === 'deleteModalOverlay') this.closeDeleteModal();
        });

        // 键盘快捷键
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.closeModal();
                this.closeDeleteModal();
            }
        });
    }

    render() {
        const list = document.getElementById('rulesList');
        const empty = document.getElementById('emptyState');

        if (this.rules.length === 0) {
            list.innerHTML = '';
            empty.style.display = 'block';
        } else {
            empty.style.display = 'none';
            list.innerHTML = this.rules.map(rule => this.renderRuleCard(rule)).join('');
            this.bindRuleEvents();
        }
    }

    renderRuleCard(rule) {
        return `
      <div class="rule-card" data-id="${rule.id}">
        <div class="rule-header">
          <div class="rule-info">
            <div class="rule-name">
              ${this.escapeHtml(rule.name)}
              <span class="rule-status ${rule.enabled ? 'enabled' : 'disabled'}">
                ${rule.enabled ? '已启用' : '已禁用'}
              </span>
            </div>
            <div class="rule-url">${this.escapeHtml(rule.urlPattern)}</div>
          </div>
          <div class="rule-actions">
            <button class="btn btn-secondary btn-sm toggle-btn" data-id="${rule.id}">
              ${rule.enabled ? '禁用' : '启用'}
            </button>
            <button class="btn btn-secondary btn-sm edit-btn" data-id="${rule.id}">编辑</button>
            <button class="btn btn-danger btn-sm delete-btn" data-id="${rule.id}">删除</button>
          </div>
        </div>
        <div class="rule-xpath">
          <div class="xpath-item">
            <div class="xpath-label">标题 XPath</div>
            <div class="xpath-value">${this.escapeHtml(rule.extractRules?.title || '未配置')}</div>
          </div>
          <div class="xpath-item">
            <div class="xpath-label">状态 XPath</div>
            <div class="xpath-value">${this.escapeHtml(rule.extractRules?.status || '未配置')}</div>
          </div>
          <div class="xpath-item">
            <div class="xpath-label">上线目标 XPath</div>
            <div class="xpath-value">${this.escapeHtml(rule.extractRules?.targetDate || '未配置')}</div>
          </div>
        </div>
      </div>
    `;
    }

    bindRuleEvents() {
        // 切换启用状态
        document.querySelectorAll('.toggle-btn').forEach(btn => {
            btn.addEventListener('click', () => this.toggleRule(btn.dataset.id));
        });

        // 编辑按钮
        document.querySelectorAll('.edit-btn').forEach(btn => {
            btn.addEventListener('click', () => this.openModal(btn.dataset.id));
        });

        // 删除按钮
        document.querySelectorAll('.delete-btn').forEach(btn => {
            btn.addEventListener('click', () => this.openDeleteModal(btn.dataset.id));
        });
    }

    async toggleRule(id) {
        const rule = this.rules.find(r => r.id === id);
        if (rule) {
            rule.enabled = !rule.enabled;
            await this.saveRules();
            this.render();
            this.showToast(rule.enabled ? '规则已启用' : '规则已禁用');
        }
    }

    openModal(ruleId = null) {
        this.editingRuleId = ruleId;
        const modalTitle = document.getElementById('modalTitle');

        // 填充模块选择器
        this.populateModuleSelector();

        if (ruleId) {
            const rule = this.rules.find(r => r.id === ruleId);
            if (rule) {
                modalTitle.textContent = '编辑规则';
                document.getElementById('ruleName').value = rule.name || '';
                document.getElementById('ruleTargetUrl').value = rule.exampleUrl || '';
                document.getElementById('ruleUrlPattern').value = rule.urlPattern || '';
                document.getElementById('ruleModuleId').value = rule.moduleId || '';
                document.getElementById('ruleEnabled').checked = rule.enabled !== false;
                document.getElementById('ruleAutoUpdate').checked = rule.autoUpdate || false;

                // 渲染 Part 映射
                if (rule.moduleId) {
                    this.renderPartMappings(rule.moduleId, rule.partMappings || {});
                }
            }
        } else {
            modalTitle.textContent = '添加规则';
            document.getElementById('ruleName').value = '';
            document.getElementById('ruleTargetUrl').value = '';
            document.getElementById('ruleUrlPattern').value = '';
            document.getElementById('ruleModuleId').value = '';
            document.getElementById('ruleEnabled').checked = true;
            document.getElementById('ruleAutoUpdate').checked = false;
            document.getElementById('partMappingsSection').style.display = 'none';
        }

        // 绑定模块选择变化事件
        document.getElementById('ruleModuleId').addEventListener('change', (e) => {
            const moduleId = e.target.value;
            if (moduleId) {
                this.renderPartMappings(moduleId, {});
            } else {
                document.getElementById('partMappingsSection').style.display = 'none';
            }
        });

        // 绑定自动生成模式按钮
        const btnGenerate = document.getElementById('btnAutoGeneratePattern');
        if (btnGenerate) {
            const newBtn = btnGenerate.cloneNode(true);
            btnGenerate.parentNode.replaceChild(newBtn, btnGenerate);

            newBtn.addEventListener('click', () => {
                const targetUrl = document.getElementById('ruleTargetUrl').value.trim();
                if (!targetUrl) {
                    this.showToast('请先输入目标网址', 'error');
                    return;
                }

                try {
                    const urlObj = new URL(targetUrl);
                    let pattern = `${urlObj.origin}${urlObj.pathname}`;
                    if (!pattern.endsWith('/')) {
                        pattern += '*';
                    } else {
                        pattern += '*';
                    }

                    document.getElementById('ruleUrlPattern').value = pattern;
                    this.showToast('已自动生成匹配模式');
                } catch (e) {
                    this.showToast('网址格式不正确', 'error');
                }
            });
        }

        const targetUrlInput = document.getElementById('ruleTargetUrl');
        if (targetUrlInput) {
            targetUrlInput.addEventListener('blur', () => {
                const targetUrl = targetUrlInput.value.trim();
                const currentPattern = document.getElementById('ruleUrlPattern').value.trim();
                const btn = document.getElementById('btnAutoGeneratePattern');
                if (targetUrl && !currentPattern && btn) {
                    btn.click();
                }
            });
        }

        document.getElementById('modalOverlay').classList.add('active');
        document.getElementById('ruleName').focus();
    }

    populateModuleSelector() {
        const select = document.getElementById('ruleModuleId');
        const modulesArray = Object.values(this.modules);

        select.innerHTML = '<option value="">-- 选择模块 --</option>' +
            modulesArray.map(module => `
                <option value="${module.id}">${module.icon} ${module.name}</option>
            `).join('');
    }

    renderPartMappings(moduleId, existingMappings = {}) {
        const module = this.modules[moduleId];
        if (!module) return;

        const container = document.getElementById('partMappingsContainer');
        const section = document.getElementById('partMappingsSection');

        section.style.display = 'block';

        container.innerHTML = module.parts.map(partId => {
            const part = this.parts[partId];
            if (!part) return '';

            const mapping = existingMappings[partId] || { xpath: '', fallback: '' };

            return `
                <div class="part-mapping" style="margin-bottom: 16px; padding: 12px; background: rgba(255,255,255,0.05); border-radius: 8px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                        <strong style="color: white;">${part.label}</strong>
                        <span style="color: rgba(255,255,255,0.5); font-size: 12px;">${part.type}</span>
                    </div>
                    <div style="margin-bottom: 8px;">
                        <label style="display: block; color: rgba(255,255,255,0.7); font-size: 13px; margin-bottom: 4px;">XPath 表达式</label>
                        <div style="display: flex; gap: 8px;">
                            <input type="text" class="form-input mono" data-part-id="${partId}" data-field="xpath" value="${mapping.xpath || ''}" placeholder="//div[@class='title']" style="flex: 1;">
                            <button type="button" class="btn btn-secondary btn-sm xpath-picker" data-part-id="${partId}" style="white-space: nowrap;">🎯 选择</button>
                        </div>
                    </div>
                    <div>
                        <label style="display: block; color: rgba(255,255,255,0.7); font-size: 13px; margin-bottom: 4px;">备用 XPath（可选）</label>
                        <input type="text" class="form-input mono" data-part-id="${partId}" data-field="fallback" value="${mapping.fallback || ''}" placeholder="//title">
                    </div>
                </div>
            `;
        }).join('');

        // 绑定 XPath 选择器按钮事件
        container.querySelectorAll('.xpath-picker').forEach(btn => {
            btn.addEventListener('click', () => {
                const partId = btn.dataset.partId;
                this.launchXPathPicker(partId);
            });
        });
    }

    launchXPathPicker(partId) {
        const part = this.parts[partId];
        if (!part) return;

        // 优先使用用户输入的目标网址
        const targetUrlInput = document.getElementById('ruleTargetUrl');
        let targetUrl = targetUrlInput ? targetUrlInput.value.trim() : '';

        if (!targetUrl) {
            // 如果没有填写目标网址，回退到原来的逻辑：弹窗询问
            const urlPatternInput = document.getElementById('ruleUrlPattern');
            const urlPattern = urlPatternInput ? urlPatternInput.value.trim() : '';
            const suggestedUrl = this.inferUrlFromPattern(urlPattern);

            targetUrl = prompt(
                `🎯 XPath 选择器\n\n` +
                `将打开新标签页用于选择 "${part.label}" 字段的元素\n\n` +
                `请输入目标页面的URL（用于测试配置）：`,
                suggestedUrl || 'https://example.com'
            );
        }

        if (!targetUrl || !targetUrl.trim()) {
            return; // 用户取消
        }

        // 验证 URL
        try {
            new URL(targetUrl);
        } catch (e) {
            this.showToast('请输入有效的 URL', 'error');
            return;
        }

        // 打开新标签页
        chrome.tabs.create({ url: targetUrl, active: true }, (tab) => {
            if (!tab || !tab.id) {
                this.showToast('无法打开标签页', 'error');
                return;
            }

            const tabId = tab.id;

            // 监听标签页加载完成
            const loadListener = (updatedTabId, changeInfo) => {
                if (updatedTabId === tabId && changeInfo.status === 'complete') {
                    chrome.tabs.onUpdated.removeListener(loadListener);

                    // 注入 xpath-selector.js
                    chrome.scripting.executeScript({
                        target: { tabId: tabId },
                        files: ['utils/xpath-selector.js']
                    }, () => {
                        if (chrome.runtime.lastError) {
                            console.error('Script injection failed:', chrome.runtime.lastError);
                            this.showToast('无法在目标页面注入选择器', 'error');
                            return;
                        }

                        // 发送消息激活选择器
                        setTimeout(() => {
                            chrome.tabs.sendMessage(tabId, {
                                action: 'startXPathPicker',
                                partId: partId,
                                partLabel: part.label
                            }, (response) => {
                                if (chrome.runtime.lastError) {
                                    console.error('Message send failed:', chrome.runtime.lastError);
                                }
                            });
                        }, 500);
                    });
                }
            };

            chrome.tabs.onUpdated.addListener(loadListener);

            // 设置超时，避免永久监听
            setTimeout(() => {
                chrome.tabs.onUpdated.removeListener(loadListener);
            }, 30000); // 30 秒超时
        });

        // 监听返回的 XPath（只监听一次）
        const messageListener = (message, sender, sendResponse) => {
            if (message.action === 'xpathSelected' && message.partId === partId) {
                // 移除监听器
                chrome.runtime.onMessage.removeListener(messageListener);

                // 填入 XPath
                const xpathInput = document.querySelector(`input[data-part-id="${partId}"][data-field="xpath"]`);
                if (xpathInput) {
                    xpathInput.value = message.xpath;
                    xpathInput.focus();

                    // 显示预览
                    const previewText = message.preview ?
                        `已获取 XPath\n预览: ${message.preview}` :
                        `已获取 XPath: ${message.xpath}`;

                    this.showToast(previewText);
                }
            }
        };

        chrome.runtime.onMessage.addListener(messageListener);

        // 30 秒后自动移除监听器（防止内存泄漏）
        setTimeout(() => {
            chrome.runtime.onMessage.removeListener(messageListener);
        }, 30000);
    }

    /**
     * 从 URL 模式推断示例 URL
     */
    inferUrlFromPattern(pattern) {
        if (!pattern) return '';

        // 替换通配符为示例值
        let url = pattern
            .replace(/^\*:\/\//, 'https://')  // 协议
            .replace(/\/\*/g, '/example');     // 路径通配符

        // 如果结尾是 *，添加示例路径
        if (url.endsWith('*')) {
            url = url.slice(0, -1) + '123';
        }

        return url;
    }

    closeModal() {
        document.getElementById('modalOverlay').classList.remove('active');
        this.editingRuleId = null;
    }

    async saveRule() {
        const name = document.getElementById('ruleName').value.trim();
        const exampleUrl = document.getElementById('ruleTargetUrl').value.trim();
        const urlPattern = document.getElementById('ruleUrlPattern').value.trim();
        const moduleId = document.getElementById('ruleModuleId').value;
        const enabled = document.getElementById('ruleEnabled').checked;
        const autoUpdate = document.getElementById('ruleAutoUpdate').checked;

        if (!name) {
            this.showToast('请输入规则名称', 'error');
            return;
        }

        if (!urlPattern) {
            this.showToast('请输入URL匹配模式', 'error');
            return;
        }

        if (!moduleId) {
            this.showToast('请选择目标模块', 'error');
            return;
        }

        // 收集 Part 映射
        const partMappings = {};
        const module = this.modules[moduleId];

        module.parts.forEach(partId => {
            const xpathInput = document.querySelector(`input[data-part-id="${partId}"][data-field="xpath"]`);
            const fallbackInput = document.querySelector(`input[data-part-id="${partId}"][data-field="fallback"]`);

            if (xpathInput && xpathInput.value.trim()) {
                partMappings[partId] = {
                    xpath: xpathInput.value.trim()
                };

                if (fallbackInput && fallbackInput.value.trim()) {
                    partMappings[partId].fallback = fallbackInput.value.trim();
                }
            }
        });

        const ruleData = {
            name,
            exampleUrl,
            urlPattern,
            moduleId,
            partMappings,
            enabled,
            autoUpdate
        };

        if (this.editingRuleId) {
            // 更新现有规则
            const index = this.rules.findIndex(r => r.id === this.editingRuleId);
            if (index !== -1) {
                this.rules[index] = { ...this.rules[index], ...ruleData };
            }
        } else {
            // 添加新规则
            const newRule = {
                id: this.generateId(),
                ...ruleData,
                createdAt: new Date().toISOString()
            };
            this.rules.push(newRule);
        }

        await this.saveRules();
        this.closeModal();
        this.render();
        this.showToast(this.editingRuleId ? '规则已更新' : '规则已添加');
    }

    openDeleteModal(id) {
        this.deleteTargetId = id;
        document.getElementById('deleteModalOverlay').classList.add('active');
    }

    closeDeleteModal() {
        document.getElementById('deleteModalOverlay').classList.remove('active');
        this.deleteTargetId = null;
    }

    async confirmDelete() {
        if (this.deleteTargetId) {
            this.rules = this.rules.filter(r => r.id !== this.deleteTargetId);
            await this.saveRules();
            this.closeDeleteModal();
            this.render();
            this.showToast('规则已删除');
        }
    }

    showToast(message, type = 'success') {
        const toast = document.getElementById('toast');
        toast.textContent = message;
        toast.className = 'toast' + (type === 'error' ? ' error' : '');
        toast.classList.add('show');

        setTimeout(() => {
            toast.classList.remove('show');
        }, 2500);
    }

    generateId() {
        return Date.now().toString(36) + Math.random().toString(36).substr(2);
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text || '';
        return div.innerHTML;
    }
}

// =====================================
// Part 管理器
// =====================================
class PartsManager {
    static ICON_OPTIONS = [
        '📥', '📅', '📝', '🐛', '🎯', '📊', '💡', '🔧', '📦', '🚀', '⭐', '🎨', '📱', '💻', '🌟', '🔔',
        '✅', '🕙', '📍', '📌', '📎', '🔍', '⚙️', '🛠️', '🏗️', '🧪', '🧬', '🛡️', '🔑', '🏷️', '💎', '📁',
        '📂', '📜', '📄', '🗓️', '📈', '📉', '🔥', '⚡', '🌈', '☀️', '🌙', '☁️', '🌊', '🌳', '🌻', '🎀'
    ];

    constructor() {
        this.parts = {};
        this.searchQuery = '';
        this.typeFilter = '';
        this.editingPartId = null;
        this.init();
    }

    async init() {
        try {
            await this.loadParts();
        } catch (error) {
            console.warn('PartsManager: 加载数据失败:', error);
        }
        this.bindEvents();
        this.renderIconPicker();
        this.render();
    }

    renderIconPicker() {
        const grid = document.getElementById('partIconGrid');
        if (!grid) return;

        grid.innerHTML = '';
        PartsManager.ICON_OPTIONS.forEach(icon => {
            const div = document.createElement('div');
            div.className = 'icon-option';
            div.style.cssText = 'padding: 8px; border: 2px solid transparent; border-radius: 6px; cursor: pointer; font-size: 20px; text-align: center; transition: all 0.2s;';
            div.textContent = icon;
            div.addEventListener('click', () => this.selectPartIcon(icon));
            grid.appendChild(div);
        });
    }

    toggleIconPicker() {
        const picker = document.getElementById('partIconPicker');
        if (picker) {
            const isHidden = picker.style.display === 'none';
            picker.style.display = isHidden ? 'block' : 'none';
        }
    }

    selectPartIcon(icon) {
        document.getElementById('partIcon').value = icon;
        document.getElementById('partIconPreview').textContent = icon;
        document.getElementById('partIconPicker').style.display = 'none';
        document.querySelectorAll('#partIconGrid .icon-option').forEach(el => {
            el.style.borderColor = el.textContent.trim() === icon ? '#667eea' : 'transparent';
            el.style.background = el.textContent.trim() === icon ? 'rgba(102, 126, 234, 0.2)' : 'transparent';
        });
    }

    async loadParts() {
        const result = await chrome.storage.local.get('parts');
        this.parts = result.parts || {};
    }

    async saveParts() {
        await chrome.storage.local.set({ parts: this.parts });
    }

    bindEvents() {
        // 新增按钮
        document.getElementById('addPartBtn')?.addEventListener('click', () => this.openModal());

        // 模态框事件
        document.getElementById('partModalClose')?.addEventListener('click', () => this.closeModal());
        document.getElementById('partModalCancel')?.addEventListener('click', () => this.closeModal());
        document.getElementById('partModalSave')?.addEventListener('click', () => this.savePart());
        document.getElementById('partModalOverlay')?.addEventListener('click', (e) => {
            if (e.target.id === 'partModalOverlay') this.closeModal();
        });

        // 图标选择器事件 (CSP 兼容)
        document.getElementById('partIconPreview')?.addEventListener('click', () => this.toggleIconPicker());
        // 类型切换时，显示/隐藏选项输入框
        document.getElementById('partType')?.addEventListener('change', () => this.toggleOptionsVisibility());
        // 添加选项按钮
        document.getElementById('addOptionBtn')?.addEventListener('click', () => this.addPartOption());

        // 搜索和筛选事件
        const searchInput = document.getElementById('partSearchInput');
        if (searchInput) {
            let searchTimeout;
            searchInput.addEventListener('input', (e) => {
                clearTimeout(searchTimeout);
                searchTimeout = setTimeout(() => {
                    this.searchQuery = e.target.value.trim().toLowerCase();
                    this.render();
                }, 300);
            });
        }

        const typeFilter = document.getElementById('partTypeFilter');
        if (typeFilter) {
            typeFilter.addEventListener('change', (e) => {
                this.typeFilter = e.target.value;
                this.render();
            });
        }

        // ESC 键关闭模态框
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                const overlay = document.getElementById('partModalOverlay');
                if (overlay && overlay.classList.contains('active')) {
                    this.closeModal();
                }
            }
        });
    }

    // 根据类型显示/隐藏选项输入框
    toggleOptionsVisibility() {
        const type = document.getElementById('partType').value;
        const optionsGroup = document.getElementById('partOptionsGroup');
        if (optionsGroup) {
            optionsGroup.style.display = type === 'select' ? 'block' : 'none';
        }
    }

    openModal(partId = null) {
        this.editingPartId = partId;
        const title = document.getElementById('partModalTitle');

        if (partId && this.parts[partId]) {
            const part = this.parts[partId];
            title.textContent = '编辑 Part';
            // 这里可以移除 partIdGroup 的 block 显示，直接让 input disabled
            const idGroup = document.getElementById('partIdGroup');
            if (idGroup) idGroup.style.display = 'block';

            document.getElementById('partId').value = part.id;
            document.getElementById('partId').disabled = true;
            document.getElementById('partLabel').value = part.label;
            document.getElementById('partType').value = part.type;
            document.getElementById('partRequired').checked = part.required;
            document.getElementById('partIcon').value = part.icon || '🏷️';
            document.getElementById('partIconPreview').textContent = part.icon || '🏷️';
            document.getElementById('partIconPreview').textContent = part.icon || '🏷️';
            // 加载选项
            this.renderPartOptions(part.config?.options || []);
        } else {
            title.textContent = '新增 Part';

            // 新增时隐藏 ID 输入框
            const idGroup = document.getElementById('partIdGroup');
            if (idGroup) idGroup.style.display = 'none';

            document.getElementById('partId').value = '';
            document.getElementById('partId').disabled = false;
            document.getElementById('partLabel').value = '';
            document.getElementById('partType').value = 'text';
            document.getElementById('partRequired').checked = false;
            document.getElementById('partIcon').value = '🏷️';
            document.getElementById('partIconPreview').textContent = '🏷️';
            this.renderPartOptions([]);
        }
        this.toggleOptionsVisibility();

        document.getElementById('partModalOverlay').classList.add('active');
    }

    closeModal() {
        document.getElementById('partModalOverlay').classList.remove('active');
        this.editingPartId = null;
    }

    async savePart() {
        let id = document.getElementById('partId').value.trim();
        const label = document.getElementById('partLabel').value.trim();
        const type = document.getElementById('partType').value;
        const required = document.getElementById('partRequired').checked;
        const icon = document.getElementById('partIcon').value.trim() || '🏷️';

        if (!label) {
            alert('显示名称不能为空');
            return;
        }

        // 如果 ID 为空（新增情况），自动生成
        if (!id) {
            // 生成规则: part_ + timestamp + random suffix to ensure uniqueness
            id = `part_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
        } else {
            // 如果是编辑，验证 ID 格式（虽然是 disabled 的，但为了安全）
            if (!/^[a-zA-Z0-9_]+$/.test(id)) {
                alert('ID 只能包含字母、数字和下划线');
                return;
            }
        }

        // 保存选项配置（仅 select 类型，支持颜色）
        const options = type === 'select' ? this.getPartOptions() : [];

        this.parts[id] = {
            id, label, type, required, icon,
            placeholder: '', defaultValue: '',
            config: type === 'select' ? { options } : {}
        };

        await this.saveParts();
        this.closeModal();
        this.render();
        this.showToast('Part 已保存');
    }

    // 渲染选项列表
    renderPartOptions(options) {
        const container = document.getElementById('partOptionsList');
        if (!container) return;
        container.innerHTML = '';
        options.forEach(opt => {
            // 兼容旧数据（纯字符串）
            const label = typeof opt === 'string' ? opt : opt.label;
            const color = typeof opt === 'string' ? '#6c5ce7' : (opt.color || '#6c5ce7');
            this.addPartOption(label, color);
        });
    }

    // 添加选项行
    addPartOption(label = '', color = null) {
        const container = document.getElementById('partOptionsList');
        if (!container) return;

        // 如果没有指定颜色，随机分配一个
        if (!color) {
            const colors = [
                '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEEAD',
                '#D4A5A5', '#9B59B6', '#3498DB', '#E67E22', '#2ECC71'
            ];
            color = colors[container.children.length % colors.length];
        }

        const div = document.createElement('div');
        div.className = 'option-item';
        div.style.display = 'flex';
        div.style.alignItems = 'center';
        div.style.gap = '8px';
        div.style.marginBottom = '6px';
        div.innerHTML = `
            <input type="color" class="option-color" value="${color}" style="width: 32px; height: 32px; padding: 0; border: none; border-radius: 4px; background: transparent; cursor: pointer;">
            <input type="text" class="option-label form-input" value="${label}" placeholder="选项名称" style="flex: 1; margin: 0;">
            <button type="button" class="btn-icon delete-option-btn" style="color: #ff6b6b; font-size: 18px; padding: 4px;">×</button>
        `;

        // 绑定删除事件
        div.querySelector('.delete-option-btn').addEventListener('click', () => {
            div.remove();
        });

        container.appendChild(div);
    }

    // 获取选项数据
    getPartOptions() {
        const container = document.getElementById('partOptionsList');
        if (!container) return [];

        const options = [];
        container.querySelectorAll('.option-item').forEach(item => {
            const label = item.querySelector('.option-label').value.trim();
            const color = item.querySelector('.option-color').value;
            if (label) {
                options.push({ label, value: label, color });
            }
        });
        return options;
    }

    async deletePart(partId) {
        if (confirm(`确定要删除 Part "${this.parts[partId].label}" 吗？`)) {
            delete this.parts[partId];
            await this.saveParts();
            this.render();
            this.showToast('Part 已删除');
        }
    }

    render() {
        const list = document.getElementById('partsList');
        const empty = document.getElementById('partsEmptyState');

        if (!list) return;

        let partsArray = Object.values(this.parts);

        // 应用搜索过滤
        if (this.searchQuery) {
            partsArray = partsArray.filter(part =>
                part.label.toLowerCase().includes(this.searchQuery) ||
                part.id.toLowerCase().includes(this.searchQuery)
            );
        }

        // 应用类型过滤
        if (this.typeFilter) {
            partsArray = partsArray.filter(part => part.type === this.typeFilter);
        }

        if (partsArray.length === 0) {
            list.innerHTML = '';
            if (this.searchQuery || this.typeFilter) {
                list.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; padding: 40px; color: rgba(255,255,255,0.5);">未找到匹配的 Part</div>';
            } else {
                empty.style.display = 'block';
            }
        } else {
            empty.style.display = 'none';
            list.innerHTML = partsArray.map(part => this.renderPartCard(part)).join('');
            this.bindPartEvents();
        }
    }

    bindPartEvents() {
        document.querySelectorAll('.edit-part-btn').forEach(btn => {
            btn.addEventListener('click', () => this.openModal(btn.dataset.id));
        });
        document.querySelectorAll('.delete-part-btn').forEach(btn => {
            btn.addEventListener('click', () => this.deletePart(btn.dataset.id));
        });
    }

    renderPartCard(part) {
        const typeLabels = {
            'text': '文本', 'textarea': '文本域', 'date': '日期',
            'datetime': '日期时间', 'select': '下拉选择', 'multiselect': '多选',
            'number': '数字', 'url': 'URL'
        };
        const icon = part.icon || '🏷️';

        return `
            <div class="rule-card part-card">
                <div class="rule-header">
                    <div class="rule-info">
                        <div class="rule-name">
                            ${icon} ${part.label}
                            <span class="rule-status enabled">${typeLabels[part.type] || part.type}</span>
                        </div>
                        <div class="rule-url">ID: ${part.id} ${part.required ? '· 必填' : ''}</div>
                    </div>
                    <div class="rule-actions">
                        <button class="btn btn-secondary btn-sm edit-part-btn" data-id="${part.id}">编辑</button>
                        <button class="btn btn-danger btn-sm delete-part-btn" data-id="${part.id}">删除</button>
                    </div>
                </div>
            </div>
        `;
    }

    showToast(message) {
        const toast = document.getElementById('toast');
        toast.textContent = message;
        toast.className = 'toast';
        toast.classList.add('show');
        setTimeout(() => toast.classList.remove('show'), 2500);
    }
}

// =====================================
// 模块管理器
// =====================================
class ModulesManager {
    static ICON_OPTIONS = [
        '📥', '📅', '📝', '🐛', '🎯', '📊', '💡', '🔧', '📦', '🚀', '⭐', '🎨', '📱', '💻', '🌟', '🔔',
        '✅', '🕙', '📍', '📌', '📎', '🔍', '⚙️', '🛠️', '🏗️', '🧪', '🧬', '🛡️', '🔑', '🏷️', '💎', '📁',
        '📂', '📜', '📄', '🗓️', '📈', '📉', '🔥', '⚡', '🌈', '☀️', '🌙', '☁️', '🌊', '🌳', '🌻', '🎀'
    ];

    constructor() {
        this.modules = {};
        this.parts = {};
        this.editingModuleId = null;
        this.init();
    }

    async init() {
        try {
            await this.loadModules();
            await this.loadParts();
        } catch (error) {
            console.warn('ModulesManager: 加载数据失败，使用默认值:', error);
        }
        this.bindEvents();
        this.renderIconPicker();
        this.render();
    }

    renderIconPicker() {
        const grid = document.getElementById('moduleIconGrid');
        if (!grid) return;

        grid.innerHTML = '';
        ModulesManager.ICON_OPTIONS.forEach(icon => {
            const div = document.createElement('div');
            div.className = 'icon-option';
            div.style.cssText = 'padding: 8px; border: 2px solid transparent; border-radius: 6px; cursor: pointer; font-size: 20px; text-align: center; transition: all 0.2s;';
            div.textContent = icon;
            div.addEventListener('click', () => this.selectModuleIcon(icon));
            grid.appendChild(div);
        });
    }

    toggleIconPicker() {
        const picker = document.getElementById('moduleIconPicker');
        if (picker) {
            const isHidden = picker.style.display === 'none';
            picker.style.display = isHidden ? 'block' : 'none';
        }
    }

    selectModuleIcon(icon) {
        // 更新隐藏输入框
        document.getElementById('moduleIcon').value = icon;
        // 更新预览
        document.getElementById('moduleIconPreview').textContent = icon;
        // 关闭弹窗
        document.getElementById('moduleIconPicker').style.display = 'none';
        // 更新选中状态
        document.querySelectorAll('#moduleIconGrid .icon-option').forEach(el => {
            el.style.borderColor = el.textContent.trim() === icon ? '#667eea' : 'transparent';
            el.style.background = el.textContent.trim() === icon ? 'rgba(102, 126, 234, 0.2)' : 'transparent';
        });
    }

    async loadModules() {
        const result = await chrome.storage.local.get('modules');
        this.modules = result.modules || {};
    }

    async loadParts() {
        const result = await chrome.storage.local.get('parts');
        this.parts = result.parts || {};
    }

    async saveModules() {
        await chrome.storage.local.set({ modules: this.modules });
    }

    bindEvents() {
        // 新增按钮
        document.getElementById('addModuleBtn')?.addEventListener('click', () => this.openModal());

        // 模态框事件
        document.getElementById('moduleModalClose')?.addEventListener('click', () => this.closeModal());
        document.getElementById('moduleModalCancel')?.addEventListener('click', () => this.closeModal());
        document.getElementById('moduleModalSave')?.addEventListener('click', () => this.saveModule());
        document.getElementById('moduleModalOverlay')?.addEventListener('click', (e) => {
            if (e.target.id === 'moduleModalOverlay') this.closeModal();
        });

        // 图标选择器事件 (CSP 兼容)
        document.getElementById('moduleIconPreview')?.addEventListener('click', () => this.toggleIconPicker());

        // 提醒配置开关
        document.getElementById('moduleReminderEnabled')?.addEventListener('change', (e) => {
            const section = document.getElementById('reminderConfigSection');
            if (section) {
                section.style.display = e.target.checked ? 'block' : 'none';
            }
        });

        // 模板自动补全
        this.setupTemplateAutocomplete('moduleReminderTitleTemplate', 'titleTemplateAutocomplete');
        this.setupTemplateAutocomplete('moduleReminderBodyTemplate', 'bodyTemplateAutocomplete');

        // 快捷时间预设按钮
        document.querySelectorAll('.btn-preset').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const value = e.target.dataset.value;
                document.getElementById('moduleReminderAdvance').value = value;
            });
        });

        // 添加日期预设按钮
        document.getElementById('addPresetBtn')?.addEventListener('click', () => {
            this.addDatePresetItem();
        });

        // ESC 键关闭模态框
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                const overlay = document.getElementById('moduleModalOverlay');
                if (overlay && overlay.classList.contains('active')) {
                    this.closeModal();
                }
            }
        });
    }

    async openModal(moduleId = null) {
        // 重新加载 Parts 以获取最新数据
        this.parts = await ModularStorage.getParts();

        this.editingModuleId = moduleId;
        const title = document.getElementById('moduleModalTitle');

        if (moduleId && this.modules[moduleId]) {
            const module = this.modules[moduleId];
            title.textContent = '编辑模块';
            document.getElementById('moduleId').value = module.id;
            document.getElementById('moduleId').disabled = true;
            document.getElementById('moduleName').value = module.name;
            document.getElementById('moduleIcon').value = module.icon;
            document.getElementById('moduleIconPreview').textContent = module.icon;
            document.getElementById('moduleColor').value = module.color;
            document.getElementById('moduleEditColumns').value = module.editLayout?.columns || 2;
            document.getElementById('moduleCardColumns').value = module.cardLayout?.columns || 2;
            document.getElementById('moduleEnabled').checked = module.enabled !== false;
            document.getElementById('moduleShowCheckbox').checked = module.showCheckbox === true;
            // 模块关联 Parts
            this.renderModulePartsMultiSelect(module.parts || []);
            // 编辑页面和卡片页面可以有不同的 Parts 顺序（但基于统一选择的 Parts）
            this.renderEditPartsSelector(module.editParts || module.parts || [], module.partConfig || {});
            this.renderCardPartsSelector(module.cardParts || module.parts || [], module.partConfig || {});
            // 加载提醒配置
            this.loadReminderConfig(module);
        } else {
            title.textContent = '新增模块';
            document.getElementById('moduleId').value = '';
            document.getElementById('moduleId').disabled = false;
            document.getElementById('moduleName').value = '';
            document.getElementById('moduleIcon').value = '📦';
            document.getElementById('moduleIconPreview').textContent = '📦';
            document.getElementById('moduleColor').value = '#6c5ce7';
            document.getElementById('moduleEditColumns').value = '2';
            document.getElementById('moduleCardColumns').value = '2';
            document.getElementById('moduleEnabled').checked = true;
            document.getElementById('moduleShowCheckbox').checked = false;
            this.renderModulePartsMultiSelect([]);
            this.renderEditPartsSelector([], {});
            this.renderCardPartsSelector([], {});
            // 重置提醒配置
            this.loadReminderConfig(null);
        }

        document.getElementById('moduleModalOverlay').classList.add('active');
    }

    // 渲染模块关联 Parts 多选列表
    renderModulePartsMultiSelect(selectedParts = []) {
        const container = document.getElementById('modulePartsMultiSelect');
        const partsArray = Object.values(this.parts);

        if (partsArray.length === 0) {
            container.innerHTML = '<p style="color: rgba(255,255,255,0.5); font-size: 12px; margin: 0;">还没有可用的 Parts</p>';
            return;
        }

        // 已选 Parts 排在前面
        const sortedParts = [
            ...partsArray.filter(p => selectedParts.includes(p.id)),
            ...partsArray.filter(p => !selectedParts.includes(p.id))
        ];

        container.innerHTML = sortedParts.map(part => {
            const isSelected = selectedParts.includes(part.id);
            // 已选：紫色背景 + 亮边框，未选：灰暗背景 + 暗边框
            const bg = isSelected ? 'rgba(108, 92, 231, 0.5)' : 'rgba(50, 50, 60, 0.5)';
            const border = isSelected ? 'rgba(108, 92, 231, 0.9)' : 'rgba(80, 80, 100, 0.5)';
            const textColor = isSelected ? 'white' : 'rgba(255,255,255,0.5)';
            return `
            <label style="display: flex; align-items: center; gap: 4px; padding: 5px 12px; background: ${bg}; border: 1px solid ${border}; border-radius: 16px; cursor: pointer; font-size: 12px; color: ${textColor}; transition: all 0.2s;">
                <input type="checkbox" class="module-part-cb" data-part-id="${part.id}" ${isSelected ? 'checked' : ''} style="display: none;">
                ${part.icon || ''} ${part.label}
            </label>
            `;
        }).join('');

        this.bindModulePartsMultiSelectEvents();
    }

    // 绑定模块 Parts 多选事件
    bindModulePartsMultiSelectEvents() {
        document.querySelectorAll('#modulePartsMultiSelect label').forEach(label => {
            label.addEventListener('click', (e) => {
                e.preventDefault();
                const cb = label.querySelector('input[type="checkbox"]');
                cb.checked = !cb.checked;
                // 更新样式
                label.style.background = cb.checked ? 'rgba(108, 92, 231, 0.3)' : 'rgba(255,255,255,0.05)';
                label.style.borderColor = cb.checked ? 'rgba(108, 92, 231, 0.6)' : 'rgba(255,255,255,0.1)';
                // 重新渲染编辑和卡片配置
                this.refreshLayoutSelectors();
            });
        });
    }

    // 获取选中的模块 Parts
    getSelectedModuleParts() {
        const parts = [];
        document.querySelectorAll('#modulePartsMultiSelect .module-part-cb:checked').forEach(cb => {
            parts.push(cb.dataset.partId);
        });
        return parts;
    }

    // 刷新编辑和卡片配置列表（基于统一选择的 Parts）
    refreshLayoutSelectors() {
        const selectedParts = this.getSelectedModuleParts();
        // 保留现有的编辑/卡片配置中的项（如果还在选中列表中）
        const currentEditParts = this.getEditParts().filter(id => id.startsWith('__spacer__') || selectedParts.includes(id));
        const currentCardParts = this.getCardParts().filter(id => id.startsWith('__spacer__') || selectedParts.includes(id));
        // 添加新选中但不在配置中的 Parts
        const editPartsToRender = [...currentEditParts, ...selectedParts.filter(id => !currentEditParts.includes(id))];
        const cardPartsToRender = [...currentCardParts, ...selectedParts.filter(id => !currentCardParts.includes(id))];

        this.renderEditPartsSelector(editPartsToRender, this.getPartConfig());
        this.renderCardPartsSelector(cardPartsToRender, this.getPartConfig());
    }

    renderEditPartsSelector(selectedParts = [], partConfig = {}) {
        const container = document.getElementById('moduleEditPartsSelector');

        // 只显示统一选择的 Parts（包括占位符）
        if (selectedParts.length === 0) {
            container.innerHTML = '<p style="color: rgba(255,255,255,0.5); text-align: center; padding: 12px; font-size: 11px;">请先在上方选择模块关联的 Parts</p>';
            return;
        }

        let html = '';
        selectedParts.forEach((partId) => {
            if (partId.startsWith('__spacer__')) {
                // 渲染占位符项
                const spacerWidth = partConfig[partId]?.editWidth || 1;
                html += `
                <div class="edit-part-item edit-spacer-item" draggable="true" data-part-id="${partId}" style="display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 4px; margin-bottom: 3px; background: rgba(108, 92, 231, 0.1); border: 1px dashed rgba(108, 92, 231, 0.5); cursor: move;">
                    <span style="color: rgba(255,255,255,0.3); font-size: 11px;">☰</span>
                    <span style="flex: 1; color: rgba(255,255,255,0.5); font-size: 11px; font-style: italic;">⬜ 占位符</span>
                    <select class="edit-part-width" data-part-id="${partId}" style="width: 42px; padding: 1px 2px; font-size: 10px; background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.2); border-radius: 3px; color: white;">
                        <option value="1" ${spacerWidth == 1 ? 'selected' : ''}>1</option>
                        <option value="2" ${spacerWidth == 2 ? 'selected' : ''}>2</option>
                        <option value="3" ${spacerWidth == 3 ? 'selected' : ''}>3</option>
                        <option value="4" ${spacerWidth == 4 ? 'selected' : ''}>4</option>
                    </select>
                    <button type="button" class="delete-spacer-btn" data-spacer-id="${partId}" style="background: rgba(255,100,100,0.2); border: none; border-radius: 3px; color: #ff6b6b; padding: 2px 6px; cursor: pointer; font-size: 10px;">×</button>
                </div>`;
            } else {
                // 渲染普通 Part 项
                const part = this.parts[partId];
                if (!part) return;
                const defaultWidth = (part.type === 'textarea') ? 2 : 1;
                const editWidth = partConfig[partId]?.editWidth || defaultWidth;
                html += `
                <div class="edit-part-item" draggable="true" data-part-id="${partId}" style="display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 4px; margin-bottom: 3px; background: rgba(255,255,255,0.03); cursor: move;">
                    <span style="color: rgba(255,255,255,0.3); font-size: 11px;">☰</span>
                    <span style="flex: 1; color: white; font-size: 12px;">${part.icon || ''} ${part.label}</span>
                    <select class="edit-part-width" data-part-id="${partId}" style="width: 42px; padding: 1px 2px; font-size: 10px; background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.2); border-radius: 3px; color: white;">
                        <option value="1" ${editWidth == 1 ? 'selected' : ''}>1</option>
                        <option value="2" ${editWidth == 2 ? 'selected' : ''}>2</option>
                        <option value="3" ${editWidth == 3 ? 'selected' : ''}>3</option>
                        <option value="4" ${editWidth == 4 ? 'selected' : ''}>4</option>
                    </select>
                    <button type="button" class="insert-spacer-btn" data-after-id="${partId}" style="background: rgba(108, 92, 231, 0.2); border: none; border-radius: 3px; color: rgba(255,255,255,0.6); padding: 2px 6px; cursor: pointer; font-size: 10px;" title="在此后插入占位符">+</button>
                </div>`;
            }
        });

        container.innerHTML = html;

        this.bindEditPartsDrag();
        this.bindEditPartsPreviewEvents();
        this.bindEditSpacerEvents();
        this.updateEditLayoutPreview();
    }

    // 绑定占位符事件（插入和删除）
    bindEditSpacerEvents() {
        // 插入占位符按钮
        document.querySelectorAll('#moduleEditPartsSelector .insert-spacer-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const afterId = btn.dataset.afterId;
                this.insertEditSpacer(afterId);
            });
        });
        // 删除占位符按钮
        document.querySelectorAll('#moduleEditPartsSelector .delete-spacer-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const spacerId = btn.dataset.spacerId;
                this.deleteEditSpacer(spacerId);
            });
        });
    }

    // 插入占位符
    insertEditSpacer(afterPartId) {
        const spacerId = `__spacer__${Date.now()}`;
        const container = document.getElementById('moduleEditPartsSelector');
        const afterItem = container.querySelector(`[data-part-id="${afterPartId}"]`);

        if (afterItem) {
            const spacerHtml = `
            <div class="edit-part-item edit-spacer-item" draggable="true" data-part-id="${spacerId}" style="display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 4px; margin-bottom: 3px; background: rgba(108, 92, 231, 0.1); border: 1px dashed rgba(108, 92, 231, 0.5); cursor: move;">
                <span style="color: rgba(255,255,255,0.3); font-size: 11px;">☰</span>
                <span style="flex: 1; color: rgba(255,255,255,0.5); font-size: 11px; font-style: italic;">⬜ 占位符</span>
                <select class="edit-part-width" data-part-id="${spacerId}" style="width: 42px; padding: 1px 2px; font-size: 10px; background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.2); border-radius: 3px; color: white;">
                    <option value="1" selected>1</option>
                    <option value="2">2</option>
                    <option value="3">3</option>
                </select>
                <button type="button" class="delete-spacer-btn" data-spacer-id="${spacerId}" style="background: rgba(255,100,100,0.2); border: none; border-radius: 3px; color: #ff6b6b; padding: 2px 6px; cursor: pointer; font-size: 10px;">×</button>
            </div>`;
            afterItem.insertAdjacentHTML('afterend', spacerHtml);

            // 重新绑定事件
            this.bindEditPartsDrag();
            this.bindEditPartsPreviewEvents();
            this.bindEditSpacerEvents();
            this.updateEditLayoutPreview();
        }
    }

    // 删除占位符
    deleteEditSpacer(spacerId) {
        const item = document.querySelector(`#moduleEditPartsSelector [data-part-id="${spacerId}"]`);
        if (item) {
            item.remove();
            this.updateEditLayoutPreview();
        }
    }

    renderCardPartsSelector(selectedParts = [], partConfig = {}) {
        const container = document.getElementById('moduleCardPartsSelector');

        // 只显示统一选择的 Parts（包括占位符）
        if (selectedParts.length === 0) {
            container.innerHTML = '<p style="color: rgba(255,255,255,0.5); text-align: center; padding: 12px; font-size: 11px;">请先在上方选择模块关联的 Parts</p>';
            return;
        }

        let html = '';
        selectedParts.forEach((partId) => {
            if (partId.startsWith('__spacer__')) {
                // 渲染占位符项
                const spacerWidth = partConfig[partId]?.cardWidth || 1;
                html += `
                <div class="card-part-item card-spacer-item" draggable="true" data-part-id="${partId}" style="display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 4px; margin-bottom: 3px; background: rgba(108, 92, 231, 0.1); border: 1px dashed rgba(108, 92, 231, 0.5); cursor: move;">
                    <span style="color: rgba(255,255,255,0.3); font-size: 11px;">☰</span>
                    <span style="flex: 1; color: rgba(255,255,255,0.5); font-size: 11px; font-style: italic;">⬜ 占位符</span>
                    <select class="card-part-width" data-part-id="${partId}" style="width: 42px; padding: 1px 2px; font-size: 10px; background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.2); border-radius: 3px; color: white;">
                        <option value="1" ${spacerWidth == 1 ? 'selected' : ''}>1</option>
                        <option value="2" ${spacerWidth == 2 ? 'selected' : ''}>2</option>
                        <option value="3" ${spacerWidth == 3 ? 'selected' : ''}>3</option>
                        <option value="4" ${spacerWidth == 4 ? 'selected' : ''}>4</option>
                    </select>
                    <button type="button" class="delete-card-spacer-btn" data-spacer-id="${partId}" style="background: rgba(255,100,100,0.2); border: none; border-radius: 3px; color: #ff6b6b; padding: 2px 6px; cursor: pointer; font-size: 10px;">×</button>
                </div>`;
            } else {
                // 渲染普通 Part 项
                const part = this.parts[partId];
                if (!part) return;
                const cardWidth = partConfig[partId]?.cardWidth || 1;
                html += `
                <div class="card-part-item" draggable="true" data-part-id="${partId}" style="display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 4px; margin-bottom: 3px; background: rgba(255,255,255,0.03); cursor: move;">
                    <span style="color: rgba(255,255,255,0.3); font-size: 11px;">☰</span>
                    <span style="flex: 1; color: white; font-size: 12px;">${part.icon || ''} ${part.label}</span>
                    <select class="card-part-width" data-part-id="${partId}" style="width: 42px; padding: 1px 2px; font-size: 10px; background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.2); border-radius: 3px; color: white;">
                        <option value="1" ${cardWidth == 1 ? 'selected' : ''}>1</option>
                        <option value="2" ${cardWidth == 2 ? 'selected' : ''}>2</option>
                        <option value="3" ${cardWidth == 3 ? 'selected' : ''}>3</option>
                        <option value="4" ${cardWidth == 4 ? 'selected' : ''}>4</option>
                    </select>
                    <button type="button" class="insert-card-spacer-btn" data-after-id="${partId}" style="background: rgba(108, 92, 231, 0.2); border: none; border-radius: 3px; color: rgba(255,255,255,0.6); padding: 2px 6px; cursor: pointer; font-size: 10px;" title="在此后插入占位符">+</button>
                </div>`;
            }
        });

        container.innerHTML = html;

        this.bindCardPartsDrag();
        this.bindCardPartsPreviewEvents();
        this.bindCardSpacerEvents();
        this.updateCardLayoutPreview();
    }

    // 绑定卡片占位符事件（插入和删除）
    bindCardSpacerEvents() {
        // 插入占位符按钮
        document.querySelectorAll('#moduleCardPartsSelector .insert-card-spacer-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const afterId = btn.dataset.afterId;
                this.insertCardSpacer(afterId);
            });
        });
        // 删除占位符按钮
        document.querySelectorAll('#moduleCardPartsSelector .delete-card-spacer-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const spacerId = btn.dataset.spacerId;
                this.deleteCardSpacer(spacerId);
            });
        });
    }

    // 插入卡片占位符
    insertCardSpacer(afterPartId) {
        const spacerId = `__spacer__card_${Date.now()}`;
        const container = document.getElementById('moduleCardPartsSelector');
        const afterItem = container.querySelector(`[data-part-id="${afterPartId}"]`);

        if (afterItem) {
            const spacerHtml = `
            <div class="card-part-item card-spacer-item" draggable="true" data-part-id="${spacerId}" style="display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 4px; margin-bottom: 3px; background: rgba(108, 92, 231, 0.1); border: 1px dashed rgba(108, 92, 231, 0.5); cursor: move;">
                <span style="color: rgba(255,255,255,0.3); font-size: 11px;">☰</span>
                <span style="flex: 1; color: rgba(255,255,255,0.5); font-size: 11px; font-style: italic;">⬜ 占位符</span>
                <select class="card-part-width" data-part-id="${spacerId}" style="width: 42px; padding: 1px 2px; font-size: 10px; background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.2); border-radius: 3px; color: white;">
                    <option value="1" selected>1</option>
                    <option value="2">2</option>
                    <option value="3">3</option>
                </select>
                <button type="button" class="delete-card-spacer-btn" data-spacer-id="${spacerId}" style="background: rgba(255,100,100,0.2); border: none; border-radius: 3px; color: #ff6b6b; padding: 2px 6px; cursor: pointer; font-size: 10px;">×</button>
            </div>`;
            afterItem.insertAdjacentHTML('afterend', spacerHtml);

            // 重新绑定事件
            this.bindCardPartsDrag();
            this.bindCardPartsPreviewEvents();
            this.bindCardSpacerEvents();
            this.updateCardLayoutPreview();
        }
    }

    // 删除卡片占位符
    deleteCardSpacer(spacerId) {
        const item = document.querySelector(`#moduleCardPartsSelector [data-part-id="${spacerId}"]`);
        if (item) {
            item.remove();
            this.updateCardLayoutPreview();
        }
    }

    bindEditPartsDrag() {
        const container = document.getElementById('moduleEditPartsSelector');
        let draggedElement = null;

        container.querySelectorAll('.edit-part-item').forEach(item => {
            item.addEventListener('dragstart', () => { draggedElement = item; item.style.opacity = '0.5'; });
            item.addEventListener('dragend', () => { item.style.opacity = '1'; draggedElement = null; this.updateEditLayoutPreview(); });
            item.addEventListener('dragover', (e) => e.preventDefault());
            item.addEventListener('dragenter', (e) => {
                e.preventDefault();
                if (draggedElement && draggedElement !== item) {
                    const rect = item.getBoundingClientRect();
                    const midY = rect.top + rect.height / 2;
                    if (e.clientY < midY) {
                        container.insertBefore(draggedElement, item);
                    } else {
                        container.insertBefore(draggedElement, item.nextSibling);
                    }
                    this.updateEditLayoutPreview(); // 实时更新预览
                }
            });
        });
    }

    bindCardPartsDrag() {
        const container = document.getElementById('moduleCardPartsSelector');
        let draggedElement = null;

        container.querySelectorAll('.card-part-item').forEach(item => {
            item.addEventListener('dragstart', () => { draggedElement = item; item.style.opacity = '0.5'; });
            item.addEventListener('dragend', () => { item.style.opacity = '1'; draggedElement = null; this.updateCardLayoutPreview(); });
            item.addEventListener('dragover', (e) => e.preventDefault());
            item.addEventListener('dragenter', (e) => {
                e.preventDefault();
                if (draggedElement && draggedElement !== item) {
                    const rect = item.getBoundingClientRect();
                    const midY = rect.top + rect.height / 2;
                    if (e.clientY < midY) {
                        container.insertBefore(draggedElement, item);
                    } else {
                        container.insertBefore(draggedElement, item.nextSibling);
                    }
                    this.updateCardLayoutPreview(); // 实时更新预览
                }
            });
        });
    }

    // 绑定编辑 Parts 预览事件
    bindEditPartsPreviewEvents() {
        const container = document.getElementById('moduleEditPartsSelector');
        container.querySelectorAll('.edit-part-cb, .edit-part-width').forEach(el => {
            el.addEventListener('change', () => this.updateEditLayoutPreview());
        });
        document.getElementById('moduleEditColumns').addEventListener('change', () => this.updateEditLayoutPreview());
    }

    // 绑定卡片 Parts 预览事件
    bindCardPartsPreviewEvents() {
        const container = document.getElementById('moduleCardPartsSelector');
        container.querySelectorAll('.card-part-cb, .card-part-width').forEach(el => {
            el.addEventListener('change', () => this.updateCardLayoutPreview());
        });
        document.getElementById('moduleCardColumns').addEventListener('change', () => this.updateCardLayoutPreview());
    }

    // 更新编辑布局预览
    updateEditLayoutPreview() {
        const preview = document.getElementById('editLayoutPreview');
        const columns = parseInt(document.getElementById('moduleEditColumns').value) || 2;

        const items = [];
        document.querySelectorAll('#moduleEditPartsSelector .edit-part-item').forEach(item => {
            const partId = item.dataset.partId;
            const sel = item.querySelector('.edit-part-width');
            const width = Math.min(parseInt(sel?.value) || 1, columns);

            // 占位符直接加入
            if (partId.startsWith('__spacer__')) {
                items.push({ type: 'spacer', label: '占位', icon: '⬜', width });
                return;
            }

            // 普通 Part 直接加入（不需要勾选）
            const part = this.parts[partId];
            if (part) {
                items.push({ type: 'part', label: part.label || partId, icon: part.icon || '', width });
            }
        });

        if (items.length === 0) {
            preview.innerHTML = '<p style="color: rgba(255,255,255,0.4); font-size: 11px; text-align: center; margin: 0;">请先在上方选择模块关联的 Parts</p>';
            return;
        }

        preview.innerHTML = `
            <div style="display: grid; grid-template-columns: repeat(${columns}, 1fr); gap: 6px;">
                ${items.map(item => {
            if (item.type === 'spacer') {
                return `<div style="grid-column: span ${item.width}; padding: 6px 8px; background: rgba(108, 92, 231, 0.1); border: 1px dashed rgba(108, 92, 231, 0.4); border-radius: 4px; font-size: 10px; color: rgba(255,255,255,0.4); text-align: center; font-style: italic;">占位</div>`;
            }
            return `<div style="grid-column: span ${item.width}; padding: 6px 8px; background: rgba(108, 92, 231, 0.25); border: 1px solid rgba(108, 92, 231, 0.5); border-radius: 4px; font-size: 11px; color: rgba(255,255,255,0.8); text-align: center;">${item.icon} ${item.label}</div>`;
        }).join('')}
            </div>
        `;
    }

    // 更新卡片布局预览
    updateCardLayoutPreview() {
        const preview = document.getElementById('cardLayoutPreview');
        const columns = parseInt(document.getElementById('moduleCardColumns').value) || 2;

        const items = [];
        document.querySelectorAll('#moduleCardPartsSelector .card-part-item').forEach(item => {
            const partId = item.dataset.partId;
            const sel = item.querySelector('.card-part-width');
            const width = Math.min(parseInt(sel?.value) || 1, columns);

            // 占位符直接加入
            if (partId.startsWith('__spacer__')) {
                items.push({ type: 'spacer', label: '占位', icon: '⬜', width });
                return;
            }

            // 普通 Part 直接加入（不需要勾选）
            const part = this.parts[partId];
            if (part) {
                items.push({ type: 'part', label: part.label || partId, icon: part.icon || '', width });
            }
        });

        if (items.length === 0) {
            preview.innerHTML = '<p style="color: rgba(255,255,255,0.4); font-size: 11px; text-align: center; margin: 0;">请先在上方选择模块关联的 Parts</p>';
            return;
        }

        // 所有 Parts 都使用 grid 布局，包括第一个（标题）
        preview.innerHTML = `
            <div style="background: rgba(26, 26, 46, 0.8); padding: 10px; border-radius: 6px; border: 1px solid rgba(108, 92, 231, 0.3);">
                <div style="display: grid; grid-template-columns: repeat(${columns}, 1fr); gap: 4px;">
                    ${items.map((item, index) => {
            if (item.type === 'spacer') {
                return `<div style="grid-column: span ${item.width}; padding: 4px 6px; background: rgba(108, 92, 231, 0.1); border: 1px dashed rgba(108, 92, 231, 0.4); border-radius: 3px; font-size: 10px; color: rgba(255,255,255,0.4); text-align: center; font-style: italic;">占位</div>`;
            }
            // 第一个 Part 用不同的样式表示它是标题
            const bgColor = index === 0 ? 'rgba(108, 92, 231, 0.3)' : 'rgba(108, 92, 231, 0.2)';
            const label = index === 0 ? `${item.icon} ${item.label} (标题)` : `${item.icon} ${item.label}`;
            return `<div style="grid-column: span ${item.width}; padding: 4px 6px; background: ${bgColor}; border: 1px solid rgba(108, 92, 231, 0.4); border-radius: 3px; font-size: 10px; color: rgba(255,255,255,0.7); text-align: center;">${label}</div>`;
        }).join('')}
                </div>
            </div>
        `;
    }

    getEditParts() {
        const parts = [];
        document.querySelectorAll('#moduleEditPartsSelector .edit-part-item').forEach(item => {
            parts.push(item.dataset.partId);
        });
        return parts;
    }

    getCardParts() {
        const parts = [];
        document.querySelectorAll('#moduleCardPartsSelector .card-part-item').forEach(item => {
            parts.push(item.dataset.partId);
        });
        return parts;
    }

    getPartConfig() {
        const config = {};
        // 收集 editWidth
        document.querySelectorAll('#moduleEditPartsSelector .edit-part-width').forEach(sel => {
            const partId = sel.dataset.partId;
            if (!config[partId]) config[partId] = {};
            config[partId].editWidth = parseInt(sel.value) || 1;
        });
        // 收集 cardWidth
        document.querySelectorAll('#moduleCardPartsSelector .card-part-width').forEach(sel => {
            const partId = sel.dataset.partId;
            if (!config[partId]) config[partId] = {};
            config[partId].cardWidth = parseInt(sel.value) || 1;
        });
        return config;
    }

    bindDragEvents() {
        const container = document.getElementById('modulePartsSelector');
        let draggedElement = null;

        container.querySelectorAll('.part-item').forEach(item => {
            item.addEventListener('dragstart', (e) => {
                draggedElement = item;
                item.style.opacity = '0.5';
            });

            item.addEventListener('dragend', (e) => {
                item.style.opacity = '1';
                draggedElement = null;
                this.updateLayoutPreview();
            });

            item.addEventListener('dragover', (e) => {
                e.preventDefault();
                if (draggedElement && draggedElement !== item) {
                    const rect = item.getBoundingClientRect();
                    const midpoint = rect.top + rect.height / 2;
                    if (e.clientY < midpoint) {
                        container.insertBefore(draggedElement, item);
                    } else {
                        container.insertBefore(draggedElement, item.nextSibling);
                    }
                }
            });
        });
    }

    updateLayoutPreview() {
        const preview = document.getElementById('layoutPreview');
        const layoutType = document.getElementById('moduleLayoutType')?.value || 'vertical';
        const selectedParts = this.getSelectedPartsInOrder();

        if (selectedParts.length === 0) {
            preview.innerHTML = '<p style="color: rgba(255,255,255,0.5); text-align: center;">选择字段后将显示布局预览</p>';
            return;
        }

        let gridStyle = '';
        if (layoutType === 'vertical') {
            gridStyle = 'display: flex; flex-direction: column; gap: 8px;';
        } else if (layoutType === 'horizontal') {
            gridStyle = 'display: flex; flex-direction: row; gap: 8px; flex-wrap: wrap;';
        } else if (layoutType === 'grid') {
            gridStyle = 'display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px;';
        }

        preview.innerHTML = `
            <div style="${gridStyle}">
                ${selectedParts.map(partId => {
            const part = this.parts[partId];
            return `<div style="padding: 8px; background: rgba(102, 126, 234, 0.1); border: 1px solid rgba(102, 126, 234, 0.3); border-radius: 4px; font-size: 12px; color: white;">
                        ${part.label}
                    </div>`;
        }).join('')}
            </div>
        `;
    }

    getSelectedPartsInOrder() {
        const selected = [];
        document.querySelectorAll('#modulePartsSelector .part-item').forEach(item => {
            const checkbox = item.querySelector('input[type="checkbox"]');
            if (checkbox && checkbox.checked) {
                selected.push(item.dataset.partId);
            }
        });
        return selected;
    }

    closeModal() {
        document.getElementById('moduleModalOverlay').classList.remove('active');
    }

    async saveModule() {
        const id = document.getElementById('moduleId').value.trim();
        const name = document.getElementById('moduleName').value.trim();
        const icon = document.getElementById('moduleIcon').value.trim() || '📦';
        const color = document.getElementById('moduleColor').value;
        const editColumns = parseInt(document.getElementById('moduleEditColumns').value) || 2;
        const cardColumns = parseInt(document.getElementById('moduleCardColumns').value) || 2;
        const enabled = document.getElementById('moduleEnabled').checked;
        const showCheckbox = document.getElementById('moduleShowCheckbox').checked;

        if (!id || !name) {
            alert('模块 ID 和名称不能为空');
            return;
        }

        if (!/^[a-zA-Z0-9_]+$/.test(id)) {
            alert('ID 只能包含字母、数字和下划线');
            return;
        }

        // 获取统一选择的 Parts 和布局顺序
        const parts = this.getSelectedModuleParts();  // 统一选择的 Parts
        const editParts = this.getEditParts();         // 编辑页面布局顺序（可含占位符）
        const cardParts = this.getCardParts();         // 卡片页面布局顺序（可含占位符）
        const partConfig = this.getPartConfig();

        // 获取提醒配置
        const reminderConfig = this.getReminderConfig();

        this.modules[id] = {
            id, name, icon, color, enabled, showCheckbox,
            parts,       // 统一选择的 Parts
            editParts,   // 编辑页面布局
            cardParts,   // 卡片页面布局
            partConfig,
            editLayout: { columns: editColumns },
            cardLayout: { columns: cardColumns },
            reminderConfig,  // 提醒配置
            displayOptions: { floatingBall: true, contextMenu: true, tabOrder: 99 }
        };

        await this.saveModules();
        this.closeModal();
        this.render();
        this.showToast('模块已保存');
    }

    // 加载提醒配置到UI
    loadReminderConfig(module) {
        const enabled = module?.reminderConfig?.enabled || false;
        const config = module?.reminderConfig || {};

        // 设置启用状态
        document.getElementById('moduleReminderEnabled').checked = enabled;

        // 显示/隐藏配置区域
        const section = document.getElementById('reminderConfigSection');
        if (section) {
            section.style.display = enabled ? 'block' : 'none';
        }

        // 填充时间字段下拉框
        this.populateReminderFieldOptions(module?.parts || []);

        // 设置配置值
        document.getElementById('moduleReminderField').value = config.triggerField || '';
        document.getElementById('moduleReminderAdvance').value = config.advanceTime || 30;
        document.getElementById('moduleReminderRepeat').value = config.repeatInterval || 0;
        document.getElementById('moduleReminderOnlyIncomplete').checked = config.onlyIncomplete !== false;
        document.getElementById('moduleReminderTitleTemplate').value = config.notificationTemplate?.title || '{title}';
        document.getElementById('moduleReminderBodyTemplate').value = config.notificationTemplate?.body || '截止时间：{targetDate}';
    }

    // 填充时间字段选项
    populateReminderFieldOptions(partIds) {
        const select = document.getElementById('moduleReminderField');
        if (!select) return;

        // 清空现有选项（保留第一个默认选项）
        select.innerHTML = '<option value="" style="background: #24243e; color: white;">-- 选择时间字段 --</option>';

        // 添加时间类型的 Part
        partIds.forEach(partId => {
            const part = this.parts[partId];
            if (part && (part.type === 'date' || part.type === 'datetime')) {
                const option = document.createElement('option');
                option.value = partId;
                option.textContent = `${part.icon || ''} ${part.label}`;
                option.style.background = '#24243e';
                option.style.color = 'white';
                select.appendChild(option);
            }
        });
    }

    // 获取提醒配置
    getReminderConfig() {
        const enabled = document.getElementById('moduleReminderEnabled').checked;

        if (!enabled) {
            return { enabled: false };
        }

        return {
            enabled: true,
            triggerField: document.getElementById('moduleReminderField').value,
            advanceTime: parseInt(document.getElementById('moduleReminderAdvance').value) || 30,
            repeatInterval: parseInt(document.getElementById('moduleReminderRepeat').value) || 0,
            onlyIncomplete: document.getElementById('moduleReminderOnlyIncomplete').checked,
            notificationTemplate: {
                title: document.getElementById('moduleReminderTitleTemplate').value || '{title}',
                body: document.getElementById('moduleReminderBodyTemplate').value || '截止时间：{targetDate}'
            }
        };
    }

    // 设置模板自动补全
    setupTemplateAutocomplete(inputId, dropdownId) {
        const input = document.getElementById(inputId);
        const dropdown = document.getElementById(dropdownId);
        if (!input || !dropdown) return;

        let selectedIndex = -1;

        // 监听输入
        input.addEventListener('input', (e) => {
            const value = e.target.value;
            const cursorPos = e.target.selectionStart;

            // 检查光标前是否有 @
            const textBeforeCursor = value.substring(0, cursorPos);
            const atIndex = textBeforeCursor.lastIndexOf('@');

            if (atIndex !== -1) {
                const searchText = textBeforeCursor.substring(atIndex + 1);
                this.showPartAutocomplete(dropdown, searchText, (partId, partLabel) => {
                    // 替换 @ 和搜索文本为 {partId}
                    const before = value.substring(0, atIndex);
                    const after = value.substring(cursorPos);
                    input.value = before + `{${partId}}` + after;
                    dropdown.style.display = 'none';
                    selectedIndex = -1;

                    // 设置光标位置
                    const newCursorPos = atIndex + partId.length + 2;
                    input.setSelectionRange(newCursorPos, newCursorPos);
                    input.focus();
                });
            } else {
                dropdown.style.display = 'none';
                selectedIndex = -1;
            }
        });

        // 键盘导航
        input.addEventListener('keydown', (e) => {
            if (dropdown.style.display === 'none') return;

            const items = dropdown.querySelectorAll('.template-autocomplete-item');
            if (items.length === 0) return;

            if (e.key === 'ArrowDown') {
                e.preventDefault();
                selectedIndex = (selectedIndex + 1) % items.length;
                this.updateAutocompleteSelection(items, selectedIndex);
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                selectedIndex = selectedIndex <= 0 ? items.length - 1 : selectedIndex - 1;
                this.updateAutocompleteSelection(items, selectedIndex);
            } else if (e.key === 'Enter' && selectedIndex >= 0) {
                e.preventDefault();
                items[selectedIndex].click();
            } else if (e.key === 'Escape') {
                dropdown.style.display = 'none';
                selectedIndex = -1;
            }
        });

        // 点击外部关闭
        document.addEventListener('click', (e) => {
            if (!input.contains(e.target) && !dropdown.contains(e.target)) {
                dropdown.style.display = 'none';
                selectedIndex = -1;
            }
        });
    }

    // 显示 Part 自动补全列表
    showPartAutocomplete(dropdown, searchText, onSelect) {
        const parts = this.getSelectedModuleParts();
        const filteredParts = parts
            .map(partId => this.parts[partId])
            .filter(part => {
                if (!part) return false;
                const search = searchText.toLowerCase();
                return part.label.toLowerCase().includes(search) ||
                    part.id.toLowerCase().includes(search);
            });

        if (filteredParts.length === 0) {
            dropdown.style.display = 'none';
            return;
        }

        dropdown.innerHTML = filteredParts.map(part => `
            <div class="template-autocomplete-item" data-part-id="${part.id}">
                <span class="part-icon">${part.icon || '📝'}</span>
                <span class="part-label">${part.label}</span>
                <span class="part-id">{${part.id}}</span>
            </div>
        `).join('');

        dropdown.style.display = 'block';

        // 绑定点击事件
        dropdown.querySelectorAll('.template-autocomplete-item').forEach(item => {
            item.addEventListener('click', () => {
                const partId = item.dataset.partId;
                const partLabel = item.querySelector('.part-label').textContent;
                onSelect(partId, partLabel);
            });
        });
    }

    // 更新自动补全选中状态
    updateAutocompleteSelection(items, selectedIndex) {
        items.forEach((item, index) => {
            if (index === selectedIndex) {
                item.classList.add('active');
                item.scrollIntoView({ block: 'nearest' });
            } else {
                item.classList.remove('active');
            }
        });
    }

    // 添加新的日期预设项
    addDatePresetItem(preset = { label: '', type: 'relative', minutes: 10 }) {
        const container = document.getElementById('datePresetsContainer');
        if (!container) return;

        const item = document.createElement('div');
        item.className = 'date-preset-item';
        item.style.display = 'flex';
        item.style.gap = '8px';
        item.style.alignItems = 'center';

        // 兼容旧数据
        if (!preset.type) {
            preset.type = 'relative';
            if (preset.minutes === undefined) preset.minutes = 10;
        }

        item.innerHTML = `
            <input type="text" class="form-input preset-label" placeholder="标签" value="${preset.label || ''}" style="width: 120px;">
            
            <select class="form-input preset-type" style="width: 80px;">
                <option value="relative" ${preset.type === 'relative' ? 'selected' : ''}>相对</option>
                <option value="absolute" ${preset.type === 'absolute' ? 'selected' : ''}>绝对</option>
            </select>

            <!-- 相对时间配置 -->
            <div class="preset-config-relative" style="display: ${preset.type === 'relative' ? 'flex' : 'none'}; align-items: center; gap: 4px; flex: 1;">
                <input type="number" class="form-input preset-minutes" placeholder="分钟" value="${preset.minutes || 0}" style="width: 60px;">
                <span style="font-size: 11px; color: rgba(255,255,255,0.5);">分后</span>
            </div>

            <!-- 绝对时间配置 -->
            <div class="preset-config-absolute" style="display: ${preset.type === 'absolute' ? 'flex' : 'none'}; align-items: center; gap: 8px; flex: 1;">
                <input type="time" class="form-input preset-time" value="${preset.time || '09:00'}" style="width: 90px;">
                <label style="display: flex; align-items: center; gap: 4px; font-size: 12px; cursor: pointer;">
                    <input type="checkbox" class="preset-day-offset" ${preset.dayOffset === 1 ? 'checked' : ''}>
                    <span style="color: rgba(255,255,255,0.7);">+1天</span>
                </label>
            </div>

            <button type="button" class="btn-icon delete-preset" title="删除" style="color: #ff6b6b; padding: 4px;">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            </button>
        `;

        // 绑定类型切换事件
        const typeSelect = item.querySelector('.preset-type');
        const relativeConfig = item.querySelector('.preset-config-relative');
        const absoluteConfig = item.querySelector('.preset-config-absolute');

        typeSelect.addEventListener('change', () => {
            if (typeSelect.value === 'relative') {
                relativeConfig.style.display = 'flex';
                absoluteConfig.style.display = 'none';
            } else {
                relativeConfig.style.display = 'none';
                absoluteConfig.style.display = 'flex';
            }
        });

        // 绑定删除事件
        const deleteBtn = item.querySelector('.delete-preset');
        if (deleteBtn) {
            deleteBtn.addEventListener('click', () => {
                item.remove();
            });
        }

        container.appendChild(item);
    }

    // 渲染日期预设列表
    renderDatePresets(presets) {
        const container = document.getElementById('datePresetsContainer');
        if (!container) return;

        container.innerHTML = '';

        // 如果没有预设，添加默认的
        if (!presets || presets.length === 0) {
            this.addDatePresetItem({ label: '10分钟后', type: 'relative', minutes: 10 });
            this.addDatePresetItem({ label: '30分钟后', type: 'relative', minutes: 30 });
            this.addDatePresetItem({ label: '1小时后', type: 'relative', minutes: 60 });
            this.addDatePresetItem({ label: '明天9点', type: 'absolute', time: '09:00', dayOffset: 1 });
        } else {
            presets.forEach(preset => this.addDatePresetItem(preset));
        }
    }

    // 更新 loadReminderConfig
    loadReminderConfig(module) {
        const enabled = module?.reminderConfig?.enabled || false;
        const config = module?.reminderConfig || {};

        // 设置启用状态
        const enabledCheckbox = document.getElementById('moduleReminderEnabled');
        if (enabledCheckbox) enabledCheckbox.checked = enabled;

        // 显示/隐藏配置区域
        const section = document.getElementById('reminderConfigSection');
        if (section) {
            section.style.display = enabled ? 'block' : 'none';
        }

        // 填充时间字段下拉框
        this.populateReminderFieldOptions(module?.parts || []);

        // 设置配置值
        const setVal = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.value = val;
        };
        const setCheck = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.checked = val;
        };

        setVal('moduleReminderField', config.triggerField || '');
        setVal('moduleReminderAdvance', config.advanceTime || 30);
        setVal('moduleReminderRepeat', config.repeatInterval || 0);
        setCheck('moduleReminderOnlyIncomplete', config.onlyIncomplete !== false);
        setVal('moduleReminderTitleTemplate', config?.notificationTemplate?.title || '{title}');
        setVal('moduleReminderBodyTemplate', config?.notificationTemplate?.body || '截止时间：{targetDate}');

        // 加载日期预设
        this.renderDatePresets(config.datePresets);
    }

    // 更新 getReminderConfig
    getReminderConfig() {
        const enabledCheckbox = document.getElementById('moduleReminderEnabled');
        if (!enabledCheckbox || !enabledCheckbox.checked) {
            return { enabled: false };
        }

        // 获取所有预设
        const presets = [];
        document.querySelectorAll('#datePresetsContainer .date-preset-item').forEach(item => {
            const label = item.querySelector('.preset-label').value.trim();
            const type = item.querySelector('.preset-type').value;

            if (label) {
                const preset = { label, type };
                if (type === 'relative') {
                    preset.minutes = parseInt(item.querySelector('.preset-minutes').value) || 0;
                } else {
                    preset.time = item.querySelector('.preset-time').value || '09:00';
                    preset.dayOffset = item.querySelector('.preset-day-offset').checked ? 1 : 0;
                }
                presets.push(preset);
            }
        });

        return {
            enabled: true,
            triggerField: document.getElementById('moduleReminderField').value,
            advanceTime: parseInt(document.getElementById('moduleReminderAdvance').value) || 30,
            repeatInterval: parseInt(document.getElementById('moduleReminderRepeat').value) || 0,
            onlyIncomplete: document.getElementById('moduleReminderOnlyIncomplete').checked,
            notificationTemplate: {
                title: document.getElementById('moduleReminderTitleTemplate').value || '{title}',
                body: document.getElementById('moduleReminderBodyTemplate').value || '截止时间：{targetDate}'
            },
            datePresets: presets
        };
    }

    async deleteModule(moduleId) {
        if (confirm(`确定要删除模块 "${this.modules[moduleId].name}" 吗？`)) {
            delete this.modules[moduleId];
            await this.saveModules();
            this.render();
            this.showToast('模块已删除');
        }
    }

    async render() {
        const list = document.getElementById('modulesList');
        const empty = document.getElementById('modulesEmptyState');

        if (!list) return;

        // 获取保存的模块顺序
        const { moduleOrder = [] } = await chrome.storage.local.get('moduleOrder');

        // 按顺序排列模块（未在顺序中的放后面）
        let modulesArray = Object.values(this.modules);
        modulesArray.sort((a, b) => {
            const indexA = moduleOrder.indexOf(a.id);
            const indexB = moduleOrder.indexOf(b.id);
            if (indexA === -1 && indexB === -1) return 0;
            if (indexA === -1) return 1;
            if (indexB === -1) return -1;
            return indexA - indexB;
        });

        if (modulesArray.length === 0) {
            list.innerHTML = '';
            if (empty) empty.style.display = 'block';
        } else {
            if (empty) empty.style.display = 'none';
            list.innerHTML = modulesArray.map(module => this.renderModuleCard(module)).join('');
            this.bindModuleEvents();
        }
    }

    bindModuleEvents() {
        document.querySelectorAll('.edit-module-btn').forEach(btn => {
            btn.addEventListener('click', async () => {
                try {
                    await this.openModal(btn.dataset.id);
                } catch (e) {
                    console.error('Error opening module modal:', e);
                }
            });
        });
        document.querySelectorAll('.delete-module-btn').forEach(btn => {
            btn.addEventListener('click', () => this.deleteModule(btn.dataset.id));
        });

        // 快速启禁用开关
        document.querySelectorAll('.module-toggle-cb').forEach(cb => {
            cb.addEventListener('change', async () => {
                const moduleId = cb.dataset.id;
                if (this.modules[moduleId]) {
                    this.modules[moduleId].enabled = cb.checked;
                    await this.saveModules();
                    this.render();
                    this.showToast(cb.checked ? '模块已启用' : '模块已禁用');
                }
            });
        });

        // 模块拖拽排序
        this.bindModuleDragEvents();
    }

    bindModuleDragEvents() {
        const container = document.getElementById('modulesList');
        let draggedElement = null;

        container.querySelectorAll('.module-item').forEach(item => {
            item.addEventListener('dragstart', (e) => {
                draggedElement = item;
                item.style.opacity = '0.5';
            });

            item.addEventListener('dragend', (e) => {
                item.style.opacity = '';
                draggedElement = null;
                this.saveModuleOrder();
            });

            item.addEventListener('dragover', (e) => {
                e.preventDefault();
            });

            item.addEventListener('dragenter', (e) => {
                e.preventDefault();
                if (draggedElement && draggedElement !== item) {
                    const rect = item.getBoundingClientRect();
                    const midY = rect.top + rect.height / 2;
                    if (e.clientY < midY) {
                        container.insertBefore(draggedElement, item);
                    } else {
                        container.insertBefore(draggedElement, item.nextSibling);
                    }
                }
            });
        });
    }

    async saveModuleOrder() {
        const order = [];
        document.querySelectorAll('.module-item').forEach(item => {
            order.push(item.dataset.moduleId);
        });
        await chrome.storage.local.set({ moduleOrder: order });
    }

    renderModuleCard(module) {
        const partsCount = module.parts?.length || 0;
        const isEnabled = module.enabled !== false;
        const disabledStyle = isEnabled ? '' : 'opacity: 0.6;';

        return `
            <div class="rule-card module-item" data-module-id="${module.id}" draggable="true" style="${disabledStyle}">
                <div class="rule-header">
                    <span class="drag-handle" style="color: rgba(255,255,255,0.3); cursor: move; margin-right: 8px;">☰</span>
                    <div class="rule-info" style="flex: 1;">
                        <div class="rule-name">
                            ${module.icon} ${module.name}
                            <span class="rule-status enabled">${partsCount} 个字段</span>
                        </div>
                    </div>
                    <div class="rule-actions">
                        <label class="toggle-switch" style="transform: scale(0.8);">
                            <input type="checkbox" class="module-toggle-cb" data-id="${module.id}" ${isEnabled ? 'checked' : ''}>
                            <span class="toggle-slider"></span>
                        </label>
                        <button class="btn-icon edit-module-btn" data-id="${module.id}">✏️</button>
                        <button class="btn-icon delete-module-btn" data-id="${module.id}">🗑️</button>
                    </div>
                </div>
            </div>
        `;
    }

    showToast(message) {
        const toast = document.getElementById('toast');
        toast.textContent = message;
        toast.className = 'toast';
        toast.classList.add('show');
        setTimeout(() => toast.classList.remove('show'), 2500);
    }
}

// 初始化
document.addEventListener('DOMContentLoaded', () => {
    new SettingsManager();
    new PartsManager();
    window.modulesManager = new ModulesManager();

    // 折叠/展开功能
    setupCollapsibleSection('togglePartsBtn', 'partsList', 'partsEmptyState', 'partsCollapsed');
    setupCollapsibleSection('toggleModulesBtn', 'modulesList', 'modulesEmptyState', 'modulesCollapsed');
});

// 可折叠区域辅助函数
function setupCollapsibleSection(btnId, listId, emptyId, storageKey) {
    const btn = document.getElementById(btnId);
    const list = document.getElementById(listId);
    const empty = document.getElementById(emptyId);

    if (!btn || !list) return;

    // 保存原始 display 样式
    const originalDisplay = list.style.display || 'block';

    // 恢复保存的状态
    const isCollapsed = localStorage.getItem(storageKey) === 'true';
    if (isCollapsed) {
        list.style.display = 'none';
        if (empty) empty.style.display = 'none';
        btn.textContent = '▶';
    }

    btn.addEventListener('click', () => {
        const isHidden = list.style.display === 'none';
        list.style.display = isHidden ? originalDisplay : 'none';
        if (empty) empty.style.display = isHidden ? '' : 'none';
        btn.textContent = isHidden ? '▼' : '▶';
        localStorage.setItem(storageKey, !isHidden);
    });
}
