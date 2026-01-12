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
            new URL(testUrl);
        } catch (e) {
            this.showToast('请输入有效的 URL', 'error');
            return;
        }

        // 打开新标签页
        chrome.tabs.create({ url: testUrl, active: true }, (tab) => {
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
    constructor() {
        this.parts = {};
        this.editingPartId = null;
        this.init();
    }

    async init() {
        await this.loadParts();
        this.bindEvents();
        this.render();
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
    }

    openModal(partId = null) {
        this.editingPartId = partId;
        const title = document.getElementById('partModalTitle');

        if (partId && this.parts[partId]) {
            const part = this.parts[partId];
            title.textContent = '编辑 Part';
            document.getElementById('partId').value = part.id;
            document.getElementById('partId').disabled = true;
            document.getElementById('partLabel').value = part.label;
            document.getElementById('partType').value = part.type;
            document.getElementById('partRequired').checked = part.required;
        } else {
            title.textContent = '新增 Part';
            document.getElementById('partId').value = '';
            document.getElementById('partId').disabled = false;
            document.getElementById('partLabel').value = '';
            document.getElementById('partType').value = 'text';
            document.getElementById('partRequired').checked = false;
        }

        document.getElementById('partModalOverlay').classList.add('active');
    }

    closeModal() {
        document.getElementById('partModalOverlay').classList.remove('active');
        this.editingPartId = null;
    }

    async savePart() {
        const id = document.getElementById('partId').value.trim();
        const label = document.getElementById('partLabel').value.trim();
        const type = document.getElementById('partType').value;
        const required = document.getElementById('partRequired').checked;

        if (!id || !label) {
            alert('ID 和显示名称不能为空');
            return;
        }

        if (!/^[a-zA-Z0-9_]+$/.test(id)) {
            alert('ID 只能包含字母、数字和下划线');
            return;
        }

        this.parts[id] = { id, label, type, required, placeholder: '', defaultValue: '' };

        await this.saveParts();
        this.closeModal();
        this.render();
        this.showToast('Part 已保存');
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

        const partsArray = Object.values(this.parts);

        if (partsArray.length === 0) {
            list.innerHTML = '';
            empty.style.display = 'block';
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

        return `
            <div class="rule-card">
                <div class="rule-header">
                    <div class="rule-info">
                        <div class="rule-name">
                            ${part.label}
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
    constructor() {
        this.modules = {};
        this.parts = {};
        this.editingModuleId = null;
        this.init();
    }

    async init() {
        await this.loadModules();
        await this.loadParts();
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
    }

    openModal(moduleId = null) {
        this.editingModuleId = moduleId;
        const title = document.getElementById('moduleModalTitle');

        if (moduleId && this.modules[moduleId]) {
            const module = this.modules[moduleId];
            title.textContent = '编辑模块';
            document.getElementById('moduleId').value = module.id;
            document.getElementById('moduleId').disabled = true;
            document.getElementById('moduleName').value = module.name;
            document.getElementById('moduleIcon').value = module.icon;
            document.getElementById('moduleColor').value = module.color;
            document.getElementById('moduleLayoutType').value = module.layout?.type || 'vertical';
            this.renderPartsSelector(module.parts || []);
        } else {
            title.textContent = '新增模块';
            document.getElementById('moduleId').value = '';
            document.getElementById('moduleId').disabled = false;
            document.getElementById('moduleName').value = '';
            document.getElementById('moduleIcon').value = '📦';
            document.getElementById('moduleColor').value = '#6c5ce7';
            document.getElementById('moduleLayoutType').value = 'vertical';
            this.renderPartsSelector([]);
        }

        // 绑定布局类型变化事件
        document.getElementById('moduleLayoutType').addEventListener('change', () => {
            this.updateLayoutPreview();
        });

        document.getElementById('moduleModalOverlay').classList.add('active');
    }

    renderPartsSelector(selectedParts = []) {
        const container = document.getElementById('modulePartsSelector');
        const partsArray = Object.values(this.parts);

        if (partsArray.length === 0) {
            container.innerHTML = '<p style="color: rgba(255,255,255,0.5); text-align: center; padding: 20px;">还没有可用的 Parts，请先创建 Part</p>';
            return;
        }

        // 按照 selectedParts 的顺序排列，未选中的放后面
        const sortedParts = [
            ...selectedParts.map(id => this.parts[id]).filter(p => p),
            ...partsArray.filter(p => !selectedParts.includes(p.id))
        ];

        container.innerHTML = sortedParts.map((part, index) => `
            <div class="part-item" draggable="true" data-part-id="${part.id}" style="display: flex; align-items: center; gap: 8px; padding: 8px; border-radius: 6px; margin-bottom: 4px; background: rgba(255,255,255,0.03); cursor: move;">
                <span style="color: rgba(255,255,255,0.3); font-size: 12px;">☰</span>
                <input type="checkbox" id="part_${part.id}" value="${part.id}" ${selectedParts.includes(part.id) ? 'checked' : ''} style="width: auto;">
                <label for="part_${part.id}" style="flex: 1; margin: 0; cursor: pointer; color: white;">
                    ${part.label} <span style="color: rgba(255,255,255,0.5); font-size: 12px;">(${part.type})</span>
                </label>
            </div>
        `).join('');

        // 绑定拖拽事件
        this.bindDragEvents();

        // 绑定复选框变化事件以更新预览
        container.querySelectorAll('input[type="checkbox"]').forEach(cb => {
            cb.addEventListener('change', () => this.updateLayoutPreview());
        });

        // 初始化布局预览
        this.updateLayoutPreview();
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
        const layoutType = document.getElementById('moduleLayoutType').value;

        if (!id || !name) {
            alert('模块 ID 和名称不能为空');
            return;
        }

        if (!/^[a-zA-Z0-9_]+$/.test(id)) {
            alert('ID 只能包含字母、数字和下划线');
            return;
        }

        // 获取选中的 Parts（按拖拽后的顺序）
        const selectedParts = this.getSelectedPartsInOrder();

        this.modules[id] = {
            id, name, icon, color,
            parts: selectedParts,
            displayOptions: { floatingBall: true, contextMenu: true, tabOrder: 99 },
            layout: { type: layoutType }
        };

        await this.saveModules();
        this.closeModal();
        this.render();
        this.showToast('模块已保存');
    }

    async deleteModule(moduleId) {
        if (confirm(`确定要删除模块 "${this.modules[moduleId].name}" 吗？`)) {
            delete this.modules[moduleId];
            await this.saveModules();
            this.render();
            this.showToast('模块已删除');
        }
    }

    render() {
        const list = document.getElementById('modulesList');
        const empty = document.getElementById('modulesEmptyState');

        if (!list) return;

        const modulesArray = Object.values(this.modules);

        if (modulesArray.length === 0) {
            list.innerHTML = '';
            empty.style.display = 'block';
        } else {
            empty.style.display = 'none';
            list.innerHTML = modulesArray.map(module => this.renderModuleCard(module)).join('');
            this.bindModuleEvents();
        }
    }

    bindModuleEvents() {
        document.querySelectorAll('.edit-module-btn').forEach(btn => {
            btn.addEventListener('click', () => this.openModal(btn.dataset.id));
        });
        document.querySelectorAll('.delete-module-btn').forEach(btn => {
            btn.addEventListener('click', () => this.deleteModule(btn.dataset.id));
        });
    }

    renderModuleCard(module) {
        const partsCount = module.parts?.length || 0;

        return `
            <div class="rule-card">
                <div class="rule-header">
                    <div class="rule-info">
                        <div class="rule-name">
                            ${module.icon} ${module.name}
                            <span class="rule-status enabled">${partsCount} 个字段</span>
                        </div>
                        <div class="rule-url">ID: ${module.id} · 颜色: ${module.color}</div>
                    </div>
                    <div class="rule-actions">
                        <button class="btn btn-secondary btn-sm edit-module-btn" data-id="${module.id}">编辑</button>
                        <button class="btn btn-danger btn-sm delete-module-btn" data-id="${module.id}">删除</button>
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
    new ModulesManager();
});
