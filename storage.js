/* =========================================
   智能待办管理 - 存储模块
   ========================================= */

const StorageManager = {
  // 数据类型
  TYPES: {
    TODO: 'todo',
    REQUIREMENT: 'requirement',
    NOTE: 'note'
  },

  // 初始化默认数据结构
  defaultData: {
    todos: [],
    requirements: [],
    notes: [],
    xpathRules: [],
    settings: {
      theme: 'dark',
      notifications: true,
      autoUpdate: false // 自动更新开关
    }
  },

  // 生成唯一ID
  generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
  },

  // 获取所有数据
  async getAllData() {
    return new Promise((resolve) => {
      chrome.storage.local.get(this.defaultData, (result) => {
        resolve(result);
      });
    });
  },

  // 保存所有数据
  async saveAllData(data) {
    return new Promise((resolve) => {
      chrome.storage.local.set(data, () => {
        resolve(true);
      });
    });
  },

  // =========================================
  // 待办事项 CRUD
  // =========================================

  async getTodos() {
    const data = await this.getAllData();
    return data.todos || [];
  },

  async addTodo(todo) {
    const data = await this.getAllData();
    const newTodo = {
      id: this.generateId(),
      type: this.TYPES.TODO,
      title: todo.title || '',
      description: todo.description || '',
      priority: todo.priority || 'low',
      dueDate: todo.dueDate || null,
      completed: false,
      tags: todo.tags || [],
      createdAt: new Date().toISOString(),
      reminder: todo.reminder || { enabled: false, time: null },
      requirementId: todo.requirementId || null
    };
    data.todos.push(newTodo);
    await this.saveAllData(data);
    return newTodo;
  },

  async updateTodo(id, updates) {
    const data = await this.getAllData();
    const index = data.todos.findIndex(t => t.id === id);
    if (index !== -1) {
      data.todos[index] = { ...data.todos[index], ...updates };
      await this.saveAllData(data);
      return data.todos[index];
    }
    return null;
  },

  async deleteTodo(id) {
    const data = await this.getAllData();
    data.todos = data.todos.filter(t => t.id !== id);
    await this.saveAllData(data);
    return true;
  },

  async toggleTodoComplete(id) {
    const data = await this.getAllData();
    const todo = data.todos.find(t => t.id === id);
    if (todo) {
      todo.completed = !todo.completed;
      await this.saveAllData(data);
      return todo;
    }
    return null;
  },

  async reorderTodos(todoIds) {
    const data = await this.getAllData();
    const orderedTodos = todoIds.map(id => data.todos.find(t => t.id === id)).filter(Boolean);
    data.todos = orderedTodos;
    await this.saveAllData(data);
    return data.todos;
  },

  // =========================================
  // 需求管理 CRUD
  // =========================================

  async getRequirements() {
    const data = await this.getAllData();
    return data.requirements || [];
  },

  async addRequirement(requirement) {
    const data = await this.getAllData();
    const newReq = {
      id: this.generateId(),
      type: this.TYPES.REQUIREMENT,
      title: requirement.title || '',
      description: requirement.description || '',
      status: requirement.status || 'pending',
      priority: requirement.priority || 'medium',
      targetDate: requirement.targetDate || null,
      sourceUrl: requirement.sourceUrl || '',
      assignee: requirement.assignee || '',
      tags: requirement.tags || [],
      createdAt: new Date().toISOString()
    };
    data.requirements.push(newReq);
    await this.saveAllData(data);
    return newReq;
  },

  async updateRequirement(id, updates) {
    const data = await this.getAllData();
    const index = data.requirements.findIndex(r => r.id === id);
    if (index !== -1) {
      data.requirements[index] = { ...data.requirements[index], ...updates };
      await this.saveAllData(data);
      return data.requirements[index];
    }
    return null;
  },

  async deleteRequirement(id) {
    const data = await this.getAllData();
    data.requirements = data.requirements.filter(r => r.id !== id);
    await this.saveAllData(data);
    return true;
  },

  async updateRequirementStatus(id, status) {
    return this.updateRequirement(id, { status });
  },

  // =========================================
  // 快速笔记 CRUD
  // =========================================

  async getNotes() {
    const data = await this.getAllData();
    return data.notes || [];
  },

  async addNote(note) {
    const data = await this.getAllData();
    const newNote = {
      id: this.generateId(),
      type: this.TYPES.NOTE,
      content: note.content || '',
      sourceUrl: note.sourceUrl || '',
      sourceTitle: note.sourceTitle || '',
      tags: note.tags || [],
      createdAt: new Date().toISOString()
    };
    data.notes.push(newNote);
    await this.saveAllData(data);
    return newNote;
  },

  async updateNote(id, updates) {
    const data = await this.getAllData();
    const index = data.notes.findIndex(n => n.id === id);
    if (index !== -1) {
      data.notes[index] = { ...data.notes[index], ...updates };
      await this.saveAllData(data);
      return data.notes[index];
    }
    return null;
  },

  async deleteNote(id) {
    const data = await this.getAllData();
    data.notes = data.notes.filter(n => n.id !== id);
    await this.saveAllData(data);
    return true;
  },

  // =========================================
  // XPath 规则管理
  // =========================================

  async getXPathRules() {
    const data = await this.getAllData();
    return data.xpathRules || [];
  },

  async addXPathRule(rule) {
    const data = await this.getAllData();
    const newRule = {
      id: this.generateId(),
      name: rule.name || '',
      urlPattern: rule.urlPattern || '',
      extractRules: rule.extractRules || { title: '', targetDate: '', status: '' },
      enabled: rule.enabled !== false,
      createdAt: new Date().toISOString()
    };
    data.xpathRules.push(newRule);
    await this.saveAllData(data);
    return newRule;
  },

  async updateXPathRule(id, updates) {
    const data = await this.getAllData();
    const index = data.xpathRules.findIndex(r => r.id === id);
    if (index !== -1) {
      data.xpathRules[index] = { ...data.xpathRules[index], ...updates };
      await this.saveAllData(data);
      return data.xpathRules[index];
    }
    return null;
  },

  async deleteXPathRule(id) {
    const data = await this.getAllData();
    data.xpathRules = data.xpathRules.filter(r => r.id !== id);
    await this.saveAllData(data);
    return true;
  },

  async getMatchingRule(url) {
    const rules = await this.getXPathRules();
    return rules.find(rule => {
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
  },

  // 默认规则 - SendPM需求页
  defaultRule: {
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
  },

  async getMatchingRuleOrDefault(url) {
    // 先尝试匹配用户自定义规则
    const customRule = await this.getMatchingRule(url);
    if (customRule) return customRule;

    // 检查是否匹配默认规则
    if (url.includes('sendpm.sendinfo.nb') && url.includes('/requirement/detail')) {
      return this.defaultRule;
    }

    return null;
  },

  async initDefaultRuleIfNeeded() {
    const rules = await this.getXPathRules();
    const hasDefaultRule = rules.some(r => r.id === 'default-sendpm' || r.isDefault);

    if (!hasDefaultRule && rules.length === 0) {
      // 添加默认规则到存储
      const data = await this.getAllData();
      data.xpathRules.push({
        ...this.defaultRule,
        createdAt: new Date().toISOString()
      });
      await this.saveAllData(data);
    }
  },

  // =========================================
  // 设置管理
  // =========================================

  async getSettings() {
    const data = await this.getAllData();
    return data.settings || this.defaultData.settings;
  },

  async updateSettings(settings) {
    const data = await this.getAllData();
    data.settings = { ...data.settings, ...settings };
    await this.saveAllData(data);
    return data.settings;
  },

  // =========================================
  // 搜索功能
  // =========================================

  async search(query, types = ['todo', 'requirement', 'note']) {
    const data = await this.getAllData();
    const results = [];
    const lowerQuery = query.toLowerCase();

    if (types.includes('todo')) {
      data.todos.forEach(todo => {
        if (todo.title.toLowerCase().includes(lowerQuery) ||
          todo.description.toLowerCase().includes(lowerQuery) ||
          todo.tags.some(t => t.toLowerCase().includes(lowerQuery))) {
          results.push({ ...todo, type: 'todo' });
        }
      });
    }

    if (types.includes('requirement')) {
      data.requirements.forEach(req => {
        if (req.title.toLowerCase().includes(lowerQuery) ||
          req.description.toLowerCase().includes(lowerQuery) ||
          req.tags.some(t => t.toLowerCase().includes(lowerQuery))) {
          results.push({ ...req, type: 'requirement' });
        }
      });
    }

    if (types.includes('note')) {
      data.notes.forEach(note => {
        if (note.content.toLowerCase().includes(lowerQuery) ||
          note.tags.some(t => t.toLowerCase().includes(lowerQuery))) {
          results.push({ ...note, type: 'note' });
        }
      });
    }

    return results;
  },

  // =========================================
  // 数据统计
  // =========================================

  async getStats() {
    const data = await this.getAllData();
    return {
      todos: {
        total: data.todos.length,
        completed: data.todos.filter(t => t.completed).length,
        pending: data.todos.filter(t => !t.completed).length
      },
      requirements: {
        total: data.requirements.length,
        pending: data.requirements.filter(r => r.status === 'pending').length,
        inProgress: data.requirements.filter(r => r.status === 'in-progress').length,
        completed: data.requirements.filter(r => r.status === 'completed').length
      },
      notes: {
        total: data.notes.length
      }
    };
  }
};

// 导出供其他模块使用
if (typeof module !== 'undefined' && module.exports) {
  module.exports = StorageManager;
}
