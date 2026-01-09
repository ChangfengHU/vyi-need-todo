/* =========================================
   智能待办管理 - 主应用逻辑
   ========================================= */

class TodoApp {
    constructor() {
        this.currentTab = 'todos';
        this.currentFilter = 'all';
        this.editingItem = null;
        this.deleteTarget = null;
        this.searchQuery = '';

        this.init();
    }

    async init() {
        this.bindEvents();
        await this.loadData();
        this.updateCounts();
        await this.checkSmartExtraction();
    }

    // =========================================
    // 智能录入检测
    // =========================================

    async checkSmartExtraction() {
        try {
            // 获取当前标签页
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            if (!tab || !tab.url) return;

            const url = tab.url;

            // 从存储获取匹配的规则（包括默认规则）
            const rule = await StorageManager.getMatchingRuleOrDefault(url);

            if (rule) {
                // 显示智能录入横幅
                const banner = document.getElementById('smartExtractBanner');
                banner.style.display = 'block';

                // 设置来源URL
                document.getElementById('extractSourceUrl').value = url;

                // 存储当前规则和URL
                this.currentRule = rule;
                this.currentUrl = url;

                // 注入脚本提取页面内容
                await this.extractPageContent(tab.id, rule.extractRules);
            }
        } catch (error) {
            console.error('智能录入检测失败:', error);
        }
    }

    async extractPageContent(tabId, extractRules) {
        try {
            // 使用规则中的XPath
            const titleXPath = extractRules.title || '';
            const targetDateXPath = extractRules.targetDate || '';
            const statusXPath = extractRules.status || '';

            const results = await chrome.scripting.executeScript({
                target: { tabId: tabId },
                func: (titleXPath, targetDateXPath, statusXPath) => {
                    function getTextByXPath(xpath) {
                        if (!xpath) return '';
                        try {
                            const result = document.evaluate(
                                xpath, document, null,
                                XPathResult.FIRST_ORDERED_NODE_TYPE, null
                            );
                            return result.singleNodeValue ? result.singleNodeValue.textContent.trim() : '';
                        } catch (e) {
                            return '';
                        }
                    }
                    return {
                        title: getTextByXPath(titleXPath),
                        targetDate: getTextByXPath(targetDateXPath),
                        status: getTextByXPath(statusXPath)
                    };
                },
                args: [titleXPath, targetDateXPath, statusXPath]
            });

            if (results && results[0] && results[0].result) {
                const { title, targetDate, status } = results[0].result;
                document.getElementById('extractTitle').value = title || '未能提取';
                document.getElementById('extractTargetDate').value = targetDate || '未能提取';
                document.getElementById('extractStatus').value = status || '未能提取';

                // 存储提取的数据供录入使用
                this.extractedData = { title, targetDate, status };

                // 检查是否已存在相同URL的需求
                await this.checkForExistingRequirement();
            }
        } catch (error) {
            console.error('提取页面内容失败:', error);
            document.getElementById('extractTitle').value = '提取失败';
            document.getElementById('extractTargetDate').value = '提取失败';
            document.getElementById('extractStatus').value = '提取失败';
        }
    }

    async checkForExistingRequirement() {
        const requirements = await StorageManager.getRequirements();
        const existing = requirements.find(r => r.sourceUrl === this.currentUrl);

        const btn = document.getElementById('smartExtractBtn');

        if (existing) {
            // 找到已存在的需求，检查是否有变化
            const changes = this.detectChanges(existing);

            if (changes.hasChanges) {
                // 检查是否开启了自动更新
                const settings = await StorageManager.getSettings();

                if (settings.autoUpdate) {
                    // 自动更新模式：静默更新
                    await this.performAutoUpdate(existing, changes);

                    // 显示已自动更新状态
                    const changedFields = changes.changedFields.join('、');
                    btn.innerHTML = `<span>✅</span> 已自动更新${changedFields}`;
                    btn.style.background = 'linear-gradient(135deg, #10b981 0%, #059669 100%)';
                    btn.disabled = true;
                    this.smartExtractMode = 'auto-updated';
                } else {
                    // 手动更新模式：显示更新按钮并列出变化的字段
                    const changedFields = changes.changedFields.join('、');
                    btn.innerHTML = `<span>🔄</span> ${changedFields}有变化，点击更新`;
                    btn.style.background = 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)';
                    this.smartExtractMode = 'update';
                    this.existingRequirement = existing;
                    this.changeDetails = changes;
                }
            } else {
                // 无变化
                btn.innerHTML = '<span>✅</span> 已录入，无需更新';
                btn.style.background = 'linear-gradient(135deg, #10b981 0%, #059669 100%)';
                btn.disabled = true;
                this.smartExtractMode = 'none';
            }
        } else {
            // 新需求
            btn.innerHTML = '<span>📥</span> 一键录入需求';
            btn.style.background = 'var(--primary-gradient)';
            btn.disabled = false;
            this.smartExtractMode = 'new';
            this.existingRequirement = null;
        }
    }

    async performAutoUpdate(existing, changes) {
        const { title, targetDate, status } = this.extractedData;
        const sourceUrl = this.currentUrl;

        // 构建描述
        const description = [];
        if (status && status !== '未能提取' && status !== '提取失败') {
            description.push(`页面状态: ${status}`);
        }
        if (targetDate && targetDate !== '未能提取' && targetDate !== '提取失败') {
            description.push(`上线目标: ${targetDate}`);
        }

        // 添加自动更新日志
        const updateTime = new Date().toLocaleString('zh-CN');
        const changedFields = changes.changedFields.join('、');
        const updateLog = `\n\n[${updateTime} 自动更新: ${changedFields}]`;

        await StorageManager.updateRequirement(existing.id, {
            title: title,
            description: description.join('\n') + updateLog,
            sourceUrl: sourceUrl
        });

        // 刷新需求列表
        await this.renderRequirements();
        this.updateCounts();
    }

    detectChanges(existing) {
        const { title, targetDate, status } = this.extractedData;
        const changedFields = [];
        const changes = {
            hasChanges: false,
            changedFields: [],
            details: {}
        };

        // 比较标题
        if (title && title !== '未能提取' && title !== existing.title) {
            changedFields.push('标题');
            changes.details.title = { old: existing.title, new: title };
        }

        // 从现有描述中提取状态和上线目标
        const existingStatus = existing.description.match(/页面状态: (.+)/)?.[1] || '';
        const existingTargetDate = existing.description.match(/上线目标: (.+)/)?.[1] || '';

        // 比较状态
        if (status && status !== '未能提取' && status !== existingStatus) {
            changedFields.push('状态');
            changes.details.status = { old: existingStatus, new: status };
        }

        // 比较上线目标
        if (targetDate && targetDate !== '未能提取' && targetDate !== existingTargetDate) {
            changedFields.push('上线目标');
            changes.details.targetDate = { old: existingTargetDate, new: targetDate };
        }

        changes.hasChanges = changedFields.length > 0;
        changes.changedFields = changedFields;

        return changes;
    }

    // =========================================
    // 事件绑定
    // =========================================

    bindEvents() {
        // 标签切换
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', () => this.switchTab(btn.dataset.tab));
        });

        // 筛选按钮
        document.querySelectorAll('.filter-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const section = e.target.closest('.content-section');
                section.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.currentFilter = btn.dataset.filter;
                this.renderCurrentSection();
            });
        });

        // 搜索
        const searchInput = document.getElementById('searchInput');
        let searchTimeout;
        searchInput.addEventListener('input', (e) => {
            clearTimeout(searchTimeout);
            searchTimeout = setTimeout(() => {
                this.searchQuery = e.target.value;
                this.renderCurrentSection();
            }, 300);
        });

        // 添加按钮
        document.getElementById('addBtn').addEventListener('click', () => this.openAddModal());

        // 设置按钮
        document.getElementById('settingsBtn').addEventListener('click', () => {
            chrome.runtime.openOptionsPage();
        });

        // 模态框事件
        document.getElementById('modalClose').addEventListener('click', () => this.closeModal());
        document.getElementById('modalCancel').addEventListener('click', () => this.closeModal());
        document.getElementById('modalSave').addEventListener('click', () => this.saveItem());
        document.getElementById('modalOverlay').addEventListener('click', (e) => {
            if (e.target.id === 'modalOverlay') this.closeModal();
        });

        // 删除确认模态框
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

        // 智能录入按钮
        const smartExtractBtn = document.getElementById('smartExtractBtn');
        if (smartExtractBtn) {
            smartExtractBtn.addEventListener('click', () => this.saveSmartExtraction());
        }
    }

    async saveSmartExtraction() {
        const title = document.getElementById('extractTitle').value.trim();
        const targetDate = document.getElementById('extractTargetDate').value.trim();
        const status = document.getElementById('extractStatus').value.trim();
        const sourceUrl = document.getElementById('extractSourceUrl').value.trim();

        if (!title || title === '未能提取' || title === '提取失败' || title === '加载中...') {
            alert('无法录入：标题为空或提取失败');
            return;
        }

        // 将上线目标作为文本保存，同时包含状态信息
        const description = [];
        if (status && status !== '未能提取' && status !== '提取失败') {
            description.push(`页面状态: ${status}`);
        }
        if (targetDate && targetDate !== '未能提取' && targetDate !== '提取失败') {
            description.push(`上线目标: ${targetDate}`);
        }

        try {
            if (this.smartExtractMode === 'update' && this.existingRequirement) {
                // 更新模式
                const updateTime = new Date().toLocaleString('zh-CN');
                const updateLog = `\n\n[${updateTime} 自动更新]`;

                await StorageManager.updateRequirement(this.existingRequirement.id, {
                    title: title,
                    description: description.join('\n') + updateLog,
                    sourceUrl: sourceUrl
                });

                // 隐藏横幅并切换到需求页
                document.getElementById('smartExtractBanner').style.display = 'none';
                this.switchTab('requirements');
                this.updateCounts();

                alert('✅ 需求已成功更新！');
            } else {
                // 新建模式
                const reqData = {
                    title: title,
                    description: description.join('\n'),
                    status: 'pending',
                    priority: 'medium',
                    targetDate: null,
                    assignee: '',
                    sourceUrl: sourceUrl,
                    tags: ['智能录入']
                };

                await StorageManager.addRequirement(reqData);

                // 隐藏横幅并切换到需求页
                document.getElementById('smartExtractBanner').style.display = 'none';
                this.switchTab('requirements');
                this.updateCounts();

                alert('✅ 需求已成功录入！');
            }
        } catch (error) {
            console.error('操作失败:', error);
            alert('操作失败，请重试');
        }
    }

    // =========================================
    // 标签切换
    // =========================================

    switchTab(tab) {
        this.currentTab = tab;
        this.currentFilter = 'all';

        // 更新标签激活状态
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tab === tab);
        });

        // 更新内容区显示
        document.querySelectorAll('.content-section').forEach(section => {
            section.classList.toggle('active', section.id === `${tab}Section`);
        });

        // 重置筛选按钮
        const activeSection = document.getElementById(`${tab}Section`);
        activeSection.querySelectorAll('.filter-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.filter === 'all');
        });

        this.renderCurrentSection();
    }

    // =========================================
    // 数据加载和渲染
    // =========================================

    async loadData() {
        await this.renderCurrentSection();
    }

    async renderCurrentSection() {
        switch (this.currentTab) {
            case 'todos':
                await this.renderTodos();
                break;
            case 'requirements':
                await this.renderRequirements();
                break;
            case 'notes':
                await this.renderNotes();
                break;
        }
    }

    async renderTodos() {
        let todos = await StorageManager.getTodos();

        // 应用搜索
        if (this.searchQuery) {
            const query = this.searchQuery.toLowerCase();
            todos = todos.filter(t =>
                t.title.toLowerCase().includes(query) ||
                t.description.toLowerCase().includes(query) ||
                t.tags.some(tag => tag.toLowerCase().includes(query))
            );
        }

        // 应用筛选
        if (this.currentFilter === 'pending') {
            todos = todos.filter(t => !t.completed);
        } else if (this.currentFilter === 'completed') {
            todos = todos.filter(t => t.completed);
        }

        const list = document.getElementById('todosList');
        const empty = document.getElementById('todosEmpty');

        if (todos.length === 0) {
            list.innerHTML = '';
            empty.style.display = 'flex';
        } else {
            empty.style.display = 'none';
            list.innerHTML = todos.map(todo => this.renderTodoCard(todo)).join('');
            this.bindTodoEvents();
        }
    }

    renderTodoCard(todo) {
        const isOverdue = todo.dueDate && new Date(todo.dueDate) < new Date() && !todo.completed;
        const dueText = todo.dueDate ? this.formatDate(todo.dueDate) : '';

        return `
      <div class="item-card ${todo.completed ? 'completed' : ''} priority-${todo.priority}" 
           data-id="${todo.id}" draggable="true">
        <div class="item-card-header">
          <div class="item-checkbox ${todo.completed ? 'checked' : ''}" data-id="${todo.id}"></div>
          <div class="item-content">
            <div class="item-title">${this.escapeHtml(todo.title)}</div>
            ${todo.description ? `<div class="item-description">${this.escapeHtml(todo.description)}</div>` : ''}
            <div class="item-meta">
              <span class="item-tag tag-priority ${todo.priority}">${this.getPriorityText(todo.priority)}</span>
              ${dueText ? `<span class="item-due ${isOverdue ? 'overdue' : ''}">📅 ${dueText}</span>` : ''}
              ${todo.tags.map(tag => `<span class="item-tag">${this.escapeHtml(tag)}</span>`).join('')}
            </div>
          </div>
          <div class="item-actions">
            <button class="item-action-btn test-reminder-btn" data-id="${todo.id}" title="测试提醒 (5秒后)">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
                <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
              </svg>
            </button>
            <button class="item-action-btn edit-btn" data-id="${todo.id}" title="编辑">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
              </svg>
            </button>
            <button class="item-action-btn delete delete-btn" data-id="${todo.id}" title="删除">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
              </svg>
            </button>
          </div>
        </div>
      </div>
    `;
    }

    bindTodoEvents() {
        // 复选框点击
        document.querySelectorAll('#todosList .item-checkbox').forEach(checkbox => {
            checkbox.addEventListener('click', async (e) => {
                e.stopPropagation();
                const id = checkbox.dataset.id;
                await StorageManager.toggleTodoComplete(id);
                await this.renderTodos();
                this.updateCounts();
            });
        });

        // 编辑按钮
        document.querySelectorAll('#todosList .edit-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.openEditModal('todo', btn.dataset.id);
            });
        });

        // 删除按钮
        document.querySelectorAll('#todosList .delete-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.openDeleteModal('todo', btn.dataset.id);
            });
        });

        // 测试提醒按钮
        document.querySelectorAll('#todosList .test-reminder-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const id = btn.dataset.id;
                const todo = (await StorageManager.getTodos()).find(t => t.id === id);
                if (todo) {
                    chrome.runtime.sendMessage({
                        action: 'setReminder',
                        data: {
                            id: todo.id,
                            title: todo.title,
                            time: Date.now() + 5000,
                            requirementId: null
                        }
                    });
                    alert('已设置5秒后的测试提醒');
                }
            });
        });

        // 拖拽排序
        this.initDragAndDrop('#todosList');
    }

    async renderRequirements() {
        let requirements = await StorageManager.getRequirements();

        // 应用搜索
        if (this.searchQuery) {
            const query = this.searchQuery.toLowerCase();
            requirements = requirements.filter(r =>
                r.title.toLowerCase().includes(query) ||
                r.description.toLowerCase().includes(query) ||
                r.tags.some(tag => tag.toLowerCase().includes(query))
            );
        }

        // 应用筛选
        if (this.currentFilter !== 'all') {
            requirements = requirements.filter(r => r.status === this.currentFilter);
        }

        const list = document.getElementById('requirementsList');
        const empty = document.getElementById('requirementsEmpty');

        if (requirements.length === 0) {
            list.innerHTML = '';
            empty.style.display = 'flex';
        } else {
            empty.style.display = 'none';
            list.innerHTML = requirements.map(req => this.renderRequirementCard(req)).join('');
            this.bindRequirementEvents();
        }
    }

    renderRequirementCard(req) {
        const statusText = { pending: '待开发', 'in-progress': '开发中', completed: '已完成' };
        const statusClass = req.status.replace('-', '-');
        const hasSourceUrl = req.sourceUrl && req.sourceUrl.trim();

        return `
      <div class="item-card priority-${req.priority}" data-id="${req.id}" data-url="${hasSourceUrl ? this.escapeHtml(req.sourceUrl) : ''}">
        <div class="item-card-header">
          <div class="item-content" style="margin-left: 8px;">
            <div class="item-title">${this.escapeHtml(req.title)}</div>
            ${req.description ? `<div class="item-description">${this.escapeHtml(req.description)}</div>` : ''}
            <div class="item-meta">
              <span class="status-badge ${statusClass}">${statusText[req.status]}</span>
              <span class="item-tag tag-priority ${req.priority}">${this.getPriorityText(req.priority)}</span>
              ${req.targetDate ? `<span class="item-due">🎯 ${this.formatDate(req.targetDate)}</span>` : ''}
              ${req.tags.map(tag => `<span class="item-tag">${this.escapeHtml(tag)}</span>`).join('')}
            </div>
          </div>
          <div class="item-actions">
            ${hasSourceUrl ? `
            <button class="item-action-btn link-btn" data-url="${this.escapeHtml(req.sourceUrl)}" title="打开来源页面">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                <polyline points="15 3 21 3 21 9"></polyline>
                <line x1="10" y1="14" x2="21" y2="3"></line>
              </svg>
            </button>
            ` : ''}
            <button class="item-action-btn status-btn" data-id="${req.id}" title="更改状态">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="9 11 12 14 22 4"></polyline>
                <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
              </svg>
            </button>
            <button class="item-action-btn edit-btn" data-id="${req.id}" title="编辑">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
              </svg>
            </button>
            <button class="item-action-btn delete delete-btn" data-id="${req.id}" title="删除">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
              </svg>
            </button>
          </div>
        </div>
      </div>
    `;
    }

    bindRequirementEvents() {
        // 状态切换
        document.querySelectorAll('#requirementsList .status-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const id = btn.dataset.id;
                const requirements = await StorageManager.getRequirements();
                const req = requirements.find(r => r.id === id);
                if (req) {
                    const statuses = ['pending', 'in-progress', 'completed'];
                    const currentIndex = statuses.indexOf(req.status);
                    const nextStatus = statuses[(currentIndex + 1) % statuses.length];
                    await StorageManager.updateRequirementStatus(id, nextStatus);
                    await this.renderRequirements();
                    this.updateCounts();
                }
            });
        });

        // 编辑按钮
        document.querySelectorAll('#requirementsList .edit-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.openEditModal('requirement', btn.dataset.id);
            });
        });

        // 删除按钮
        document.querySelectorAll('#requirementsList .delete-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.openDeleteModal('requirement', btn.dataset.id);
            });
        });

        // 链接按钮 - 打开来源URL
        document.querySelectorAll('#requirementsList .link-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const url = btn.dataset.url;
                if (url) {
                    chrome.tabs.create({ url: url });
                }
            });
        });
    }

    async renderNotes() {
        let notes = await StorageManager.getNotes();

        // 应用搜索
        if (this.searchQuery) {
            const query = this.searchQuery.toLowerCase();
            notes = notes.filter(n =>
                n.content.toLowerCase().includes(query) ||
                n.tags.some(tag => tag.toLowerCase().includes(query))
            );
        }

        const list = document.getElementById('notesList');
        const empty = document.getElementById('notesEmpty');

        if (notes.length === 0) {
            list.innerHTML = '';
            empty.style.display = 'flex';
        } else {
            empty.style.display = 'none';
            list.innerHTML = notes.map(note => this.renderNoteCard(note)).join('');
            this.bindNoteEvents();
        }
    }

    renderNoteCard(note) {
        const hasSource = note.sourceUrl && note.sourceUrl.trim();
        return `
      <div class="note-card" data-id="${note.id}">
        <div class="note-content">${this.escapeHtml(note.content)}</div>
        ${hasSource ? `
          <div class="note-source">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
            </svg>
            <a href="${this.escapeHtml(note.sourceUrl)}" target="_blank" class="note-source-link" title="${this.escapeHtml(note.sourceTitle || note.sourceUrl)}">${this.escapeHtml(note.sourceTitle || '来源页面')}</a>
          </div>
        ` : ''}
        <div class="note-footer">
          <span class="note-date">${this.formatDate(note.createdAt)}</span>
          <div class="note-tags">
            ${note.tags.slice(0, 2).map(tag => `<span class="note-tag">${this.escapeHtml(tag)}</span>`).join('')}
          </div>
        </div>
      </div>
    `;
    }

    bindNoteEvents() {
        document.querySelectorAll('#notesList .note-card').forEach(card => {
            card.addEventListener('click', (e) => {
                // Don't open edit modal if clicking on source link
                if (e.target.closest('.note-source-link')) {
                    e.stopPropagation();
                    return;
                }
                this.openEditModal('note', card.dataset.id);
            });
        });
    }

    // =========================================
    // 拖拽排序
    // =========================================

    initDragAndDrop(containerSelector) {
        const container = document.querySelector(containerSelector);
        if (!container) return;

        let draggedItem = null;

        container.addEventListener('dragstart', (e) => {
            if (e.target.classList.contains('item-card')) {
                draggedItem = e.target;
                e.target.classList.add('dragging');
                e.dataTransfer.effectAllowed = 'move';
            }
        });

        container.addEventListener('dragend', (e) => {
            if (draggedItem) {
                draggedItem.classList.remove('dragging');
                draggedItem = null;
                this.saveDragOrder(containerSelector);
            }
        });

        container.addEventListener('dragover', (e) => {
            e.preventDefault();
            const afterElement = this.getDragAfterElement(container, e.clientY);
            if (draggedItem) {
                if (afterElement == null) {
                    container.appendChild(draggedItem);
                } else {
                    container.insertBefore(draggedItem, afterElement);
                }
            }
        });
    }

    getDragAfterElement(container, y) {
        const draggableElements = [...container.querySelectorAll('.item-card:not(.dragging)')];

        return draggableElements.reduce((closest, child) => {
            const box = child.getBoundingClientRect();
            const offset = y - box.top - box.height / 2;
            if (offset < 0 && offset > closest.offset) {
                return { offset: offset, element: child };
            } else {
                return closest;
            }
        }, { offset: Number.NEGATIVE_INFINITY }).element;
    }

    async saveDragOrder(containerSelector) {
        const container = document.querySelector(containerSelector);
        const ids = [...container.querySelectorAll('.item-card')].map(card => card.dataset.id);

        if (containerSelector === '#todosList') {
            await StorageManager.reorderTodos(ids);
        }
    }

    // =========================================
    // 模态框操作
    // =========================================

    async openAddModal() {
        this.editingItem = null;
        const modalTitle = document.getElementById('modalTitle');
        const modalBody = document.getElementById('modalBody');

        switch (this.currentTab) {
            case 'todos':
                modalTitle.textContent = '添加待办';
                const requirements = await StorageManager.getRequirements();
                modalBody.innerHTML = this.getTodoFormHtml(null, requirements);
                break;
            case 'requirements':
                modalTitle.textContent = '添加需求';
                modalBody.innerHTML = this.getRequirementFormHtml();
                break;
            case 'notes':
                modalTitle.textContent = '添加笔记';
                modalBody.innerHTML = this.getNoteFormHtml();
                break;
        }

        this.bindFormEvents();
        document.getElementById('modalOverlay').classList.add('active');
    }

    async openEditModal(type, id) {
        let item;
        const modalTitle = document.getElementById('modalTitle');
        const modalBody = document.getElementById('modalBody');

        switch (type) {
            case 'todo':
                const todos = await StorageManager.getTodos();
                item = todos.find(t => t.id === id);
                if (item) {
                    this.editingItem = { type: 'todo', item };
                    modalTitle.textContent = '编辑待办';
                    const requirements = await StorageManager.getRequirements();
                    modalBody.innerHTML = this.getTodoFormHtml(item, requirements);
                }
                break;
            case 'requirement':
                const requirements = await StorageManager.getRequirements();
                item = requirements.find(r => r.id === id);
                if (item) {
                    this.editingItem = { type: 'requirement', item };
                    modalTitle.textContent = '编辑需求';
                    modalBody.innerHTML = this.getRequirementFormHtml(item);
                }
                break;
            case 'note':
                const notes = await StorageManager.getNotes();
                item = notes.find(n => n.id === id);
                if (item) {
                    this.editingItem = { type: 'note', item };
                    modalTitle.textContent = '编辑笔记';
                    modalBody.innerHTML = this.getNoteFormHtml(item);
                }
                break;
        }

        this.bindFormEvents();
        document.getElementById('modalOverlay').classList.add('active');
    }

    closeModal() {
        document.getElementById('modalOverlay').classList.remove('active');
        this.editingItem = null;
    }

    getTodoFormHtml(todo = null, requirements = []) {
        const reqOptions = requirements
            .filter(r => r.status !== 'completed' || (todo && todo.requirementId === r.id)) // 显示未完成的需求，或者是当前已关联的需求
            .map(r => `<option value="${r.id}" ${todo?.requirementId === r.id ? 'selected' : ''}>${this.escapeHtml(r.title)}</option>`)
            .join('');

        return `
      <div class="form-group">
        <label class="form-label">标题 *</label>
        <input type="text" class="form-input" id="formTitle" value="${todo ? this.escapeHtml(todo.title) : ''}" placeholder="输入待办标题">
      </div>
      <div class="form-group">
        <label class="form-label">描述</label>
        <textarea class="form-textarea" id="formDescription" placeholder="添加详细描述">${todo ? this.escapeHtml(todo.description) : ''}</textarea>
      </div>

      <!-- 关联需求 -->
      <div class="form-group">
        <label class="form-label">关联需求</label>
        <select class="form-select" id="formRequirementId">
          <option value="">无关联需求</option>
          ${reqOptions}
        </select>
      </div>

      <div class="form-row">
        <div class="form-group">
          <label class="form-label">优先级</label>
          <select class="form-select" id="formPriority">
            <option value="low" ${todo?.priority === 'low' ? 'selected' : ''}>低</option>
            <option value="medium" ${todo?.priority === 'medium' ? 'selected' : ''}>中</option>
            <option value="high" ${todo?.priority === 'high' ? 'selected' : ''}>高</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">截止日期</label>
          <input type="datetime-local" class="form-input" id="formDueDate" value="${todo?.dueDate ? todo.dueDate.slice(0, 16) : ''}">
        </div>
      </div>

      <!-- 快速时间选择 -->
      <div class="form-group">
        <div class="date-shortcuts" id="dateShortcuts" style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 8px;">
            <button type="button" class="filter-btn" data-add-time="30">30分钟后</button>
            <button type="button" class="filter-btn" data-add-time="60">1小时后</button>
            <button type="button" class="filter-btn" data-add-time="180">3小时后</button>
            <button type="button" class="filter-btn" data-set-time="tomorrow-14">明天14点</button>
        </div>
      </div>

      <div class="form-group">
        <label class="form-label">标签</label>
        <div class="form-input-tags" id="formTags">
          ${todo?.tags ? todo.tags.map(tag => `<span class="form-tag">${this.escapeHtml(tag)}<span class="form-tag-remove" data-tag="${this.escapeHtml(tag)}">×</span></span>`).join('') : ''}
          <input type="text" class="form-tag-input" id="tagInput" placeholder="输入标签后按回车">
        </div>
      </div>
      <div class="form-group">
        <div class="reminder-toggle">
          <label class="toggle-switch">
            <input type="checkbox" id="formReminderEnabled" ${todo?.reminder?.enabled ? 'checked' : ''}>
            <span class="toggle-slider"></span>
          </label>
          <label class="form-label" style="margin-bottom: 0;">到期自动提醒</label>
        </div>
        <div class="reminder-datetime ${todo?.reminder?.enabled ? 'visible' : ''}" id="reminderDatetime">
            <div style="font-size: 12px; color: var(--text-muted); margin-top: 4px;">将使用截止日期作为提醒时间</div>
            <input type="hidden" id="formReminderTime" value="${todo?.reminder?.time || ''}">
        </div>
      </div>
    `;
    }

    getRequirementFormHtml(req = null) {
        return `
      <div class="form-group">
        <label class="form-label">需求标题 *</label>
        <input type="text" class="form-input" id="formTitle" value="${req ? this.escapeHtml(req.title) : ''}" placeholder="输入需求标题">
      </div>
      <div class="form-group">
        <label class="form-label">需求描述</label>
        <textarea class="form-textarea" id="formDescription" placeholder="添加需求描述">${req ? this.escapeHtml(req.description) : ''}</textarea>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">状态</label>
          <select class="form-select" id="formStatus">
            <option value="pending" ${req?.status === 'pending' ? 'selected' : ''}>待开发</option>
            <option value="in-progress" ${req?.status === 'in-progress' ? 'selected' : ''}>开发中</option>
            <option value="completed" ${req?.status === 'completed' ? 'selected' : ''}>已完成</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">优先级</label>
          <select class="form-select" id="formPriority">
            <option value="low" ${req?.priority === 'low' ? 'selected' : ''}>低</option>
            <option value="medium" ${req?.priority === 'medium' ? 'selected' : ''}>中</option>
            <option value="high" ${req?.priority === 'high' ? 'selected' : ''}>高</option>
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">上线目标</label>
          <input type="date" class="form-input" id="formTargetDate" value="${req?.targetDate || ''}">
        </div>
        <div class="form-group">
          <label class="form-label">负责人</label>
          <input type="text" class="form-input" id="formAssignee" value="${req ? this.escapeHtml(req.assignee || '') : ''}" placeholder="负责人">
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">来源链接</label>
        <input type="url" class="form-input" id="formSourceUrl" value="${req ? this.escapeHtml(req.sourceUrl || '') : ''}" placeholder="需求来源页面URL">
      </div>
      <div class="form-group">
        <label class="form-label">标签</label>
        <div class="form-input-tags" id="formTags">
          ${req?.tags ? req.tags.map(tag => `<span class="form-tag">${this.escapeHtml(tag)}<span class="form-tag-remove" data-tag="${this.escapeHtml(tag)}">×</span></span>`).join('') : ''}
          <input type="text" class="form-tag-input" id="tagInput" placeholder="输入标签后按回车">
        </div>
      </div>
    `;
    }

    getNoteFormHtml(note = null) {
        return `
      <div class="form-group">
        <label class="form-label">笔记内容 *</label>
        <textarea class="form-textarea" id="formContent" placeholder="记录你的想法..." style="min-height: 120px;">${note ? this.escapeHtml(note.content) : ''}</textarea>
      </div>
      ${note && note.sourceUrl ? `
        <div class="form-group">
          <label class="form-label">来源</label>
          <div style="display: flex; align-items: center; gap: 8px;">
            <input type="text" class="form-input" value="${this.escapeHtml(note.sourceTitle || '网页')}" readonly style="flex: 1;">
            <a href="${this.escapeHtml(note.sourceUrl)}" target="_blank" class="btn btn-secondary" style="padding: 8px 12px; text-decoration: none;">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                <polyline points="15 3 21 3 21 9"></polyline>
                <line x1="10" y1="14" x2="21" y2="3"></line>
              </svg>
            </a>
          </div>
        </div>
      ` : ''}
      <div class="form-group">
        <label class="form-label">标签</label>
        <div class="form-input-tags" id="formTags">
          ${note?.tags ? note.tags.map(tag => `<span class="form-tag">${this.escapeHtml(tag)}<span class="form-tag-remove" data-tag="${this.escapeHtml(tag)}">×</span></span>`).join('') : ''}
          <input type="text" class="form-tag-input" id="tagInput" placeholder="输入标签后按回车">
        </div>
      </div>
      ${note ? `
        <div style="text-align: right; margin-top: 16px;">
          <button type="button" class="btn btn-danger" id="deleteNoteBtn">删除笔记</button>
        </div>
      ` : ''}
    `;
    }

    bindFormEvents() {
        // 标签输入
        const tagInput = document.getElementById('tagInput');
        const formTags = document.getElementById('formTags');

        if (tagInput) {
            tagInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && tagInput.value.trim()) {
                    e.preventDefault();
                    const tag = tagInput.value.trim();
                    const tagSpan = document.createElement('span');
                    tagSpan.className = 'form-tag';
                    tagSpan.innerHTML = `${this.escapeHtml(tag)}<span class="form-tag-remove" data-tag="${this.escapeHtml(tag)}">×</span>`;
                    formTags.insertBefore(tagSpan, tagInput);
                    tagInput.value = '';
                }
            });
        }

        // 移除标签
        if (formTags) {
            formTags.addEventListener('click', (e) => {
                if (e.target.classList.contains('form-tag-remove')) {
                    e.target.parentElement.remove();
                }
            });
        }

        // 提醒开关
        const reminderCheckbox = document.getElementById('formReminderEnabled');
        const reminderDatetime = document.getElementById('reminderDatetime');
        if (reminderCheckbox && reminderDatetime) {
            reminderCheckbox.addEventListener('change', () => {
                reminderDatetime.classList.toggle('visible', reminderCheckbox.checked);
            });
        }

        // 截止日期变化时更新提醒时间
        const formDueDate = document.getElementById('formDueDate');
        if (formDueDate) {
            formDueDate.addEventListener('change', () => {
                const formReminderTime = document.getElementById('formReminderTime');
                if (formReminderTime) {
                    formReminderTime.value = formDueDate.value;
                }
            });
        }

        // 快速时间选择
        const dateShortcuts = document.getElementById('dateShortcuts');
        if (dateShortcuts) {
            dateShortcuts.addEventListener('click', (e) => {
                if (e.target.tagName === 'BUTTON') {
                    const now = new Date();
                    let targetDate;

                    if (e.target.dataset.addTime) {
                        // 添加分钟
                        const minutes = parseInt(e.target.dataset.addTime);
                        targetDate = new Date(now.getTime() + minutes * 60000);
                    } else if (e.target.dataset.setTime) {
                        // 设置特定时间
                        if (e.target.dataset.setTime === 'tomorrow-14') {
                            const tomorrow = new Date(now);
                            tomorrow.setDate(tomorrow.getDate() + 1);
                            tomorrow.setHours(14, 0, 0, 0);
                            targetDate = tomorrow;
                        }
                    }

                    if (targetDate && formDueDate) {
                        // 格式化为 datetime-local 所需的格式 (YYYY-MM-DDThh:mm)
                        const year = targetDate.getFullYear();
                        const month = String(targetDate.getMonth() + 1).padStart(2, '0');
                        const day = String(targetDate.getDate()).padStart(2, '0');
                        const hours = String(targetDate.getHours()).padStart(2, '0');
                        const minutes = String(targetDate.getMinutes()).padStart(2, '0');

                        const dateString = `${year}-${month}-${day}T${hours}:${minutes}`;
                        formDueDate.value = dateString;

                        // 同时更新提醒时间
                        const formReminderTime = document.getElementById('formReminderTime');
                        if (formReminderTime) {
                            formReminderTime.value = dateString;
                        }
                    }
                }
            });
        }

        // 笔记删除按钮
        const deleteNoteBtn = document.getElementById('deleteNoteBtn');
        if (deleteNoteBtn && this.editingItem) {
            deleteNoteBtn.addEventListener('click', () => {
                this.closeModal();
                this.openDeleteModal('note', this.editingItem.item.id);
            });
        }
    }

    async saveItem() {
        const type = this.editingItem ? this.editingItem.type : this.currentTab.slice(0, -1);

        // 收集标签
        const tags = [...document.querySelectorAll('#formTags .form-tag')]
            .map(span => span.textContent.replace('×', '').trim());

        try {
            switch (type) {
                case 'todo':
                    await this.saveTodo(tags);
                    break;
                case 'requirement':
                    await this.saveRequirement(tags);
                    break;
                case 'note':
                    await this.saveNote(tags);
                    break;
            }

            this.closeModal();
            await this.renderCurrentSection();
            this.updateCounts();
        } catch (error) {
            console.error('保存失败:', error);
        }
    }

    async saveTodo(tags) {
        const title = document.getElementById('formTitle').value.trim();
        if (!title) {
            alert('请输入标题');
            return;
        }

        const requirementSelect = document.getElementById('formRequirementId');
        const requirementId = requirementSelect ? requirementSelect.value : null;

        const todoData = {
            title,
            description: document.getElementById('formDescription').value.trim(),
            priority: document.getElementById('formPriority').value,
            dueDate: document.getElementById('formDueDate').value || null,
            requirementId: requirementId,
            tags,
            reminder: {
                enabled: document.getElementById('formReminderEnabled').checked,
                time: document.getElementById('formReminderTime').value || null
            }
        };

        let savedTodo;
        if (this.editingItem) {
            savedTodo = await StorageManager.updateTodo(this.editingItem.item.id, todoData);
        } else {
            savedTodo = await StorageManager.addTodo(todoData);
        }

        // 设置提醒
        if (todoData.reminder.enabled && todoData.reminder.time) {
            chrome.runtime.sendMessage({
                action: 'setReminder',
                data: {
                    id: this.editingItem ? this.editingItem.item.id : savedTodo.id,
                    title: todoData.title,
                    time: todoData.reminder.time,
                    requirementId: requirementId // 传递关联需求ID供提醒使用
                }
            });
        }
    }

    async saveRequirement(tags) {
        const title = document.getElementById('formTitle').value.trim();
        if (!title) {
            alert('请输入需求标题');
            return;
        }

        const reqData = {
            title,
            description: document.getElementById('formDescription').value.trim(),
            status: document.getElementById('formStatus').value,
            priority: document.getElementById('formPriority').value,
            targetDate: document.getElementById('formTargetDate').value || null,
            assignee: document.getElementById('formAssignee').value.trim(),
            sourceUrl: document.getElementById('formSourceUrl').value.trim(),
            tags
        };

        if (this.editingItem) {
            await StorageManager.updateRequirement(this.editingItem.item.id, reqData);
        } else {
            await StorageManager.addRequirement(reqData);
        }
    }

    async saveNote(tags) {
        const content = document.getElementById('formContent').value.trim();
        if (!content) {
            alert('请输入笔记内容');
            return;
        }

        const noteData = { content, tags };

        if (this.editingItem) {
            await StorageManager.updateNote(this.editingItem.item.id, noteData);
        } else {
            await StorageManager.addNote(noteData);
        }
    }

    // =========================================
    // 删除操作
    // =========================================

    openDeleteModal(type, id) {
        this.deleteTarget = { type, id };
        document.getElementById('deleteModalOverlay').classList.add('active');
    }

    closeDeleteModal() {
        document.getElementById('deleteModalOverlay').classList.remove('active');
        this.deleteTarget = null;
    }

    async confirmDelete() {
        if (!this.deleteTarget) return;

        const { type, id } = this.deleteTarget;

        switch (type) {
            case 'todo':
                await StorageManager.deleteTodo(id);
                break;
            case 'requirement':
                await StorageManager.deleteRequirement(id);
                break;
            case 'note':
                await StorageManager.deleteNote(id);
                break;
        }

        this.closeDeleteModal();
        await this.renderCurrentSection();
        this.updateCounts();
    }

    // =========================================
    // 工具函数
    // =========================================

    async updateCounts() {
        const stats = await StorageManager.getStats();
        document.getElementById('todoCount').textContent = stats.todos.pending;
        document.getElementById('reqCount').textContent = stats.requirements.total - stats.requirements.completed;
        document.getElementById('noteCount').textContent = stats.notes.total;
    }

    formatDate(dateStr) {
        if (!dateStr) return '';
        const date = new Date(dateStr);
        const now = new Date();
        const diff = date.getTime() - now.getTime();
        const days = Math.floor(diff / (1000 * 60 * 60 * 24));

        if (days === 0) return '今天';
        if (days === 1) return '明天';
        if (days === -1) return '昨天';
        if (days > 0 && days < 7) return `${days}天后`;
        if (days < 0 && days > -7) return `${Math.abs(days)}天前`;

        return `${date.getMonth() + 1}/${date.getDate()}`;
    }

    getPriorityText(priority) {
        const texts = { high: '高', medium: '中', low: '低' };
        return texts[priority] || '低';
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
}

// 监听来自 content script 的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'quickAdd') {
        // 从页面智能录入的数据
        window.todoApp.openAddModal();
        setTimeout(() => {
            if (message.data.title) {
                document.getElementById('formTitle').value = message.data.title;
            }
            if (message.data.targetDate) {
                const targetDateInput = document.getElementById('formTargetDate');
                if (targetDateInput) {
                    targetDateInput.value = message.data.targetDate;
                }
            }
            if (message.data.sourceUrl) {
                const sourceUrlInput = document.getElementById('formSourceUrl');
                if (sourceUrlInput) {
                    sourceUrlInput.value = message.data.sourceUrl;
                }
            }
        }, 100);
    }
});

// 初始化应用
document.addEventListener('DOMContentLoaded', () => {
    window.todoApp = new TodoApp();
});
