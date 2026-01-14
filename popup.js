/* =========================================
   智能待办管理 - 动态模块化渲染引擎
   ========================================= */

class TodoApp {
    constructor() {
        this.currentTab = null;      //moduleId
        this.currentFilter = 'all';
        this.editingItem = null;    // { moduleId, item }
        this.deleteTarget = null;   // { id }
        this.searchQuery = '';

        this.modules = {};
        this.parts = {};
        this.items = [];

        this.init();
    }

    async init() {
        await this.loadMetadata();
        this.bindEvents();
        await this.renderTabs();

        // 默认选中第一个 Tab
        const enabledModules = await ModularStorage.getEnabledModules();
        if (enabledModules.length > 0) {
            this.switchTab(enabledModules[0].id);
        }

        // 检查是否有高亮请求（从通知点击进入）
        await this.checkHighlight();

        await this.checkSmartExtraction();
    }

    /**
     * 检查并处理高亮请求
     */
    async checkHighlight() {
        try {
            const { highlightItemId } = await chrome.storage.local.get('highlightItemId');
            if (highlightItemId) {
                // 清除标记
                await chrome.storage.local.remove('highlightItemId');

                // 获取项目信息以知道属于哪个模块
                const item = await ModularStorage.getItem(highlightItemId);
                if (item) {
                    // 切换到对应模块
                    await this.switchTab(item.moduleId);

                    // 等待渲染完成后打开编辑框
                    setTimeout(() => {
                        const card = document.querySelector(`.item-card[data-id="${highlightItemId}"]`);
                        if (card) {
                            card.scrollIntoView({ behavior: 'smooth', block: 'center' });

                            // 高亮效果
                            card.style.transition = 'box-shadow 0.3s';
                            card.style.boxShadow = '0 0 0 2px #6c5ce7';
                            setTimeout(() => {
                                card.style.boxShadow = '';
                            }, 2000);

                            // 自动打开编辑窗口
                            this.openEditModal(highlightItemId);
                        }
                    }, 300);
                }
            }
        } catch (e) {
            console.error('Check highlight failed:', e);
        }
    }

    /**
     * 加载模块和字段元数据
     */
    async loadMetadata() {
        this.modules = await ModularStorage.getModules();
        this.parts = await ModularStorage.getParts();
    }

    /**
     * 绑定全局事件
     */
    bindEvents() {
        // 搜索
        const searchInput = document.getElementById('searchInput');
        let searchTimeout;
        searchInput.addEventListener('input', (e) => {
            clearTimeout(searchTimeout);
            searchTimeout = setTimeout(() => {
                this.searchQuery = e.target.value;
                this.renderItems();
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

        // 删除确认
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

        // Tab 导航 - 鼠标滚轮横向滚动
        const tabNav = document.getElementById('tabNav');
        if (tabNav) {
            tabNav.addEventListener('wheel', (e) => {
                if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                    e.preventDefault();
                    tabNav.scrollLeft += e.deltaY;
                }
            }, { passive: false });
        }

        // 全屏编辑功能
        this.fullscreenTargetTextarea = null;
        document.getElementById('fullscreenEditClose').addEventListener('click', () => this.closeFullscreenEdit());
        document.getElementById('fullscreenEditCancel').addEventListener('click', () => this.closeFullscreenEdit());
        document.getElementById('fullscreenEditSave').addEventListener('click', () => this.saveFullscreenEdit());
        document.getElementById('fullscreenEditOverlay').addEventListener('click', (e) => {
            if (e.target.id === 'fullscreenEditOverlay') this.closeFullscreenEdit();
        });

        // 全屏按钮点击委托（因为按钮是动态生成的）
        document.addEventListener('click', (e) => {
            if (e.target.classList.contains('fullscreen-btn')) {
                const textareaId = e.target.dataset.textareaId;
                this.openFullscreenEdit(textareaId);
            }
        });
    }

    // 全屏编辑功能
    openFullscreenEdit(textareaId) {
        const textarea = document.getElementById(textareaId);
        if (!textarea) return;

        this.fullscreenTargetTextarea = textarea;
        document.getElementById('fullscreenEditTextarea').value = textarea.value;
        document.getElementById('fullscreenEditOverlay').classList.add('active');
        document.getElementById('fullscreenEditTextarea').focus();
    }

    closeFullscreenEdit() {
        document.getElementById('fullscreenEditOverlay').classList.remove('active');
        this.fullscreenTargetTextarea = null;
    }

    saveFullscreenEdit() {
        if (this.fullscreenTargetTextarea) {
            this.fullscreenTargetTextarea.value = document.getElementById('fullscreenEditTextarea').value;
        }
        this.closeFullscreenEdit();
    }

    // =========================================
    // 标签页管理
    // =========================================

    /**
     * 渲染 Tab 导航
     */
    async renderTabs() {
        const enabledModules = await ModularStorage.getEnabledModules();
        const tabNav = document.getElementById('tabNav');

        tabNav.innerHTML = enabledModules.map(module => `
            <button class="tab-btn ${this.currentTab === module.id ? 'active' : ''}" data-tab="${module.id}">
                <span class="tab-icon">${module.icon}</span>
                <span class="tab-text">${module.name}</span>
                <span class="tab-count" id="count_${module.id}">...</span>
            </button>
        `).join('');

        // 绑定 Tab 点击事件
        tabNav.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', () => this.switchTab(btn.dataset.tab));
        });

        // 更新所有模块的统计
        this.updateAllCounts();
    }

    /**
     * 切换 Tab
     */
    switchTab(moduleId) {
        if (!moduleId) return;
        this.currentTab = moduleId;
        this.currentFilter = 'all';

        // 更新 UI 状态
        const tabNav = document.getElementById('tabNav');
        const tabs = tabNav.querySelectorAll('.tab-btn');
        let clickedTab = null;

        tabs.forEach(btn => {
            const isActive = btn.dataset.tab === moduleId;
            btn.classList.toggle('active', isActive);
            if (isActive) clickedTab = btn;
        });

        // 智能滚动：让点击的 Tab 尽量居中显示
        if (clickedTab && tabNav) {
            const tabNavRect = tabNav.getBoundingClientRect();
            const tabRect = clickedTab.getBoundingClientRect();
            const tabNavCenter = tabNavRect.width / 2;
            const tabCenter = tabRect.left - tabNavRect.left + tabNav.scrollLeft + tabRect.width / 2;

            // 计算目标滚动位置（让点击的 Tab 居中）
            let targetScroll = tabCenter - tabNavCenter;

            // 边界处理
            const maxScroll = tabNav.scrollWidth - tabNav.clientWidth;
            targetScroll = Math.max(0, Math.min(targetScroll, maxScroll));

            tabNav.scrollTo({ left: targetScroll, behavior: 'smooth' });
        }

        this.renderItemsArea();
    }

    /**
     * 渲染列表区域结构
     */
    renderItemsArea() {
        const module = this.modules[this.currentTab];
        if (!module) return;

        const mainContent = document.getElementById('mainContent');

        // 生成筛选器（如果是 select/priority 类字段，可以扩展此逻辑）
        // 这里暂时保持简单，或者根据模块定义生成
        const filterHtml = `
            <div class="section-header">
                <div class="filter-tabs" id="filterTabs">
                    <button class="filter-btn active" data-filter="all">全部</button>
                    ${module.id === 'todo' ? `
                        <button class="filter-btn" data-filter="pending">待完成</button>
                        <button class="filter-btn" data-filter="completed">已完成</button>
                    ` : ''}
                </div>
            </div>
            <div class="items-list ${module.layout?.type || 'vertical'}" id="itemsList" style="--grid-cols: ${module.layout?.columns || 2}"></div>
            <div class="empty-state" id="itemsEmpty" style="display: none;">
                <div class="empty-icon">${module.icon}</div>
                <p class="empty-text">还没有 ${module.name} 记录</p>
                <p class="empty-hint">点击下方按钮添加第一条记录</p>
            </div>
        `;

        mainContent.innerHTML = filterHtml;

        // 绑定筛选事件
        const filterTabs = document.getElementById('filterTabs');
        filterTabs.querySelectorAll('.filter-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                filterTabs.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.currentFilter = btn.dataset.filter;
                this.renderItems();
            });
        });

        this.renderItems();
    }

    // =========================================
    // 数据渲染
    // =========================================

    /**
     * 渲染项目列表
     */
    async renderItems() {
        const moduleId = this.currentTab;
        const module = this.modules[moduleId];
        if (!module) return;

        let items = await ModularStorage.getItems({ moduleId });

        // 应用搜索
        if (this.searchQuery) {
            items = await ModularStorage.searchItems(this.searchQuery, moduleId);
        }

        // 应用筛选（特例处理：待办模块）
        if (moduleId === 'todo') {
            if (this.currentFilter === 'pending') {
                items = items.filter(item => !item.data.completed);
            } else if (this.currentFilter === 'completed') {
                items = items.filter(item => item.data.completed);
            }
        }

        const list = document.getElementById('itemsList');
        const empty = document.getElementById('itemsEmpty');

        if (items.length === 0) {
            list.innerHTML = '';
            empty.style.display = 'flex';
        } else {
            empty.style.display = 'none';
            list.innerHTML = items.map(item => this.renderItemCard(item, module)).join('');
            this.bindItemEvents(list);
        }
    }

    /**
     * 渲染单个卡片
     */
    renderItemCard(item, module) {
        // 使用 cardParts（卡片页面的 Parts 顺序），后备使用 parts
        const cardParts = module.cardParts || module.parts || [];
        const cardColumns = module.cardLayout?.columns || 2;

        // 渲染所有字段（包括第一个作为标题）
        const allItems = cardParts.map((partId, index) => {
            const part = this.parts[partId];
            if (!part) return null;

            // 检查该字段是否允许在卡片上显示 (默认显示)
            const config = (module.partConfig && module.partConfig[partId]) || {};
            const showInCard = config.showInCard !== false;

            if (!showInCard) return null;

            const cardWidth = Math.min(config.cardWidth || 1, cardColumns);
            const content = PartRenderer.renderDisplay(part, item.data[partId]);
            if (!content) return null;

            // 第一个 Part 是标题，使用特殊样式
            const isTitle = index === 0;
            const titleValue = item.data[partId] || '无标题';

            if (isTitle) {
                return {
                    html: `<div class="item-title">${this.escapeHtml(titleValue)}</div>`,
                    cardWidth,
                    isTitle: true
                };
            }

            return { html: content, cardWidth, isTitle: false };
        }).filter(Boolean);

        const gridHtml = allItems.map(item =>
            `<div style="grid-column: span ${item.cardWidth}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${item.html}</div>`
        ).join('');

        const showCheckbox = module.showCheckbox === true;
        const isCompleted = showCheckbox && item.data.completed;
        const hasReminder = module.reminderConfig?.enabled && module.reminderConfig?.triggerField;

        return `
            <div class="item-card ${isCompleted ? 'completed' : ''}" data-id="${item.id}" style="cursor: pointer; position: relative;">
                <div class="item-card-header">
                    ${showCheckbox ? `<div class="item-checkbox ${isCompleted ? 'checked' : ''}" data-id="${item.id}"></div>` : ''}
                    <div class="item-content" data-id="${item.id}" style="flex: 1;">
                        <div class="item-meta" style="display: grid; grid-template-columns: repeat(${cardColumns}, 1fr); gap: 6px; align-items: center;">
                            ${gridHtml}
                        </div>
                    </div>
                    ${hasReminder ? `
                    <button class="item-reminder-icon" data-id="${item.id}" title="手动提醒" style="position: absolute; top: 8px; right: ${hasReminder ? '40px' : '8px'}; width: 24px; height: 24px; border: none; background: rgba(102, 126, 234, 0.2); color: #667eea; border-radius: 4px; cursor: pointer; display: flex; align-items: center; justify-content: center; opacity: 0; transition: opacity 0.2s;">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
                            <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
                        </svg>
                    </button>
                    ` : ''}
                    <button class="item-delete-icon" data-id="${item.id}" title="删除" style="position: absolute; top: 8px; right: 8px; width: 24px; height: 24px; border: none; background: rgba(255, 107, 107, 0.2); color: #ff6b6b; border-radius: 4px; cursor: pointer; display: flex; align-items: center; justify-content: center; opacity: 0; transition: opacity 0.2s;">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="3 6 5 6 21 6"></polyline>
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                        </svg>
                    </button>
                </div>
            </div>
        `;
    }

    /**
     * 绑定列表项事件
     */
    bindItemEvents(container) {
        // 删除图标按钮
        container.querySelectorAll('.item-delete-icon').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.openDeleteModal(btn.dataset.id);
            });
        });

        // 手动提醒按钮
        container.querySelectorAll('.item-reminder-icon').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                await this.triggerManualReminder(btn.dataset.id);
            });
        });

        // 复选框（专门针对待办模块）
        container.querySelectorAll('.item-checkbox').forEach(cb => {
            cb.addEventListener('click', async (e) => {
                e.stopPropagation();
                const id = cb.dataset.id;
                const item = await ModularStorage.getItem(id);
                if (item) {
                    await ModularStorage.updateItem(id, { completed: !item.data.completed });
                    this.renderItems();
                    this.updateAllCounts();
                }
            });
        });

        // 点击卡片内容进入编辑
        container.querySelectorAll('.item-content').forEach(content => {
            content.addEventListener('click', () => {
                this.openEditModal(content.dataset.id);
            });
        });

        // 卡片悬停时显示图标
        container.querySelectorAll('.item-card').forEach(card => {
            const deleteIcon = card.querySelector('.item-delete-icon');
            const reminderIcon = card.querySelector('.item-reminder-icon');

            card.addEventListener('mouseenter', () => {
                if (deleteIcon) deleteIcon.style.opacity = '1';
                if (reminderIcon) reminderIcon.style.opacity = '1';
            });
            card.addEventListener('mouseleave', () => {
                if (deleteIcon) deleteIcon.style.opacity = '0';
                if (reminderIcon) reminderIcon.style.opacity = '0';
            });
        });
    }

    /**
     * 手动触发提醒
     */
    async triggerManualReminder(itemId) {
        const item = await ModularStorage.getItem(itemId);
        if (!item) return;

        const module = this.modules[item.moduleId];
        if (!module || !module.reminderConfig?.enabled) return;

        // 发送消息给 background 触发提醒
        chrome.runtime.sendMessage({
            action: 'triggerManualReminder',
            itemId: itemId,
            moduleId: item.moduleId
        });

        // 视觉反馈
        const btn = document.querySelector(`.item-reminder-icon[data-id="${itemId}"]`);
        if (btn) {
            btn.style.background = 'rgba(102, 126, 234, 0.4)';
            setTimeout(() => {
                btn.style.background = 'rgba(102, 126, 234, 0.2)';
            }, 300);
        }
    }

    // =========================================
    // 模态框操作
    // =========================================

    /**
     * 打开新增模态框
     */
    async openAddModal() {
        const moduleId = this.currentTab;
        const module = this.modules[moduleId];
        if (!module) return;

        this.editingItem = { moduleId, item: null };
        document.getElementById('modalTitle').textContent = `添加 ${module.name}`;

        await this.renderFormBody(moduleId);
        document.getElementById('modalOverlay').classList.add('active');
    }

    /**
     * 打开编辑模态框
     */
    async openEditModal(itemId) {
        const item = await ModularStorage.getItem(itemId);
        if (!item) return;

        const module = this.modules[item.moduleId];
        if (!module) return;

        this.editingItem = { moduleId: item.moduleId, item };
        document.getElementById('modalTitle').textContent = `编辑 ${module.name}`;

        await this.renderFormBody(item.moduleId, item.data);
        document.getElementById('modalOverlay').classList.add('active');
    }

    /**
     * 渲染表单内容 (使用 CSS Grid 布局)
     */
    async renderFormBody(moduleId, data = {}) {
        const module = this.modules[moduleId];
        const modalBody = document.getElementById('modalBody');
        const columns = module.editLayout?.columns || 2;
        const editParts = module.editParts || module.parts || [];

        const formsHtml = editParts.map(partId => {
            // 处理占位符
            if (partId.startsWith('__spacer__')) {
                const config = (module.partConfig && module.partConfig[partId]) ? module.partConfig[partId] : {};
                const spacerWidth = Math.min(config.editWidth || 1, columns);
                return `<div style="grid-column: span ${spacerWidth}; min-height: 20px;"></div>`;
            }
            const part = this.parts[partId];
            if (!part) return '';
            const config = (module.partConfig && module.partConfig[partId]) ? module.partConfig[partId] : {};
            // 获取 Part 的宽度配置，默认根据类型设置
            const defaultWidth = (part.type === 'textarea') ? columns : 1;
            const editWidth = Math.min(config.editWidth || defaultWidth, columns);

            // 渲染输入框
            let formHtml = PartRenderer.renderInput(part, data[partId] || '', config);

            // 检查是否为提醒触发字段，如果是，添加快捷预设按钮
            const reminderConfig = module.reminderConfig || {};
            if (reminderConfig.enabled && reminderConfig.triggerField === partId) {
                const presets = reminderConfig.datePresets || [];
                if (presets.length > 0) {
                    const buttonsHtml = presets.map((preset, index) => {
                        // 构建 JSON 数据属性
                        const presetData = JSON.stringify({
                            type: preset.type || 'relative',
                            minutes: preset.minutes,
                            time: preset.time,
                            dayOffset: preset.dayOffset
                        }).replace(/"/g, '&quot;');

                        return `
                        <button type="button" class="btn-preset-time" data-preset="${presetData}"
                            style="padding: 2px 6px; font-size: 11px; margin-top: 4px; margin-right: 4px; 
                            background: rgba(102, 126, 234, 0.1); border: 1px solid rgba(102, 126, 234, 0.3); 
                            color: rgba(255,255,255,0.7); border-radius: 4px; cursor: pointer; transition: all 0.2s;">
                            ${preset.label}
                        </button>
                    `}).join('');

                    formHtml += `<div class="preset-container" data-target-part="${partId}" style="margin-top: 2px;">${buttonsHtml}</div>`;
                }
            }

            // 包装每个 Part 并设置 grid-column span
            return `<div style="grid-column: span ${editWidth};">${formHtml}</div>`;
        }).join('');

        // 使用 CSS Grid 容器
        modalBody.innerHTML = `
            <div style="display: grid; grid-template-columns: repeat(${columns}, 1fr); gap: 12px;">
                ${formsHtml}
            </div>
        `;

        // 绑定预设按钮事件
        modalBody.querySelectorAll('.btn-preset-time').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const preset = JSON.parse(e.target.dataset.preset);
                const container = e.target.closest('.preset-container');
                const partId = container.dataset.targetPart;
                // PartRenderer 生成的 input ID 为 part_{partId}
                const input = modalBody.querySelector(`#part_${partId}`);

                if (input) {
                    const now = new Date();
                    let targetTime = new Date(now);

                    if (preset.type === 'absolute') {
                        // 绝对时间模式
                        if (preset.time) {
                            const [hours, mins] = preset.time.split(':').map(Number);
                            targetTime.setHours(hours, mins, 0, 0);

                            // 处理跨天
                            if (preset.dayOffset) {
                                targetTime.setDate(targetTime.getDate() + preset.dayOffset);
                            }

                            // 如果设置的时间已经过了，并且没有显式指定 offset，是否要自动切到明天？
                            // 用户需求目前仅包含显式 offset 配置，所以暂不自动推断。
                            // 但如果用户只配了 09:00，且现在是 10:00，通常意味着"明天的09:00"。
                            // 不过这里既然有 dayOffset 配置，就严格按照配置来。
                        }
                    } else {
                        // 相对时间模式 (默认)
                        const minutes = parseInt(preset.minutes) || 0;
                        targetTime.setMinutes(targetTime.getMinutes() + minutes);
                    }

                    // 格式化为 datetime-local (YYYY-MM-DDTHH:mm)
                    const year = targetTime.getFullYear();
                    const month = String(targetTime.getMonth() + 1).padStart(2, '0');
                    const day = String(targetTime.getDate()).padStart(2, '0');
                    const hours = String(targetTime.getHours()).padStart(2, '0');
                    const mins = String(targetTime.getMinutes()).padStart(2, '0');

                    if (input.type === 'datetime-local') {
                        input.value = `${year}-${month}-${day}T${hours}:${mins}`;
                    } else if (input.type === 'date') {
                        input.value = `${year}-${month}-${day}`;
                    } else if (input.type === 'time') {
                        input.value = `${hours}:${mins}`;
                    }

                    // 视觉反馈
                    const originalBg = e.target.style.background;
                    const originalColor = e.target.style.color;
                    e.target.style.background = 'rgba(102, 126, 234, 0.4)';
                    e.target.style.color = 'white';
                    setTimeout(() => {
                        e.target.style.background = originalBg;
                        e.target.style.color = originalColor;
                    }, 200);

                    // 触发 input 和 change 事件，确保状态更新
                    input.dispatchEvent(new Event('input', { bubbles: true }));
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                }
            });
        });

        // 特殊处理 module-reference 类型，异步加载选项
        await this.loadReferenceOptions(moduleId);
    }

    /**
     * 加载引用类型的选项
     */
    async loadReferenceOptions(moduleId) {
        const module = this.modules[moduleId];
        const selects = document.querySelectorAll('#modalBody .ref-select');

        for (const select of selects) {
            const targetModuleId = select.dataset.moduleId;
            // 修正：从 name 属性获取 partId，因为之前代码中 parentElement 是 form-group
            const partId = select.name;
            const config = this.parts[partId]?.config || {};

            const options = await ModularStorage.getReferencableItems(targetModuleId, config.displayFields || ['title']);
            const currentValue = this.editingItem.item?.data[partId] || '';

            select.innerHTML = '<option value="">无关联</option>' + options.map(opt => `
                <option value="${opt.id}" ${opt.id === currentValue ? 'selected' : ''}>
                    ${this.escapeHtml(opt.display)}
                </option>
            `).join('');
        }
    }

    closeModal() {
        document.getElementById('modalOverlay').classList.remove('active');
        this.editingItem = null;
    }

    /**
     * 保存数据
     */
    async saveItem() {
        if (!this.editingItem) return;

        const { moduleId, item } = this.editingItem;
        const module = this.modules[moduleId];
        const data = {};

        // 收集所有 Part 的值
        document.querySelectorAll('#modalBody .form-group').forEach(container => {
            const partId = container.dataset.partId;
            data[partId] = PartRenderer.getValue(container);
        });

        try {
            if (item) {
                // 更新
                await ModularStorage.updateItem(item.id, data);
            } else {
                // 新增
                await ModularStorage.addItem(moduleId, data);
            }

            this.closeModal();
            this.renderItems();
            this.updateAllCounts();
        } catch (error) {
            alert('保存失败: ' + error.message);
        }
    }

    // =========================================
    // 删除操作
    // =========================================

    openDeleteModal(id) {
        this.deleteTarget = { id };
        document.getElementById('deleteModalOverlay').classList.add('active');
    }

    closeDeleteModal() {
        document.getElementById('deleteModalOverlay').classList.remove('active');
        this.deleteTarget = null;
    }

    async confirmDelete() {
        if (!this.deleteTarget) return;

        try {
            await ModularStorage.deleteItem(this.deleteTarget.id);
            this.closeDeleteModal();
            this.renderItems();
            this.updateAllCounts();
        } catch (error) {
            alert('删除失败: ' + error.message);
        }
    }

    // =========================================
    // 智能提取适配
    // =========================================

    async checkSmartExtraction() {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab || !tab.url) return;

        const rule = await ModularStorage.getMatchingRule(tab.url);
        if (!rule) {
            document.getElementById('smartExtractBanner').style.display = 'none';
            return;
        }

        const banner = document.getElementById('smartExtractBanner');
        banner.style.display = 'block';

        // 切换到规则对应的 Tab
        this.switchTab(rule.moduleId);

        // 请求数据提取
        chrome.tabs.sendMessage(tab.id, { action: 'extractData', rule }, (response) => {
            if (response && response.data) {
                this.updateBannerPreview(response.data, rule);
            }
        });

        // 绑定一键录入按钮
        const btn = document.getElementById('smartExtractBtn');
        btn.onclick = () => {
            if (this.lastExtractedData) {
                this.openAddModalWithData(rule.moduleId, this.lastExtractedData);
                banner.style.display = 'none';
            }
        };
    }

    updateBannerPreview(data, rule) {
        this.lastExtractedData = { ...data, sourceUrl: window.location.href };

        // 更新横幅中的预览输入框
        const previewFields = {
            'Title': 'title',
            'Status': 'status',
            'TargetDate': 'targetDate',
            'SourceUrl': 'sourceUrl'
        };

        for (const [idSuffix, dataKey] of Object.entries(previewFields)) {
            const el = document.getElementById(`extract${idSuffix}`);
            if (el) {
                el.value = data[dataKey] || '';
            }
        }
    }

    /**
     * 打开带预填数据的新增模态框
     */
    async openAddModalWithData(moduleId, data) {
        await this.openAddModal();
        // 填充表单
        const formGroups = document.querySelectorAll('#modalBody .form-group');
        formGroups.forEach(container => {
            const partId = container.dataset.partId;
            if (data[partId]) {
                const input = container.querySelector('.form-input');
                if (input) input.value = data[partId];
            }
        });
    }


    // =========================================
    // 工具函数
    // =========================================

    async updateAllCounts() {
        const enabledModules = await ModularStorage.getEnabledModules();
        for (const module of enabledModules) {
            const items = await ModularStorage.getItems({ moduleId: module.id });
            const countEl = document.getElementById(`count_${module.id}`);
            if (countEl) {
                // 如果是待办，展示待完成数量
                if (module.id === 'todo') {
                    const pendingCount = items.filter(i => !i.data.completed).length;
                    countEl.textContent = pendingCount;
                } else {
                    countEl.textContent = items.length;
                }
            }
        }
    }

    escapeHtml(text) {
        if (text === undefined || text === null) return '';
        const div = document.createElement('div');
        div.textContent = String(text);
        return div.innerHTML;
    }
}

// 初始化应用
document.addEventListener('DOMContentLoaded', () => {
    window.app = new TodoApp();
});
