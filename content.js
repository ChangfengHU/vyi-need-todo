/* =========================================
   智能待办管理 - 内容脚本
   注入到匹配的页面中，实现智能录入功能
   ========================================= */

(function () {
    'use strict';

    let currentRule = null;
    let quickAddButton = null;

    // 监听来自后台脚本的消息
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message.action === 'showQuickAddButton') {
            currentRule = message.rule;
            showQuickAddButton();
            sendResponse({ success: true });
        } else if (message.action === 'extractData') {
            const data = extractData(message.rule);
            sendResponse({ data });
        }
    });

    // 页面加载完成后检查是否匹配规则
    window.addEventListener('load', () => {
        chrome.runtime.sendMessage(
            { action: 'checkUrl', url: window.location.href },
            (response) => {
                if (response && response.matched) {
                    currentRule = response.rule;
                    showQuickAddButton();
                }
            }
        );
    });

    // 显示快速录入按钮 (合并到悬浮球)
    function showQuickAddButton() {
        if (floatingBall) {
            const reqBtn = floatingBall.querySelector('[data-action="requirement"]');
            if (reqBtn) {
                reqBtn.style.display = 'flex';
                // 标记有可用规则，用于样式调整等
                floatingBall.classList.add('has-requirement-action');
            }
        }
        // 尝试自动更新
        autoUpdateRequirementIfEnabled();
    }

    // 检查并执行自动更新
    async function autoUpdateRequirementIfEnabled() {
        if (!currentRule) return;

        try {
            const { settings } = await chrome.storage.local.get('settings');
            if (!settings || !settings.autoUpdate) return;

            const data = extractData(currentRule);
            data.sourceUrl = window.location.href;

            // 如果连标题都提取不到（或者该模块的主字段），说明可能页面没加载好，跳过
            const titleValue = data.title || Object.values(data)[0];
            if (!titleValue) return;

            const { requirements } = await chrome.storage.local.get('requirements');
            // 安全检查
            if (!requirements) return;

            const existingIndex = requirements.findIndex(r => r.sourceUrl === data.sourceUrl);
            if (existingIndex !== -1) {
                const existing = requirements[existingIndex];
                const newStatus = mapStatus(data.status);

                // 检查是否有变化
                const hasChanges = existing.title !== data.title ||
                    existing.status !== newStatus ||
                    existing.targetDate !== data.targetDate;

                if (hasChanges) {
                    requirements[existingIndex] = {
                        ...existing,
                        title: data.title,
                        status: newStatus,
                        targetDate: data.targetDate,
                        description: existing.description + `\n[${new Date().toLocaleString()} 自动更新] 状态: ${data.status}, 目标: ${data.targetDate}`,
                        updatedAt: new Date().toISOString()
                    };

                    await chrome.storage.local.set({ requirements });
                    showSuccessToast('✅ 需求信息已自动更新');
                }
            }
        } catch (e) {
            console.error('自动更新失败:', e);
        }
    }

    // (原 handleQuickAdd, extractData, evaluateXPath, parseDate, showPreviewModal, saveRequirement, showSuccessToast, generateId, escapeHtml 逻辑保持不变)

    // 处理快速录入
    async function handleQuickAdd() {
        // 即使没有规则也允许手动录入
        const extractRules = currentRule ? currentRule.extractRules : {};
        const extractedData = extractData(extractRules);
        extractedData.sourceUrl = window.location.href;

        // 显示提取结果预览
        showPreviewModal(extractedData);
    }

    // 使用XPath提取数据 (支持新旧格式)
    function extractData(rule) {
        const data = {};
        const mappings = rule.partMappings || rule.extractRules || {};

        for (const [partId, config] of Object.entries(mappings)) {
            let value = '';
            if (typeof config === 'string') {
                // 兼容旧格式 rule.extractRules.title = "xpath"
                value = evaluateXPath(config);
            } else if (config.xpath) {
                value = evaluateXPath(config.xpath) || config.fallback || '';
            }
            data[partId] = value;
        }

        return data;
    }

    // 执行XPath查询
    function evaluateXPath(xpath) {
        try {
            const result = document.evaluate(
                xpath,
                document,
                null,
                XPathResult.FIRST_ORDERED_NODE_TYPE,
                null
            );

            if (result.singleNodeValue) {
                return result.singleNodeValue.textContent.trim();
            }
            return '';
        } catch (error) {
            console.error('XPath执行失败:', xpath, error);
            return '';
        }
    }

    // 解析日期文本
    function parseDate(dateText) {
        if (!dateText) return '';

        // 尝试多种日期格式
        const patterns = [
            // 2026-01-15
            /(\d{4})-(\d{1,2})-(\d{1,2})/,
            // 2026/01/15
            /(\d{4})\/(\d{1,2})\/(\d{1,2})/,
            // 01-15
            /(\d{1,2})-(\d{1,2})/,
            // 1月15日
            /(\d{1,2})月(\d{1,2})日/
        ];

        for (const pattern of patterns) {
            const match = dateText.match(pattern);
            if (match) {
                if (match.length === 4) {
                    // 完整日期
                    return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
                } else if (match.length === 3) {
                    // 只有月日，使用当前年份
                    const year = new Date().getFullYear();
                    return `${year}-${match[1].padStart(2, '0')}-${match[2].padStart(2, '0')}`;
                }
            }
        }

        return '';
    }

    // 显示预览模态框
    function showPreviewModal(data) {
        // 移除已存在的模态框
        const existingModal = document.getElementById('smart-todo-preview-modal');
        if (existingModal) {
            existingModal.remove();
        }

        // 检查是否存在
        chrome.storage.local.get('requirements', (result) => {
            const requirements = result.requirements || [];
            const existing = requirements.find(r => r.sourceUrl === data.sourceUrl && data.sourceUrl);
            const isUpdate = !!existing;

            const modal = document.createElement('div');
            modal.id = 'smart-todo-preview-modal';
            modal.innerHTML = `
      <div class="smart-todo-modal-overlay">
        <div class="smart-todo-modal">
          <div class="smart-todo-modal-header">
            <h3>📥 ${currentRule ? '智能录入需求' : '录入需求'}</h3>
            <button class="smart-todo-modal-close">&times;</button>
          </div>
          <div class="smart-todo-modal-body">
            <div class="smart-todo-form-group">
              <label>需求标题</label>
              <input type="text" id="smart-todo-title" value="${escapeHtml(data.title || (existing ? existing.title : ''))}" placeholder="请输入需求标题">
            </div>
            <div class="smart-todo-form-group">
              <label>状态</label>
              <input type="text" id="smart-todo-status" value="${escapeHtml(data.status || '待开发')}" placeholder="例如：待开发、开发中">
            </div>
            <div class="smart-todo-form-group">
              <label>上线目标</label>
              <input type="text" id="smart-todo-target-date" value="${escapeHtml(data.targetDate || (existing ? existing.targetDate : ''))}" placeholder="请输入上线目标">
            </div>
            <div class="smart-todo-form-group">
              <label>来源链接</label>
              <input type="text" id="smart-todo-source-url" value="${escapeHtml(data.sourceUrl || '')}" readonly>
            </div>
            ${!data.title && currentRule ? `
              <div class="smart-todo-warning">
                ⚠️ 未能自动提取标题，请手动输入
              </div>
            ` : ''}
             ${isUpdate ? `
              <div class="smart-todo-warning" style="background: #e8f5e9; color: #2e7d32; border-color: #c8e6c9;">
                ℹ️ 检测到已存在此需求，将执行更新操作
              </div>
            ` : ''}
          </div>
          <div class="smart-todo-modal-footer">
            <button class="smart-todo-btn smart-todo-btn-secondary" id="smart-todo-cancel">取消</button>
            <button class="smart-todo-btn smart-todo-btn-primary" id="smart-todo-confirm">
                ${isUpdate ? '更新需求' : '录入需求'}
            </button>
          </div>
        </div>
      </div>
    `;

            document.body.appendChild(modal);

            // 绑定事件
            modal.querySelector('.smart-todo-modal-close').addEventListener('click', () => modal.remove());
            modal.querySelector('#smart-todo-cancel').addEventListener('click', () => modal.remove());
            modal.querySelector('.smart-todo-modal-overlay').addEventListener('click', (e) => {
                if (e.target.classList.contains('smart-todo-modal-overlay')) {
                    modal.remove();
                }
            });

            modal.querySelector('#smart-todo-confirm').addEventListener('click', () => {
                const finalData = {
                    title: document.getElementById('smart-todo-title').value,
                    status: document.getElementById('smart-todo-status').value,
                    targetDate: document.getElementById('smart-todo-target-date').value,
                    sourceUrl: document.getElementById('smart-todo-source-url').value
                };

                if (!finalData.title.trim()) {
                    alert('请输入需求标题');
                    return;
                }

                // 保存需求
                saveRequirement(finalData);
                modal.remove();
                showSuccessToast(isUpdate ? '✅ 需求已更新' : '✅ 需求已录入');
            });

            // 聚焦标题输入框
            setTimeout(() => {
                modal.querySelector('#smart-todo-title').focus();
            }, 100);
        });
    }

    // 保存需求到存储 (自动覆盖)
    async function saveRequirement(data) {
        try {
            const result = await chrome.storage.local.get('requirements');
            const requirements = result.requirements || [];

            const existingIndex = requirements.findIndex(r => r.sourceUrl === data.sourceUrl && data.sourceUrl);

            if (existingIndex !== -1) {
                // 更新
                const existing = requirements[existingIndex];
                requirements[existingIndex] = {
                    ...existing,
                    title: data.title,
                    targetDate: data.targetDate, // update target date
                    status: mapStatus(data.status), // map status text to enum
                    description: existing.description + `\n[${new Date().toLocaleString()} 更新] 状态: ${data.status}, 目标: ${data.targetDate}`,
                    updatedAt: new Date().toISOString()
                };
            } else {
                // 新增
                const newReq = {
                    id: generateId(),
                    type: 'requirement',
                    title: data.title,
                    description: `原始状态: ${data.status}\n上线目标: ${data.targetDate}`,
                    status: mapStatus(data.status),
                    priority: 'medium',
                    targetDate: data.targetDate || null,
                    sourceUrl: data.sourceUrl || '',
                    assignee: '',
                    tags: ['快速录入'],
                    createdAt: new Date().toISOString()
                };
                requirements.push(newReq);
            }

            await chrome.storage.local.set({ requirements });
        } catch (error) {
            console.error('保存需求失败:', error);
            alert('保存失败，请重试');
        }
    }

    function mapStatus(text) {
        if (!text) return 'pending';
        if (text.includes('完成') || text.includes('上线')) return 'completed';
        if (text.includes('开发') || text.includes('进行') || text.includes('设计') || text.includes('测')) return 'in-progress';
        return 'pending';
    }

    // 显示成功提示
    function showSuccessToast() {
        const toast = document.createElement('div');
        toast.className = 'smart-todo-toast';
        toast.innerHTML = '✅ 需求已成功录入';
        document.body.appendChild(toast);

        setTimeout(() => {
            toast.classList.add('show');
        }, 10);

        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 300);
        }, 2000);
    }

    // 生成唯一ID
    function generateId() {
        return Date.now().toString(36) + Math.random().toString(36).substr(2);
    }

    // HTML转义
    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    // =========================================
    // 文本选择录入功能
    // =========================================

    let textSelectionButton = null;
    let selectedText = '';

    // 监听文本选择
    document.addEventListener('mouseup', handleTextSelection);
    document.addEventListener('keyup', handleTextSelection);

    function handleTextSelection(e) {
        // 延迟执行以确保选择已完成
        setTimeout(() => {
            // 如果是点击我们的UI，不做任何处理 (保留现有状态)
            if (isClickOnOurUI(e.target)) return;

            const selection = window.getSelection();
            const text = selection.toString().trim();

            console.log('SmartTodo: Selection detected:', text.length, 'chars');

            if (text.length > 0) {
                selectedText = text;
                showTextSelectionButton(e);
            } else {
                hideTextSelectionButton();
            }
        }, 10);
    }

    // 检查是否点击在我们的UI元素上
    function isClickOnOurUI(target) {
        if (target.nodeType === 3) target = target.parentElement; // Handle text nodes
        if (!target || !target.closest) return false;

        return target.closest('#smart-todo-float-ball') ||
            target.closest('#smart-todo-text-selection') ||
            target.closest('#smart-todo-preview-modal') ||
            target.closest('#smart-todo-generic-modal');
    }

    // (原 showTextSelectionButton, hideTextSelectionButton, handleSaveToNote, saveNote, showErrorToast 逻辑保持不变)

    // ... (rest of the file until the end)



    // 可以在所有框架中运行的逻辑 (如文本选择) 保持在上方注册

    // 显示文本选择按钮
    function showTextSelectionButton(e) {
        if (!textSelectionButton) {
            textSelectionButton = document.createElement('div');
            textSelectionButton.id = 'smart-todo-text-selection';
            textSelectionButton.style.position = 'absolute';
            textSelectionButton.style.zIndex = '2147483647';
            textSelectionButton.innerHTML = `
                <div class="smart-todo-selection-btn">
                    <span class="smart-todo-selection-icon">📝</span>
                    <span class="smart-todo-selection-text">保存笔记</span>
                </div>
            `;
            document.body.appendChild(textSelectionButton);

            // 防止按钮点击触发文本取消选择
            textSelectionButton.addEventListener('mousedown', (e) => {
                e.preventDefault();
                e.stopPropagation();
            });

            textSelectionButton.querySelector('.smart-todo-selection-btn').addEventListener('click', handleSaveToNote);
        }

        const selection = window.getSelection();
        if (selection.rangeCount > 0) {
            const range = selection.getRangeAt(0);
            const rect = range.getBoundingClientRect();

            // 计算位置（居中显示在选区上方）
            const top = rect.top + window.scrollY - 45;
            const left = rect.left + window.scrollX + (rect.width / 2);

            textSelectionButton.style.setProperty('top', `${Math.max(0, top)}px`, 'important');
            textSelectionButton.style.setProperty('left', `${left}px`, 'important');
            textSelectionButton.style.setProperty('display', 'block', 'important');
            textSelectionButton.style.setProperty('z-index', '2147483647', 'important');
            console.log('SmartTodo: Showing button at', top, left);
        }
    }

    // 隐藏文本选择按钮
    function hideTextSelectionButton() {
        if (textSelectionButton) {
            textSelectionButton.style.display = 'none';
        }
    }

    // 处理保存笔记
    async function handleSaveToNote(e) {
        e.preventDefault();
        e.stopPropagation();

        if (!selectedText) return;

        const noteData = {
            content: selectedText,
            sourceUrl: window.location.href,
            sourceTitle: document.title
        };

        await saveNote(noteData);
        hideTextSelectionButton();
        window.getSelection().removeAllRanges();
    }

    // 保存笔记到存储
    async function saveNote(data) {
        try {
            const result = await chrome.storage.local.get('notes');
            const notes = result.notes || [];

            const newNote = {
                id: generateId(),
                content: data.content,
                sourceUrl: data.sourceUrl,
                sourceTitle: data.sourceTitle,
                createdAt: new Date().toISOString(),
                tags: ['快速摘录']
            };

            notes.unshift(newNote); // 新笔记排前面
            await chrome.storage.local.set({ notes });

            showSuccessToast('✅ 笔记已保存');
        } catch (error) {
            console.error('保存笔记失败:', error);
            showErrorToast('保存失败，请重试');
        }
    }

    function showErrorToast(message) {
        const toast = document.createElement('div');
        toast.className = 'smart-todo-toast smart-todo-toast-error';
        toast.innerHTML = message;
        document.body.appendChild(toast);

        setTimeout(() => toast.classList.add('show'), 10);
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 300);
        }, 2000);
    }

    // =========================================
    // 全局悬浮球功能
    // =========================================

    let floatingBall = null;
    let isDragging = false;
    let dragStartTime = 0;

    // 创建悬浮球
    function createFloatingBall() {
        if (floatingBall) return;

        floatingBall = document.createElement('div');
        floatingBall.id = 'smart-todo-float-ball';
        floatingBall.innerHTML = `
            <div class="smart-todo-ball-content">
                <span class="smart-todo-ball-icon">✨</span>
            </div>
            <div class="smart-todo-ball-menu">
                <button class="smart-todo-menu-item" data-action="requirement" title="录入需求">
                    <span>📥</span>
                </button>
                <button class="smart-todo-menu-item" data-action="todo" title="添加待办">
                    <span>📅</span>
                </button>
                <button class="smart-todo-menu-item" data-action="note" title="添加笔记">
                    <span>📝</span>
                </button>
            </div>
        `;

        document.body.appendChild(floatingBall);
        floatingBall.classList.add('has-requirement-action');

        // 如果页面加载时已经匹配了规则，显示按钮(视觉提示)
        if (currentRule) {
            showQuickAddButton();
        }

        // 绑定事件
        const ballContent = floatingBall.querySelector('.smart-todo-ball-content');

        ballContent.addEventListener('click', (e) => {
            if (Date.now() - dragStartTime < 200) { // 点击而非拖拽
                floatingBall.classList.toggle('expanded');
            }
        });

        // 菜单点击
        floatingBall.querySelectorAll('.smart-todo-menu-item').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const action = btn.dataset.action;
                if (action === 'todo') {
                    showQuickTodoModal();
                } else if (action === 'note') {
                    showQuickNoteModal();
                } else if (action === 'requirement') {
                    handleQuickAdd();
                }
                floatingBall.classList.remove('expanded');
            });
        });

        // 简单的拖拽支持
        let startX, startY, initialLeft, initialTop;

        floatingBall.addEventListener('mousedown', (e) => {
            if (e.target.closest('.smart-todo-ball-menu')) return;
            isDragging = true;
            dragStartTime = Date.now();
            startX = e.clientX;
            startY = e.clientY;
            const rect = floatingBall.getBoundingClientRect();
            initialLeft = rect.left;
            initialTop = rect.top;

            // 防止选中文本
            e.preventDefault();
        });

        document.addEventListener('mousemove', (e) => {
            if (!isDragging) return;
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;

            floatingBall.style.left = `${initialLeft + dx}px`;
            floatingBall.style.top = `${initialTop + dy}px`;
            floatingBall.style.bottom = 'auto';
            floatingBall.style.right = 'auto';
        });

        document.addEventListener('mouseup', () => {
            isDragging = false;
        });
    }

    // 显示快速待办模态框
    function showQuickTodoModal() {
        showModal('添加待办', `
            <div class="smart-todo-form-group">
              <label>待办标题</label>
              <input type="text" id="smart-todo-title" placeholder="要做什么？">
            </div>
            <div class="smart-todo-form-group">
              <label>截止时间</label>
              <input type="datetime-local" id="smart-todo-due-date">
            </div>
            <div class="smart-todo-form-group">
                <div class="smart-todo-shortcuts">
                    <button type="button" data-add="30">30分钟后</button>
                    <button type="button" data-add="60">1小时后</button>
                    <button type="button" data-time="tomorrow">明天</button>
                </div>
            </div>
        `, async (modal) => {
            const title = modal.querySelector('#smart-todo-title').value.trim();
            const dueDate = modal.querySelector('#smart-todo-due-date').value;

            if (!title) {
                alert('请输入标题');
                return false;
            }

            const todoData = {
                title,
                dueDate: dueDate || null,
                reminder: { enabled: !!dueDate, time: dueDate || null } // 自动开启提醒
            };

            await saveTodo(todoData);
            return true;
        }, (modal) => {
            // 绑定快捷时间按钮
            modal.querySelectorAll('.smart-todo-shortcuts button').forEach(btn => {
                btn.addEventListener('click', () => {
                    const now = new Date();
                    let targetDate;

                    if (btn.dataset.add) {
                        targetDate = new Date(now.getTime() + parseInt(btn.dataset.add) * 60000);
                    } else if (btn.dataset.time === 'tomorrow') {
                        targetDate = new Date(now);
                        targetDate.setDate(targetDate.getDate() + 1);
                        targetDate.setHours(9, 0, 0, 0);
                    }

                    if (targetDate) {
                        const year = targetDate.getFullYear();
                        const month = String(targetDate.getMonth() + 1).padStart(2, '0');
                        const day = String(targetDate.getDate()).padStart(2, '0');
                        const hours = String(targetDate.getHours()).padStart(2, '0');
                        const minutes = String(targetDate.getMinutes()).padStart(2, '0');
                        modal.querySelector('#smart-todo-due-date').value = `${year}-${month}-${day}T${hours}:${minutes}`;
                    }
                });
            });
            modal.querySelector('#smart-todo-title').focus();
        });
    }

    // 显示快速笔记模态框
    function showQuickNoteModal() {
        const selection = window.getSelection().toString().trim();

        showModal('添加笔记', `
            <div class="smart-todo-form-group">
              <label>笔记内容</label>
              <textarea id="smart-todo-content" placeholder="记录想法..." style="height: 100px; width: 100%; border: 1px solid #ddd; border-radius: 4px; padding: 8px;">${escapeHtml(selection)}</textarea>
            </div>
            <div class="smart-todo-form-group">
              <label>来源链接</label>
              <input type="text" value="${escapeHtml(window.location.href)}" readonly style="background: #f5f5f5;">
            </div>
        `, async (modal) => {
            const content = modal.querySelector('#smart-todo-content').value.trim();

            if (!content) {
                alert('请输入笔记内容');
                return false;
            }

            const noteData = {
                content,
                sourceUrl: window.location.href,
                sourceTitle: document.title
            };

            await saveNote(noteData);
            return true;
        }, (modal) => {
            modal.querySelector('#smart-todo-content').focus();
        });
    }

    // 通用模态框函数
    function showModal(title, contentHtml, onConfirm, onShow) {
        const existingModal = document.getElementById('smart-todo-generic-modal');
        if (existingModal) existingModal.remove();

        const modal = document.createElement('div');
        modal.id = 'smart-todo-generic-modal';
        modal.innerHTML = `
          <div class="smart-todo-modal-overlay">
            <div class="smart-todo-modal">
              <div class="smart-todo-modal-header">
                <h3>${escapeHtml(title)}</h3>
                <button class="smart-todo-modal-close">&times;</button>
              </div>
              <div class="smart-todo-modal-body">
                ${contentHtml}
              </div>
              <div class="smart-todo-modal-footer">
                <button class="smart-todo-btn smart-todo-btn-secondary" id="smart-todo-cancel">取消</button>
                <button class="smart-todo-btn smart-todo-btn-primary" id="smart-todo-confirm">保存</button>
              </div>
            </div>
          </div>
        `;

        document.body.appendChild(modal);

        // 绑定事件
        const close = () => modal.remove();

        modal.querySelector('.smart-todo-modal-close').addEventListener('click', close);
        modal.querySelector('#smart-todo-cancel').addEventListener('click', close);
        modal.querySelector('.smart-todo-modal-overlay').addEventListener('click', (e) => {
            if (e.target.classList.contains('smart-todo-modal-overlay')) close();
        });

        modal.querySelector('#smart-todo-confirm').addEventListener('click', async () => {
            const success = await onConfirm(modal);
            if (success) {
                close();
                showSuccessToast('✅ 保存成功');
            }
        });

        if (onShow) onShow(modal);
    }

    // 保存待办到存储 (复制自 storage.js 逻辑)
    async function saveTodo(data) {
        try {
            const result = await chrome.storage.local.get(['todos']);
            const todos = result.todos || [];

            const newTodo = {
                id: generateId(),
                type: 'todo',
                title: data.title,
                description: '',
                priority: 'medium',
                dueDate: data.dueDate,
                completed: false,
                tags: ['快速录入'],
                createdAt: new Date().toISOString(),
                reminder: data.reminder || { enabled: false, time: null }
            };

            todos.push(newTodo);
            await chrome.storage.local.set({ todos });

            // 设置提醒
            if (newTodo.reminder.enabled && newTodo.reminder.time) {
                chrome.runtime.sendMessage({
                    action: 'setReminder',
                    data: {
                        id: newTodo.id,
                        title: newTodo.title,
                        time: newTodo.reminder.time
                    }
                });
            }
        } catch (error) {
            console.error('保存待办失败:', error);
            alert('保存失败，请重试');
            throw error;
        }
    }

    // 初始化
    // 初始化
    // 仅在顶层窗口显示悬浮球
    if (window === window.top) {
        createFloatingBall();
    }

})();
