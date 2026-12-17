// State
let deviceTree = [];
let registerCache = {};
let openTabs = [];
let activeTab = null;
let activeModbusTableTarget = null;
// Changes are persisted immediately on edit.
let expandedNodes = new Set(); // 存储展开的节点ID
let importInProgress = false;
let selectedTreeKey = null;
const MODBUS_CATEGORY_STORAGE_KEY = 'modbusCustomCategories.v1';
let customModbusCategories = loadCustomModbusCategories();

// API functions
const api = {
    async getTree() {
        const res = await fetch('/api/connections/tree');
        return res.json();
    },
    async createConnection(data) {
        const res = await fetch('/api/connections', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(data)
        });
        if (!res.ok) throw await res.json();
        return res.json();
    },
    async updateConnection(id, data) {
        const res = await fetch(`/api/connections/${id}`, {
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(data)
        });
        if (!res.ok) throw await res.json();
        return res.json();
    },
    async deleteConnection(id) {
        const res = await fetch(`/api/connections/${id}`, {method: 'DELETE'});
        if (!res.ok) throw await res.json();
    },
    async getPrivateProtocol(connId) {
        const res = await fetch(`/api/connections/${connId}/private-protocol`);
        if (!res.ok) throw await res.json();
        return res.json();
    },
    async savePrivateProtocol(connId, data) {
        const res = await fetch(`/api/connections/${connId}/private-protocol`, {
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(data)
        });
        if (!res.ok) throw await res.json();
        return res.json();
    },
    async createSlave(connId, data) {
        const res = await fetch(`/api/connections/${connId}/slaves`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(data)
        });
        if (!res.ok) throw await res.json();
        return res.json();
    },
    async updateSlave(connId, slaveId, data) {
        const res = await fetch(`/api/connections/${connId}/slaves/${slaveId}`, {
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(data)
        });
        if (!res.ok) throw await res.json();
        return res.json();
    },
    async deleteSlave(connId, slaveId) {
        const res = await fetch(`/api/connections/${connId}/slaves/${slaveId}`, {method: 'DELETE'});
        if (!res.ok) throw await res.json();
    },
    async getRegisters(connId, slaveId) {
        const res = await fetch(`/api/connections/${connId}/slaves/${slaveId}/registers`);
        return res.json();
    },
    async getRegister(connId, slaveId, regId) {
        const res = await fetch(`/api/connections/${connId}/slaves/${slaveId}/registers/${regId}`);
        if (!res.ok) throw await res.json();
        return res.json();
    },
    async createRegister(connId, slaveId, data) {
        const res = await fetch(`/api/connections/${connId}/slaves/${slaveId}/registers`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(data)
        });
        if (!res.ok) throw await res.json();
        return res.json();
    },
    async updateRegister(connId, slaveId, regId, data) {
        const res = await fetch(`/api/connections/${connId}/slaves/${slaveId}/registers/${regId}`, {
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(data)
        });
        if (!res.ok) throw await res.json();
        return res.json();
    },
    async deleteRegister(connId, slaveId, regId) {
        const res = await fetch(`/api/connections/${connId}/slaves/${slaveId}/registers/${regId}`, {method: 'DELETE'});
        if (!res.ok) throw await res.json();
    }
};

// Register type helpers
const regTypes = [
    {title: '01线圈Coils', range: '[00001-09999]', fc: 1, min: 1, max: 9999},
    {title: '02离散输入Discrete Inputs', range: '[10001-19999]', fc: 2, min: 10001, max: 19999},
    {title: '04输入寄存器Input Registers', range: '[30001-39999]', fc: 4, min: 30001, max: 39999},
    {title: '03保持寄存器Holding Registers', range: '[40001-105536]', fc: 3, min: 40001, max: 105536}
];

const regTypeLabels = {
    1: {cn: '线圈', en: 'Coil'},
    2: {cn: '离散输入', en: 'Discrete Input'},
    3: {cn: '保持寄存器', en: 'Holding Register'},
    4: {cn: '输入寄存器', en: 'Input Register'}
};

function formatRegTypeLabel(rt) {
    const label = regTypeLabels[rt.fc] || {cn: rt.title, en: ''};
    const fcLabel = String(rt.fc).padStart(2, '0');
    return `<span class="regtype-line"><span class="regtype-fc">${fcLabel}</span><span class="regtype-range"> ${label.en}</span> <span class="regtype-title">${label.cn}</span></span>`;
}

function formatRegTypeTitle(rt) {
    const label = regTypeLabels[rt.fc] || {cn: rt.title, en: ''};
    const fcLabel = String(rt.fc).padStart(2, '0');
    return `<span class="regtype-title">${label.cn}</span><br><span class="regtype-range">${fcLabel}:${label.en}</span>`;
}

function formatSlaveAddr(addr) {
    if (Number(addr) === 0) return '任意地址';
    return String(addr).padStart(2, '0');
}

function getSlaveAddrMode() {
    return document.querySelector('input[name="slaveAddrMode"]:checked')?.value || 'specific';
}

function setSlaveAddrMode(mode, addr = 1) {
    const normalizedMode = mode === 'any' ? 'any' : 'specific';
    document.querySelectorAll('input[name="slaveAddrMode"]').forEach(radio => {
        radio.checked = radio.value === normalizedMode;
    });

    const input = document.getElementById('slaveAddr');
    if (!input) return;
    const anyAddr = normalizedMode === 'any';
    input.disabled = anyAddr;
    input.placeholder = anyAddr ? '任意地址' : '';
    input.value = anyAddr ? '' : String(Number(addr) > 0 ? addr : 1);
    if (!anyAddr) input.dataset.lastSpecificAddr = input.value;
}

function buildTreeKey(type, connId, slaveId, fc) {
    return [type, connId || '', slaveId || '', fc || ''].join('|');
}

function applyTreeSelection() {
    const container = document.getElementById('deviceTree');
    if (!container) return;
    container.querySelectorAll('.tree-node-content.selected').forEach(el => el.classList.remove('selected'));
    if (selectedTreeKey) {
        const selectedEl = container.querySelector(`.tree-node-content[data-key="${selectedTreeKey}"]`);
        if (selectedEl) selectedEl.classList.add('selected');
    }
    updateModbusTreeActionState();
}

function setSelectedTreeKey(key) {
    selectedTreeKey = key || null;
    applyTreeSelection();
}

function getSelectedModbusTarget() {
    if (!selectedTreeKey) return null;
    const [type, connId, slaveId] = String(selectedTreeKey).split('|');
    if (!['slave', 'regtype'].includes(type) || !connId || !slaveId) return null;
    const node = deviceTree.find(n => n.connection.id === connId);
    const slave = node?.slaves.find(s => s.id === slaveId);
    if (!node || !slave) return null;
    return {type, connId, slaveId, node, slave};
}

function ensureModbusTreeFooter() {
    const panel = document.querySelector('.tree-panel');
    if (!panel || document.getElementById('modbusTreeFooter')) return;
    const footer = document.createElement('div');
    footer.id = 'modbusTreeFooter';
    footer.className = 'tree-footer modbus-tree-footer';
    footer.innerHTML = `
        <div class="tree-footer-actions">
            <button type="button" class="btn btn-sm" data-modbus-tree-action="add-category">新增类别</button>
            <button type="button" class="btn btn-sm" data-modbus-tree-action="add">新增设备</button>
            <button type="button" class="btn btn-sm" data-modbus-tree-action="edit">编辑</button>
            <button type="button" class="btn btn-sm" data-modbus-tree-action="copy">复制</button>
            <button type="button" class="btn btn-sm btn-danger" data-modbus-tree-action="delete">删除</button>
        </div>
    `;
    footer.addEventListener('click', async (event) => {
        const btn = event.target.closest('[data-modbus-tree-action]');
        if (!btn || btn.disabled) return;
        const action = btn.dataset.modbusTreeAction;
        if (action === 'add-category') {
            showAddModbusCategoryPrompt();
            return;
        }
        if (action === 'add') {
            openAddDeviceModal();
            return;
        }
        const target = getSelectedModbusTarget();
        if (!target) return;
        switch (action) {
            case 'edit':
                editDevice(target.connId, target.slaveId);
                break;
            case 'copy':
                await copyDevice(target.connId, target.slaveId);
                break;
            case 'delete':
                await deleteDevice(target.connId, target.slaveId);
                break;
        }
    });
    panel.appendChild(footer);
    updateModbusTreeActionState();
}

function updateModbusTreeActionState() {
    const footer = document.getElementById('modbusTreeFooter');
    if (!footer) return;
    const hasTarget = !!getSelectedModbusTarget();
    footer.querySelectorAll('[data-modbus-tree-action]').forEach((btn) => {
        btn.disabled = ['add', 'add-category'].includes(btn.dataset.modbusTreeAction) ? false : !hasTarget;
    });
}

function getHostLabel() {
    return window.location.hostname || 'localhost';
}

function formatNumber(value, maxDecimals = 4) {
    if (value === null || value === undefined) return 'NA';
    const num = Number(value);
    if (!Number.isFinite(num)) return 'NA';
    const abs = Math.abs(num);
    if (abs >= 1e6) {
        return num
            .toExponential(maxDecimals)
            .replace(/\.?0+e/, 'e');
    }
    const fixed = num.toFixed(maxDecimals);
    const trimmed = fixed.replace(/\.?0+$/, '');
    return trimmed === '-0' ? '0' : trimmed;
}

function formatHexAddr(addr, fc) {
    if (addr === null || addr === undefined) return '';
    const num = Number(addr);
    if (!Number.isFinite(num)) return '';
    let base = 1;
    switch (fc) {
        case 2:
            base = 10001;
            break;
        case 4:
            base = 30001;
            break;
        case 3:
            base = 40001;
            break;
        case 1:
        default:
            base = 1;
            break;
    }
    let offset = Math.trunc(num - base + 1);
    if (!Number.isFinite(offset) || offset < 1) {
        offset = Math.trunc(num);
    }
    return offset.toString(16).toUpperCase().padStart(4, '0');
}

function getRegType(startAddr) {
    return regTypes.find(t => startAddr >= t.min && startAddr <= t.max);
}

function getRegTypeByFc(fc) {
    return regTypes.find(t => t.fc === fc);
}

function getLogicalStart(fc, pduAddr) {
    switch (fc) {
        case 1:
            return pduAddr + 1;
        case 2:
            return pduAddr + 10001;
        case 4:
            return pduAddr + 30001;
        case 3:
            return pduAddr + 40001;
        default:
            return pduAddr + 1;
    }
}

const deviceNameCollator = new Intl.Collator('zh-Hans-CN', {
    numeric: true,
    sensitivity: 'base',
    ignorePunctuation: true
});

function setExpandState(expandEl, expanded) {
	if (!expandEl) return;
	expandEl.textContent = '›';
	expandEl.classList.toggle('is-expanded', expanded);
	expandEl.closest('.tree-node-content')?.classList.toggle('is-expanded', expanded);
}

function getDeviceCategoryName(name) {
    const raw = String(name || '').trim();
    if (!raw) return '未分类';
    const match = raw.match(/^[^_\-\s—]+/);
    return match ? match[0] : raw;
}

function normalizeModbusCategoryName(name) {
    return String(name || '').trim();
}

function loadCustomModbusCategories() {
    try {
        const raw = localStorage.getItem(MODBUS_CATEGORY_STORAGE_KEY);
        const list = raw ? JSON.parse(raw) : [];
        return new Set((Array.isArray(list) ? list : [])
            .map(normalizeModbusCategoryName)
            .filter(Boolean));
    } catch {
        return new Set();
    }
}

function saveCustomModbusCategories() {
    localStorage.setItem(
        MODBUS_CATEGORY_STORAGE_KEY,
        JSON.stringify([...customModbusCategories].sort(deviceNameCollator.compare))
    );
}

function addCustomModbusCategory(name) {
    const category = normalizeModbusCategoryName(name);
    if (!category) {
        alert('请输入类别名称');
        return false;
    }
    if (customModbusCategories.has(category)) {
        alert('类别已存在');
        return false;
    }
    customModbusCategories.add(category);
    expandedNodes.add(`category-${category}`);
    saveCustomModbusCategories();
    renderTree();
    return true;
}

function showAddModbusCategoryPrompt() {
    const name = prompt('请输入类别名称');
    if (name === null) return;
    addCustomModbusCategory(name);
}

window.addModbusCategory = addCustomModbusCategory;

function getFlattenedEndpoints() {
    const endpoints = [];
    deviceTree.forEach(node => {
        node.slaves.forEach(slave => {
            endpoints.push({
                connection: node.connection,
                slave,
                category: getDeviceCategoryName(slave.name)
            });
        });
    });

    endpoints.sort((a, b) => {
        const nameCompare = deviceNameCollator.compare(a.slave.name || '', b.slave.name || '');
        if (nameCompare !== 0) return nameCompare;
        const portCompare = (a.connection.port || 0) - (b.connection.port || 0);
        if (portCompare !== 0) return portCompare;
        const addrCompare = (a.slave.slaveAddr || 0) - (b.slave.slaveAddr || 0);
        if (addrCompare !== 0) return addrCompare;
        return (a.slave.id || '').localeCompare(b.slave.id || '');
    });

    return endpoints;
}

function compareTreeDisplayNames(aName, bName) {
    const categoryCompare = deviceNameCollator.compare(
        getDeviceCategoryName(aName),
        getDeviceCategoryName(bName)
    );
    if (categoryCompare !== 0) return categoryCompare;
    return deviceNameCollator.compare(aName || '', bName || '');
}

function getGroupedEndpoints(endpoints) {
    const groups = [];
    endpoints.forEach(item => {
        let group = groups.find(entry => entry.category === item.category);
        if (!group) {
            group = {category: item.category, items: []};
            groups.push(group);
        }
        group.items.push(item);
    });
    customModbusCategories.forEach(category => {
        if (!groups.some(entry => entry.category === category)) {
            groups.push({category, items: []});
        }
    });
    groups.sort((a, b) => deviceNameCollator.compare(a.category, b.category));
    return groups;
}

// Tree rendering
function renderTree() {
    const container = document.getElementById('deviceTree');
    container.innerHTML = '';

    const endpoints = getFlattenedEndpoints();
    const hasSelectedTreeKey = endpoints.some(item => {
        const slaveKey = buildTreeKey('slave', item.connection.id, item.slave.id);
        if (slaveKey === selectedTreeKey) return true;
        return regTypes.some(rt => buildTreeKey('regtype', item.connection.id, item.slave.id, rt.fc) === selectedTreeKey);
    });
    if (!hasSelectedTreeKey) {
        selectedTreeKey = null;
    }

    const groups = getGroupedEndpoints(endpoints);
    if (!groups.length) {
        container.innerHTML = '<div class="tree-empty">暂无设备</div>';
        applyTreeSelection();
        return;
    }

    groups.forEach(group => {
        const groupEl = createCategoryGroupNode(group);
        container.appendChild(groupEl);
    });

    applyTreeSelection();
}

function createCategoryGroupNode(group) {
    const el = document.createElement('div');
    el.className = 'tree-node tree-node-group';
    const groupNodeId = `category-${group.category}`;
    const isExpanded = expandedNodes.has(groupNodeId);
    el.innerHTML = `
        <div class="tree-node-content${isExpanded ? ' is-expanded' : ''}" data-type="category">
            <span class="tree-expand${isExpanded ? ' is-expanded' : ''}">›</span>
            <span class="tree-label tree-label-group">
                <span class="tree-label-group-name">${group.category}</span>
                <span class="tree-group-count">${group.items.length}</span>
            </span>
        </div>
        <div class="tree-children ${isExpanded ? '' : 'collapsed'}"></div>
    `;

    const childrenContainer = el.querySelector('.tree-children');
    group.items.forEach(({connection, slave}) => {
        const endpointEl = createEndpointNode(connection, slave);
        childrenContainer.appendChild(endpointEl);
    });

    el.querySelector('.tree-node-content').onclick = () => {
        setSelectedTreeKey(null);
        toggleNode(el, groupNodeId);
    };

    return el;
}

function createEndpointNode(conn, slave) {
    const el = document.createElement('div');
    el.className = 'tree-node';
    const slaveNodeId = `${conn.id}-${slave.id}`;
    const slaveKey = buildTreeKey('slave', conn.id, slave.id);
    const isExpanded = expandedNodes.has(slaveNodeId);
    el.innerHTML = `
        <div class="tree-node-content" data-type="slave" data-conn-id="${conn.id}" data-id="${slave.id}" data-key="${slaveKey}">
            <span class="tree-expand${isExpanded ? ' is-expanded' : ''}">›</span>
            <span class="tree-label tree-label-endpoint">
                <span class="tree-label-main">${slave.name}</span>
                <span class="tree-label-sub">${getHostLabel()}:${conn.port} 从机地址:${formatSlaveAddr(slave.slaveAddr)}</span>
            </span>
        </div>
        <div class="tree-children ${isExpanded ? '' : 'collapsed'}"></div>
    `;

    const childrenContainer = el.querySelector('.tree-children');
    regTypes.forEach(rt => {
        const rtEl = document.createElement('div');
        rtEl.className = 'tree-node';
        const rtKey = buildTreeKey('regtype', conn.id, slave.id, rt.fc);
        rtEl.innerHTML = `
            <div class="tree-node-content" data-type="regtype" data-conn-id="${conn.id}" data-slave-id="${slave.id}" data-fc="${rt.fc}" data-key="${rtKey}">
                <span class="tree-expand"></span>
                <span class="tree-label">${formatRegTypeLabel(rt)}</span>
            </div>
        `;
        rtEl.querySelector('.tree-node-content').onclick = () => {
            setSelectedTreeKey(rtKey);
            openRegisterTab(conn.id, slave, rt);
        };
        childrenContainer.appendChild(rtEl);
    });

    updateRegTypeCounts(conn.id, slave.id, childrenContainer);

    el.querySelector('.tree-node-content').onclick = () => {
        setSelectedTreeKey(slaveKey);
        toggleNodeAndOpen(el, slaveNodeId, conn, slave);
    };

    return el;
}

async function updateRegTypeCounts(connId, slaveId, container) {
    let regs = registerCache[slaveId];
    if (!regs) {
        try {
            regs = await api.getRegisters(connId, slaveId);
            registerCache[slaveId] = regs;
        } catch {
            regs = [];
        }
    }

    const counts = {};
    regTypes.forEach(rt => {
        counts[rt.fc] = 0;
    });

    regs.forEach(reg => {
        const rt = getRegType(reg.startAddr);
        if (!rt) return;
        if (rt.fc === 1 || rt.fc === 2) {
            counts[rt.fc] += Math.floor((reg.hexData.length / 2) * 8);
        } else {
            counts[rt.fc] += Math.floor(reg.hexData.length / 4);
        }
    });

    regTypes.forEach(rt => {
        const count = counts[rt.fc] || 0;
        const el = container.querySelector(`.regtype-count[data-fc="${rt.fc}"]`);
        if (el) {
            el.textContent = count > 0 ? ` (${count})` : '';
        }
        const row = container.querySelector(`.tree-node-content[data-fc="${rt.fc}"]`);
        if (row) {
            const node = row.closest('.tree-node');
            if (node) node.style.display = count > 0 ? '' : 'none';
        }
    });

    const hasChildren = Array.from(container.children).some(child => child.style.display !== 'none');
    const parentNode = container.closest('.tree-node');
    const parentContent = parentNode?.querySelector('.tree-node-content');
    const expand = parentContent?.querySelector('.tree-expand');
    if (expand) {
        if (hasChildren) {
            const isCollapsed = container.classList.contains('collapsed');
            setExpandState(expand, !isCollapsed);
        } else {
            expand.textContent = '';
            expand.classList.remove('is-expanded');
            container.classList.add('collapsed');
        }
    }
    if (parentContent) {
        parentContent.dataset.hasChildren = hasChildren ? '1' : '0';
    }
}

function toggleNode(el, nodeId) {
    const children = el.querySelector('.tree-children');
    const content = el.querySelector('.tree-node-content');
    const expand = el.querySelector('.tree-expand');
    if (content && content.dataset.hasChildren === '0') {
        if (expand) expand.textContent = '';
        return;
    }
    if (children) {
        const isCollapsed = children.classList.contains('collapsed');
        children.classList.toggle('collapsed');
        const nowCollapsed = children.classList.contains('collapsed');

        if (nowCollapsed && !isCollapsed) {
            // 折叠:从集合中移除
            expandedNodes.delete(nodeId);
        } else if (!nowCollapsed && isCollapsed) {
            // 展开:添加到集合
            expandedNodes.add(nodeId);
        }

        setExpandState(expand, !nowCollapsed);
    }
}

async function toggleNodeAndOpen(el, nodeId, conn, slave) {
    toggleNode(el, nodeId);
    await openFirstRegTypeIfAny(conn, slave);
}

async function openFirstRegTypeIfAny(conn, slave) {
    let regs = registerCache[slave.id];
    if (!regs) {
        try {
            regs = await api.getRegisters(conn.id, slave.id);
            registerCache[slave.id] = regs;
        } catch {
            regs = [];
        }
    }

    const counts = {};
    regTypes.forEach(rt => {
        counts[rt.fc] = 0;
    });

    regs.forEach(reg => {
        const rt = getRegType(reg.startAddr);
        if (!rt) return;
        if (rt.fc === 1 || rt.fc === 2) {
            counts[rt.fc] += Math.floor((reg.hexData.length / 2) * 8);
        } else {
            counts[rt.fc] += Math.floor(reg.hexData.length / 4);
        }
    });

    const firstRt = regTypes.find(rt => (counts[rt.fc] || 0) > 0) || regTypes[0];
    if (!firstRt) return;
    setSelectedTreeKey(buildTreeKey('regtype', conn.id, slave.id, firstRt.fc));
    openRegisterTab(conn.id, slave, firstRt);
}

// Tab management
function openRegisterTab(connId, slave, regType) {
    const tabId = `${slave.id}-${regType.fc}`;
    const tab = {
        id: tabId,
        connId,
        slave,
        regType,
        title: `${slave.name} - ${formatRegTypeTitle(regType)}`
    };

    openTabs = [tab];
    activeTab = tabId;
    renderTabs();
    loadTabContent(tab);
}

function renderTabs() {
    const container = document.getElementById('tabHeaders');
    container.innerHTML = '';
}

function selectTab(tabId) {
    activeTab = tabId;
    renderTabs();
    const tab = openTabs.find(t => t.id === tabId);
    if (tab) loadTabContent(tab);
}

function closeTab(tabId) {
    openTabs = openTabs.filter(t => t.id !== tabId);
    if (activeTab === tabId) {
        activeTab = openTabs.length ? openTabs[0].id : null;
    }
    renderTabs();
    if (activeTab) {
        const tab = openTabs.find(t => t.id === activeTab);
        if (tab) loadTabContent(tab);
    } else {
        updateModbusRegisterFooter(null);
        document.getElementById('tabContent').innerHTML = '<div class="empty-state">请从设备树中选择寄存器类型</div>';
    }
}

function closeTabsByConnection(connId) {
    const tabsToClose = openTabs.filter(t => t.connId === connId);
    if (tabsToClose.length === 0) return;

    openTabs = openTabs.filter(t => t.connId !== connId);
    if (tabsToClose.some(t => t.id === activeTab)) {
        activeTab = openTabs.length ? openTabs[0].id : null;
    }
    renderTabs();
    if (activeTab) {
        const tab = openTabs.find(t => t.id === activeTab);
        if (tab) loadTabContent(tab);
    } else {
        updateModbusRegisterFooter(null);
        document.getElementById('tabContent').innerHTML = '<div class="empty-state">请从设备树中选择寄存器类型</div>';
    }
}

function closeTabsBySlave(slaveId) {
    const tabsToClose = openTabs.filter(t => t.slave && t.slave.id === slaveId);
    if (tabsToClose.length === 0) return;

    openTabs = openTabs.filter(t => !(t.slave && t.slave.id === slaveId));
    if (tabsToClose.some(t => t.id === activeTab)) {
        activeTab = openTabs.length ? openTabs[0].id : null;
    }
    renderTabs();
    if (activeTab) {
        const tab = openTabs.find(t => t.id === activeTab);
        if (tab) loadTabContent(tab);
    } else {
        updateModbusRegisterFooter(null);
        document.getElementById('tabContent').innerHTML = '<div class="empty-state">请从设备树中选择寄存器类型</div>';
    }
}

async function loadTabContent(tab) {
    const content = document.getElementById('tabContent');
    const cacheKey = tab.slave.id;

    if (!registerCache[cacheKey]) {
        try {
            registerCache[cacheKey] = await api.getRegisters(tab.connId, tab.slave.id);
        } catch (e) {
            registerCache[cacheKey] = [];
        }
    }

    const regs = registerCache[cacheKey].filter(r => {
        const rt = getRegType(r.startAddr);
        return rt && rt.fc === tab.regType.fc;
    }).slice().sort((a, b) => a.startAddr - b.startAddr);

    const isBitType = tab.regType.fc === 1 || tab.regType.fc === 2;
    const colCount = isBitType ? 5 : 11;

    content.innerHTML = `
        <div class="table-wrap">
            <table class="register-table ${isBitType ? 'is-bit' : 'is-word'}">
                <thead>
                    <tr>
                        <th>地址</th>
                        <th>Hex地址</th>
                        <th>${isBitType ? '位' : 'Hex'}</th>
                        ${isBitType ? '' : '<th>Int16</th><th>UInt16</th><th><div class="th-title">ABCD</div><div class="th-sub">正序/大端</div></th><th><div class="th-title">BADC</div><div class="th-sub">单字反转</div></th><th><div class="th-title">CDAB</div><div class="th-sub">双字反转/PLC顺序</div></th><th><div class="th-title">DCBA</div><div class="th-sub">反转/小端</div></th>'}
                        <th>名称</th>
                        <th>操作</th>
                    </tr>
                </thead>
                <tbody>
                    ${regs.length ? renderRegisterRows(regs, tab, isBitType) : `<tr><td colspan="${colCount}" style="text-align:center">暂无寄存器</td></tr>`}
                </tbody>
            </table>
        </div>
    `;
    content.classList.add('modbus-register-view');
    updateModbusRegisterFooter(tab);
}

function renderModbusTableFooter(tab) {
    return '';
}

function updateModbusRegisterFooter(tab) {
    const footer = document.getElementById('modbusRegisterFooter');
    if (!footer) return;
    activeModbusTableTarget = tab ? {
        connId: tab.connId,
        slaveId: tab.slave?.id || ''
    } : null;
    footer.classList.toggle('is-visible', !!activeModbusTableTarget);
    footer.querySelectorAll('[data-modbus-table-action]').forEach((btn) => {
        const hasTarget = !!activeModbusTableTarget?.connId;
        btn.disabled = !hasTarget;
        btn.dataset.connId = activeModbusTableTarget?.connId || '';
        btn.dataset.slaveId = activeModbusTableTarget?.slaveId || '';
    });
}

function renderRegisterRows(regs, tab, isBitType) {
    let html = '';
    let prevAddr = null;
    let segmentIndex = 0;
    regs.forEach(reg => {
        const names = reg.names ? reg.names.split(',') : [];
        const coeffs = reg.coefficients ? reg.coefficients.split(',').map(parseFloat) : [];

        if (isBitType) {
            // Bit type: each byte = 8 bits
            const bytes = hexToBytes(reg.hexData);
            let bitIndex = 0;
            bytes.forEach((b, byteIdx) => {
                for (let i = 0; i < 8; i++) {
                    const addr = reg.startAddr + bitIndex;
                    if (prevAddr !== null && addr !== prevAddr + 1) {
                        segmentIndex++;
                    }
                    prevAddr = addr;
                    const segClass = segmentIndex % 2;
                    const bitVal = (b >> i) & 1;
                    const name = names[bitIndex] || '';
                    html += `
                        <tr class="addr-seg-${segClass}" data-reg-id="${reg.id}" data-bit-idx="${bitIndex}">
                            <td class="addr-cell">${addr}</td>
                            <td class="addr-hex-cell">${formatHexAddr(addr, tab.regType.fc)}</td>
                            <td>
                                <input type="checkbox" ${bitVal ? 'checked' : ''}
                                    onchange="updateBit('${tab.connId}', '${tab.slave.id}', '${reg.id}', ${bitIndex}, this.checked)">
                            </td>
                            <td>${name}</td>
                            <td>
                                <button class="btn-icon" onclick="showEditRegister('${tab.connId}', '${tab.slave.id}', '${reg.id}')">✏️</button>
                            </td>
                        </tr>
                    `;
                    bitIndex++;
                }
            });
        } else {
            // Register type: 4 hex = 1 register
            const regCount = reg.hexData.length / 4;
            for (let i = 0; i < regCount; i++) {
                const addr = reg.startAddr + i;
                if (prevAddr !== null && addr !== prevAddr + 1) {
                    segmentIndex++;
                }
                prevAddr = addr;
                const segClass = segmentIndex % 2;
                const hexVal = reg.hexData.substr(i * 4, 4);
                const int16Val = hexToInt16(hexVal);
                const uint16Val = hexToUint16(hexVal);
                const coeff = coeffs[i] || 1;
                const name = names[i] || '';

                // Float32 (sliding window)
                let float32 = 'NA';
                let float32Badc = 'NA';
                let float32Cdab = 'NA';
                let float32Dcba = 'NA';
                if (i < regCount - 1) {
                    const hex32 = reg.hexData.substr(i * 4, 8);
                    float32 = hexToFloat32(hex32);
                    float32Badc = hexToFloat32Order(hex32, 'BADC');
                    float32Cdab = hexToFloat32Order(hex32, 'CDAB');
                    float32Dcba = hexToFloat32Order(hex32, 'DCBA');
                }

                html += `
                    <tr class="addr-seg-${segClass}" data-reg-id="${reg.id}" data-reg-idx="${i}">
                        <td class="addr-cell">${addr}</td>
                        <td class="addr-hex-cell">${formatHexAddr(addr, tab.regType.fc)}</td>
                        <td>
                            <input type="text" value="${hexVal}" maxlength="4" pattern="[0-9A-Fa-f]{4}"
                                onchange="updateHex('${tab.connId}', '${tab.slave.id}', '${reg.id}', ${i}, this.value)">
                        </td>
                        <td>${formatNumber(int16Val * coeff)}</td>
                        <td>${formatNumber(uint16Val * coeff)}</td>
                        <td>${float32}</td>
                        <td>${float32Badc}</td>
                        <td>${float32Cdab}</td>
                        <td>${float32Dcba}</td>
                        <td>${name}</td>
                        <td>
                            ${i === 0 ? `<button class="btn-icon" onclick="showEditRegister('${tab.connId}', '${tab.slave.id}', '${reg.id}')">✏️</button>` : ''}
                            ${i === 0 ? `` : ''}
                        </td>
                    </tr>
                `;
            }
        }
    });
    return html;
}

// Hex conversion helpers
function hexToBytes(hex) {
    const bytes = [];
    for (let i = 0; i < hex.length; i += 2) {
        bytes.push(parseInt(hex.substr(i, 2), 16));
    }
    return bytes;
}

function bytesToHex(bytes) {
    return bytes.map(b => b.toString(16).padStart(2, '0').toUpperCase()).join('');
}

function hexToInt16(hex) {
    const val = parseInt(hex, 16);
    return val > 0x7FFF ? val - 0x10000 : val;
}

function hexToUint16(hex) {
    return parseInt(hex, 16);
}

// Modbus CRC16 (RTU)
function crc16(bytes) {
    let crc = 0xFFFF;
    for (const b of bytes) {
        crc ^= b;
        for (let i = 0; i < 8; i++) {
            if (crc & 0x0001) {
                crc = (crc >> 1) ^ 0xA001;
            } else {
                crc >>= 1;
            }
        }
    }
    return crc & 0xFFFF;
}

function validateCRC(bytes) {
    if (bytes.length < 3) return false;
    const data = bytes.slice(0, -2);
    const crc = crc16(data);
    const lo = bytes[bytes.length - 2];
    const hi = bytes[bytes.length - 1];
    return lo === (crc & 0xFF) && hi === ((crc >> 8) & 0xFF);
}

function hexToFloat32(hex) {
    return hexToFloat32Order(hex, 'ABCD');
}

function hexToFloat32Order(hex, order) {
    if (hex.length !== 8) return 'NA';
    try {
        const bytes = hexToBytes(hex);
        let idx;
        switch (order) {
            case 'BADC':
                idx = [1, 0, 3, 2];
                break;
            case 'CDAB':
                idx = [2, 3, 0, 1];
                break;
            case 'DCBA':
                idx = [3, 2, 1, 0];
                break;
            case 'ABCD':
            default:
                idx = [0, 1, 2, 3];
                break;
        }
        const buf = new ArrayBuffer(4);
        const view = new DataView(buf);
        for (let i = 0; i < 4; i++) {
            view.setUint8(i, bytes[idx[i]]);
        }
        return formatNumber(view.getFloat32(0, false));
    } catch {
        return 'NA';
    }
}

// Update functions
async function updateHex(connId, slaveId, regId, idx, value) {
    value = value.toUpperCase();
    if (!/^[0-9A-F]{4}$/.test(value)) {
        alert('无效的十六进制值。必须是 4 个十六进制字符。');
        refreshTab();
        return;
    }

    const regs = registerCache[slaveId] || [];
    const reg = regs.find(r => r.id === regId);
    if (!reg) return;

    const newHex = reg.hexData.substr(0, idx * 4) + value + reg.hexData.substr((idx + 1) * 4);
    reg.hexData = newHex;

    try {
        await api.updateRegister(connId, slaveId, regId, reg);
    } catch (e) {
        alert('保存失败: ' + (e.error || e.message));
        delete registerCache[slaveId];
    }
    refreshTab();
}

async function updateBit(connId, slaveId, regId, bitIdx, checked) {
    const regs = registerCache[slaveId] || [];
    const reg = regs.find(r => r.id === regId);
    if (!reg) return;

    const bytes = hexToBytes(reg.hexData);
    const byteIdx = Math.floor(bitIdx / 8);
    const bitPos = bitIdx % 8;

    if (checked) {
        bytes[byteIdx] |= (1 << bitPos);
    } else {
        bytes[byteIdx] &= ~(1 << bitPos);
    }

    reg.hexData = bytes.map(b => b.toString(16).padStart(2, '0').toUpperCase()).join('');

    try {
        await api.updateRegister(connId, slaveId, regId, reg);
    } catch (e) {
        alert('保存失败: ' + (e.error || e.message));
        delete registerCache[slaveId];
    }
    refreshTab();
}

function refreshTab() {
    if (activeTab) {
        const tab = openTabs.find(t => t.id === activeTab);
        if (tab) loadTabContent(tab);
    }
}

window.resetModbusContent = function resetModbusContent() {
    openTabs = [];
    activeTab = null;
    selectedTreeKey = null;
    updateModbusRegisterFooter(null);
    renderTabs();
    applyTreeSelection();
    const content = document.getElementById('tabContent');
    if (content) {
        content.classList.remove('modbus-register-view');
        content.innerHTML = '<div class="empty-state">请从设备树中选择寄存器类型</div>';
    }
};

// Import frames
const IMPORT_NEW_CONN_VALUE = '__new__';
const IMPORT_MODE_MODBUS = 'modbus';
const IMPORT_MODE_PRIVATE = 'private';
const APP_VIEW_MODE_KEY = 'app_view_mode';

const importBtn = document.getElementById('importBtn');
if (importBtn) {
    importBtn.onclick = () => {
        openImportModal(getCurrentImportMode());
    };
}

window.openImportModalForPrivate = () => openImportModal(IMPORT_MODE_PRIVATE);

document.getElementById('importConnId').onchange = () => {
    toggleImportNewConnFields();
};

document.getElementById('importForm').onsubmit = async (e) => {
    e.preventDefault();
    if (importInProgress) return;

    const importMode = getImportMode();
    const isPrivateImport = importMode === IMPORT_MODE_PRIVATE;
    const lockedConnId = !isPrivateImport ? getLockedImportConnId() : '';
    let connId = isPrivateImport
        ? getPrivateImportConnId()
        : (lockedConnId || document.getElementById('importConnId').value);
    const rawText = document.getElementById('importFrames').value;
    const submitBtn = e.submitter;

    if (!connId) {
        setImportSummary(`<div class="summary-status warn">${isPrivateImport ? '请先选择一个私有协议连接。' : '请选择连接。'}</div>`);
        return;
    }
    const isCreatingNew = !isPrivateImport && !lockedConnId && connId === IMPORT_NEW_CONN_VALUE;
    const nameInput = document.getElementById('importConnName').value.trim();
    if (isCreatingNew && !nameInput) {
        setImportSummary('<div class="summary-status warn">请输入名称。</div>');
        return;
    }

    let pendingConn = null;
    if (isCreatingNew) {
        const portInput = document.getElementById('importConnPort').value;
        const port = portInput ? parseInt(portInput) : getNextPort();
        if (!port || port < 1 || port > 65535) {
            setImportSummary('<div class="summary-status warn">请输入有效的端口号 (1-65535)。</div>');
            return;
        }
        const existing = deviceTree.find(n => n.connection.port === port);
        if (existing) {
            setImportSummary('<div class="summary-status warn">该端口已存在，请从下拉选择。</div>');
            return;
        }
        pendingConn = {name: nameInput, port, serviceType: importMode === IMPORT_MODE_PRIVATE ? 1 : 0};
    }

    importInProgress = true;
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = isPrivateImport ? '导入中...' : '保存中...';
    }

    try {
        if (pendingConn) {
            const conn = await api.createConnection(pendingConn);
            connId = conn.id;
        }
        const trimmed = rawText.trim();
        if (trimmed) {
            const report = importMode === IMPORT_MODE_PRIVATE
                ? await importPrivateFrames(connId, rawText)
                : await importFrames(connId, rawText);
            setImportSummary(renderImportSummary(report));
        } else {
            if (importMode === IMPORT_MODE_PRIVATE && pendingConn) {
                await ensurePrivateProtocolConfig(connId, pendingConn ? nameInput : '');
                setImportSummary('<div class="summary-status ok">已新增私有协议连接</div>');
            } else if (importMode === IMPORT_MODE_PRIVATE) {
                setImportSummary('<div class="summary-status warn">请粘贴需要导入的报文</div>');
            } else {
                setImportSummary('<div class="summary-status warn">未导入报文</div>');
            }
        }
        if (importMode !== IMPORT_MODE_PRIVATE) {
            const createdDefault = await ensureDefaultSlave(connId, pendingConn ? nameInput : '');
            if (createdDefault && !trimmed) {
                setImportSummary('<div class="summary-status ok">已新增设备</div>');
            }
        } else if (trimmed && window.privateProtocolUI?.refreshData) {
            await window.privateProtocolUI.refreshData(connId);
        }
    } catch (err) {
        setImportSummary(`<div class="summary-status warn">${formatImportError(err)}</div>`);
    }

    if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = isPrivateImport ? '导入' : '保存';
    }
    importInProgress = false;
};

function populateImportConnections(mode = getImportMode()) {
    const select = document.getElementById('importConnId');
    select.innerHTML = '';
    const isPrivate = mode === IMPORT_MODE_PRIVATE;

    const newOpt = document.createElement('option');
    newOpt.value = IMPORT_NEW_CONN_VALUE;
    newOpt.textContent = isPrivate ? '----新增私有协议连接----' : '----新增----';
    select.appendChild(newOpt);

    const targetServiceType = mode === IMPORT_MODE_PRIVATE ? 1 : 0;
    const sortedOptions = deviceTree
        .filter(node => Number(node.connection?.serviceType || 0) === targetServiceType)
        .map(node => {
        let displayName = node.connection.name || `端口${node.connection.port}`;
        if (node.slaves && node.slaves.length) {
            displayName = node.slaves.length === 1 ? node.slaves[0].name : `${node.slaves[0].name} 等`;
        }
        return {
            id: node.connection.id,
            port: node.connection.port,
            displayName
        };
    });

    sortedOptions.sort((a, b) => {
        const nameCompare = compareTreeDisplayNames(a.displayName, b.displayName);
        if (nameCompare !== 0) return nameCompare;
        return (a.port || 0) - (b.port || 0);
    });

    sortedOptions.forEach(item => {
        const option = document.createElement('option');
        option.value = item.id;
        option.textContent = `(${item.port}) ${item.displayName}`;
        select.appendChild(option);
    });

    select.value = IMPORT_NEW_CONN_VALUE;
    toggleImportNewConnFields();
}

function toggleImportNewConnFields() {
    const isNew = document.getElementById('importConnId').value === IMPORT_NEW_CONN_VALUE;
    const nameGroup = document.getElementById('importNewConnNameGroup');
    const portGroup = document.getElementById('importNewConnPortGroup');
    const nameInput = document.getElementById('importConnName');
    const portInput = document.getElementById('importConnPort');
    if (nameGroup) nameGroup.style.display = isNew ? '' : 'none';
    if (portGroup) portGroup.style.display = isNew ? '' : 'none';
    if (nameInput) nameInput.required = isNew;
    if (portInput) portInput.required = false;
}

function getCurrentImportMode() {
    if (window.privateProtocolUI?.isPrivateMode?.()) return IMPORT_MODE_PRIVATE;
    return localStorage.getItem(APP_VIEW_MODE_KEY) === IMPORT_MODE_PRIVATE ? IMPORT_MODE_PRIVATE : IMPORT_MODE_MODBUS;
}

function getImportMode() {
    return document.getElementById('importModal')?.dataset.importMode === IMPORT_MODE_PRIVATE
        ? IMPORT_MODE_PRIVATE
        : IMPORT_MODE_MODBUS;
}

function isImportConnLocked() {
    return document.getElementById('importModal')?.dataset.importConnLocked === '1';
}

function getLockedImportConnId() {
    return isImportConnLocked() ? (document.getElementById('importModal')?.dataset.importConnId || '') : '';
}

function openImportModal(mode = getCurrentImportMode(), options = {}) {
    const modal = document.getElementById('importModal');
    const privateTarget = mode === IMPORT_MODE_PRIVATE
        ? window.privateProtocolUI?.getActiveConnection?.() || null
        : null;
    const lockConn = mode === IMPORT_MODE_PRIVATE || !!options.lockConn;
    const lockedConnId = mode === IMPORT_MODE_PRIVATE
        ? (privateTarget?.id || '')
        : String(options.connId || '').trim();
    if (lockConn && !lockedConnId) {
        alert(mode === IMPORT_MODE_PRIVATE ? '请先选择一个私有协议连接' : '请先选择一个设备');
        return;
    }
    if (modal) {
        modal.dataset.importMode = mode;
        modal.dataset.importConnId = lockConn ? lockedConnId : '';
        modal.dataset.importConnLocked = lockConn ? '1' : '';
    }
    configureImportModal(mode);
    if (mode !== IMPORT_MODE_PRIVATE && !lockConn) {
        populateImportConnections(mode);
    }
    document.getElementById('importFrames').value = '';
    const nameEl = document.getElementById('importConnName');
    if (nameEl) nameEl.value = '';
    const portEl = document.getElementById('importConnPort');
    if (portEl) portEl.value = '';
    setImportSummary('');
    showModal('importModal');
}

function configureImportModal(mode) {
    const isPrivate = mode === IMPORT_MODE_PRIVATE;
    const connLocked = !isPrivate && isImportConnLocked();
    const fixedConn = isPrivate || connLocked;
    const titleEl = document.getElementById('importModalTitle');
    const connSelectEl = document.getElementById('importConnId');
    const connGroupEl = connSelectEl?.closest('.form-group');
    const connLabelEl = document.getElementById('importConnLabel');
    const framesLabelEl = document.getElementById('importFramesLabel');
    const hintEl = document.getElementById('importFramesHint');
    const framesEl = document.getElementById('importFrames');
    const submitBtn = document.querySelector('#importModal button[form="importForm"]');
    const nameGroup = document.getElementById('importNewConnNameGroup');
    const portGroup = document.getElementById('importNewConnPortGroup');
    const nameInput = document.getElementById('importConnName');
    const portInput = document.getElementById('importConnPort');

    if (titleEl) titleEl.textContent = isPrivate ? '导入私有协议报文' : '编辑';
    if (submitBtn) submitBtn.textContent = isPrivate ? '导入' : '保存';
    if (connLabelEl) {
        connLabelEl.innerHTML = isPrivate
            ? '连接<span class="required">*</span> <span class="label-hint">(可下拉选择已有私有协议连接)</span>'
            : '设备<span class="required">*</span> <span class="label-hint">(可下拉选择已有设备)</span>';
    }
    if (framesLabelEl) {
        framesLabelEl.innerHTML = isPrivate
            ? '从报文导入数据 <span class="label-hint">(新增或更新私有协议规则)</span>'
            : '从报文导入数据 <span class="label-hint">(新增或更新寄存器数据)</span>';
    }
    if (hintEl) {
        hintEl.innerHTML = isPrivate
            ? '报文将直接导入到当前连接。粘贴调试窗口中的 <strong>发送/接收</strong> 报文，系统会自动配对，并支持 <strong>Hex</strong>、<strong>ASCII</strong>、<strong>Hex | ASCII</strong> 格式。'
            : '打开设备调试窗口，将 <strong>发送/接收</strong> 或 <strong>侦听到Modbus指令/Modbus指令应答</strong> 报文复制到这里；侦听按收到的请求、应答按发送的响应自动配对。';
    }
    if (framesEl) {
        framesEl.placeholder = isPrivate
            ? '【发送】 15:58:45.802 <5F 4D 65 61 73 5F 47 65 74 63 6F 6E 63 45 78 0D | _Meas_GetconcEx{13}>\n【接收】 15:58:48.655 <4F 4B 0A 0D | OK{10}{13}>'
            : '【调试】【11:02:45】【设备模拟】：侦听到Modbus指令: 02 04 00 05 00 02 61 F9\n【调试】【11:02:45】【设备模拟】：Modbus指令应答: 02 04 04 40 40 00 00 DC 90';
    }
    if (connGroupEl) connGroupEl.style.display = fixedConn ? 'none' : '';
    if (connSelectEl) connSelectEl.required = !fixedConn;
    if (fixedConn) {
        if (nameGroup) nameGroup.style.display = 'none';
        if (portGroup) portGroup.style.display = 'none';
        if (nameInput) nameInput.required = false;
        if (portInput) portInput.required = false;
    } else {
        toggleImportNewConnFields();
    }
}

function getPrivateImportConnId() {
    return document.getElementById('importModal')?.dataset.importConnId || '';
}

const tabContentEl = document.getElementById('tabContent');
if (tabContentEl) {
    tabContentEl.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-modbus-table-action]');
        if (!btn) return;
        handleModbusTableAction(btn);
    });
}

const modbusRegisterFooterEl = document.getElementById('modbusRegisterFooter');
if (modbusRegisterFooterEl) {
    modbusRegisterFooterEl.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-modbus-table-action]');
        if (!btn || btn.disabled) return;
        handleModbusTableAction(btn);
    });
}

function handleModbusTableAction(btn) {
    if (btn.dataset.modbusTableAction === 'add-register') {
        const connId = btn.dataset.connId || activeModbusTableTarget?.connId || '';
        const slaveId = btn.dataset.slaveId || activeModbusTableTarget?.slaveId || '';
        if (!connId || !slaveId) return;
        showAddRegister(connId, slaveId);
        return;
    }
    if (btn.dataset.modbusTableAction === 'import') {
        const connId = btn.dataset.connId || activeModbusTableTarget?.connId || '';
        if (!connId) return;
        openImportModal(IMPORT_MODE_MODBUS, {connId, lockConn: true});
    }
}

function setImportSummary(html) {
    const el = document.getElementById('importSummary');
    el.innerHTML = html;
}

function renderImportSummary(report) {
    if (report?.mode === IMPORT_MODE_PRIVATE) {
        const success = report.processed > 0 || report.createdRules > 0 || report.updatedRules > 0;
        if (success) {
            const parts = [];
            if (report.createdRules) parts.push(`新增规则 ${report.createdRules}`);
            if (report.updatedRules) parts.push(`更新规则 ${report.updatedRules}`);
            if (report.hexDetected) parts.push(`HEX ${report.hexDetected}`);
            if (report.asciiDetected) parts.push(`ASCII ${report.asciiDetected}`);
            return `<div class="summary-status ok">导入成功：${parts.join('，')}</div>`;
        }
        const reasons = [];
        if (report.errors?.length) report.errors.forEach(err => reasons.push(err));
        if (report.pairs === 0) reasons.push('未识别到有效报文');
        if (report.parseErrors) reasons.push(`解析错误 ${report.parseErrors}`);
        if (report.unmatchedSends) reasons.push(`发送未配对 ${report.unmatchedSends}`);
        if (report.unmatchedReceives) reasons.push(`接收未配对 ${report.unmatchedReceives}`);
        return `<div class="summary-status warn">导入失败：${(reasons.length ? reasons : ['未识别到有效报文']).join('；')}</div>`;
    }

    const success = report.processed > 0;
    const reasons = [];
    if (!success) {
        if (report.errors && report.errors.length) {
            report.errors.forEach(err => reasons.push(err));
        }
        if (report.pairs === 0) reasons.push('未识别到有效报文');
        if (report.crcErrors) reasons.push(`CRC错误 ${report.crcErrors}`);
        if (report.parseErrors) reasons.push(`解析错误 ${report.parseErrors}`);
        if (report.unmatchedSends) reasons.push(`发送未配对 ${report.unmatchedSends}`);
        if (report.unmatchedReceives) reasons.push(`接收未配对 ${report.unmatchedReceives}`);
        if (report.skippedWrites) reasons.push(`写功能码已忽略 ${report.skippedWrites}`);
        if (report.warnings) reasons.push(`警告 ${report.warnings}`);
    }
    const uniqueReasons = [...new Set(reasons)];
    const statusText = success ? '导入成功' : (uniqueReasons.length ? `导入失败：${uniqueReasons.join('；')}` : '导入失败');
    const statusClass = success ? 'ok' : 'warn';
    return `<div class="summary-status ${statusClass}">${statusText}</div>`;
}

function formatImportError(err) {
    if (!err) return '导入失败';
    if (typeof err === 'string') return `导入失败：${err}`;
    if (err.error) return `导入失败：${err.error}`;
    if (err.message) return `导入失败：${err.message}`;
    return '导入失败';
}

async function importFrames(connId, rawText) {
    const report = {
        pairs: 0,
        processed: 0,
        createdSlaves: 0,
        updatedRegisters: 0,
        createdRegisters: 0,
        skippedWrites: 0,
        crcErrors: 0,
        parseErrors: 0,
        unmatchedSends: 0,
        unmatchedReceives: 0,
        skippedBits: 0,
        warnings: 0,
        errors: []
    };

    await loadTree();

    const selectedNode = deviceTree.find(n => n.connection.id === connId);
    let preferredName = '';
    if (selectedNode) {
        if (selectedNode.slaves.length === 1) {
            preferredName = selectedNode.slaves[0].name;
        } else if (selectedNode.slaves.length === 0) {
            preferredName = selectedNode.connection.name || '';
        }
    }

    const pairs = parseFramePairs(rawText, report);
    report.pairs = pairs.length;

    const affectedSlaves = new Set();
    let firstAffectedTarget = null;

    for (const pair of pairs) {
        const req = parseRequest(pair.send.bytes, report);
        if (!req) continue;

        if (![1, 2, 3, 4].includes(req.functionCode)) {
            report.skippedWrites++;
            continue;
        }

        const resp = parseResponse(pair.receive.bytes, req.protocol, report);
        if (!resp) continue;

        if (resp.functionCode !== req.functionCode) {
            report.warnings++;
        }

        if (resp.unitId !== req.unitId) {
            report.warnings++;
        }

        const expectedBytes = req.functionCode === 1 || req.functionCode === 2
            ? Math.ceil(req.quantity / 8)
            : req.quantity * 2;

        let dataBytes = resp.data;
        if (dataBytes.length < expectedBytes) {
            report.warnings++;
        } else if (dataBytes.length > expectedBytes) {
            report.warnings++;
            dataBytes = dataBytes.slice(0, expectedBytes);
        }

        const effectiveCount = req.functionCode === 1 || req.functionCode === 2
            ? Math.min(req.quantity, dataBytes.length * 8)
            : Math.min(req.quantity, Math.floor(dataBytes.length / 2));

        if (effectiveCount <= 0) {
            report.warnings++;
            continue;
        }

        const logicalStart = getLogicalStart(req.functionCode, req.startAddress);

        const slave = await findOrCreateSlave(connId, req.unitId, preferredName, report);
        if (!slave) {
            continue;
        }

        const result = await applyRegisterUpdate(
            connId,
            slave.id,
            req.functionCode,
            logicalStart,
            effectiveCount,
            dataBytes,
            report
        );

        report.updatedRegisters += result.updatedRegisters;
        report.createdRegisters += result.createdRegisters;
        report.skippedBits += result.skippedBits;
        report.processed++;
        affectedSlaves.add(slave.id);
        if (!firstAffectedTarget && (result.updatedRegisters > 0 || result.createdRegisters > 0)) {
            firstAffectedTarget = {
                connId,
                slaveId: slave.id,
                fc: req.functionCode
            };
        }
    }

    affectedSlaves.forEach(slaveId => {
        delete registerCache[slaveId];
    });
    await loadTree();
    if (firstAffectedTarget) {
        const node = deviceTree.find(n => n.connection.id === firstAffectedTarget.connId);
        const slave = node?.slaves.find(s => s.id === firstAffectedTarget.slaveId);
        const regType = regTypes.find(rt => rt.fc === firstAffectedTarget.fc);
        if (node && slave && regType) {
            setSelectedTreeKey(buildTreeKey('regtype', node.connection.id, slave.id, regType.fc));
            openRegisterTab(node.connection.id, slave, regType);
        } else {
            refreshTab();
        }
    } else {
        refreshTab();
    }

    return report;
}

async function importPrivateFrames(connId, rawText) {
    const report = {
        mode: IMPORT_MODE_PRIVATE,
        pairs: 0,
        processed: 0,
        createdRules: 0,
        updatedRules: 0,
        parseErrors: 0,
        unmatchedSends: 0,
        unmatchedReceives: 0,
        hexDetected: 0,
        asciiDetected: 0,
        errors: []
    };

    await loadTree();

    const selectedNode = deviceTree.find(n => n.connection.id === connId);
    const connName = selectedNode?.connection?.name || '';

    let config;
    try {
        config = await api.getPrivateProtocol(connId);
    } catch {
        config = {name: connName, rules: []};
    }

    const rules = Array.isArray(config.rules) ? JSON.parse(JSON.stringify(config.rules)) : [];
    const pairs = parsePrivateFramePairs(rawText, report);
    report.pairs = pairs.length;

    for (const pair of pairs) {
        const requestHex = pair.send.hex;
        const responseHex = pair.receive.hex;
        if (!requestHex || !responseHex) continue;

        if (pair.send.encoding === 'hex') report.hexDetected++;
        else report.asciiDetected++;
        if (pair.receive.encoding === 'hex') report.hexDetected++;
        else report.asciiDetected++;

        const existingIndex = rules.findIndex(rule => (
            Number(rule.matchMode || 0) === 0 &&
            String(rule.requestHex || '').trim().toUpperCase() === requestHex
        ));

        if (existingIndex >= 0) {
            rules[existingIndex].responseHex = responseHex;
            if (!Array.isArray(rules[existingIndex].randomConfig)) {
                rules[existingIndex].randomConfig = [];
            }
            report.updatedRules++;
        } else {
            rules.push({
                name: nextPrivateImportRuleName(rules),
                matchMode: 0,
                requestHex,
                responseHex,
                randomConfig: []
            });
            report.createdRules++;
        }
        report.processed++;
    }

    await api.savePrivateProtocol(connId, {
        name: config.name || connName,
        rules
    });

    return report;
}

async function ensureDefaultSlave(connId, nameHint) {
    await loadTree();
    const node = deviceTree.find(n => n.connection.id === connId);
    if (!node || (node.slaves && node.slaves.length)) return false;
    const baseName = (nameHint || node.connection.name || '从站 1').trim() || '从站 1';
    await api.createSlave(connId, {name: baseName, slaveAddr: 1});
    await loadTree();
    return true;
}

async function ensurePrivateProtocolConfig(connId, nameHint) {
    const name = (nameHint || '').trim();
    await api.savePrivateProtocol(connId, {name, rules: []});
}

function parseFramePairs(text, report) {
    const lines = text.split(/\r?\n/);
    const entries = [];

    lines.forEach((line, idx) => {
        const direction = detectModbusImportDirection(line);
        if (!direction) return;

        const rawPayload = extractModbusImportPayload(line);
        if (!rawPayload) {
            report.parseErrors++;
            return;
        }
        const parsed = parseHexPayload(rawPayload);
        if (!parsed) {
            report.parseErrors++;
            return;
        }

        entries.push({
            direction: direction === 'request' ? '发送' : '接收',
            deviceName: extractImportDeviceName(line),
            bytes: normalizeModbusImportBytes(parsed.bytes),
            lineNo: idx + 1
        });
    });

    const pending = [];
    const pairs = [];

    entries.forEach(entry => {
        if (entry.direction === '发送') {
            pending.push(entry);
            return;
        }

        const matchIndex = findLatestMatchingRequestIndex(pending, entry);
        if (matchIndex < 0) {
            report.unmatchedReceives++;
            return;
        }

        const [send] = pending.splice(matchIndex, 1);
        pairs.push({send, receive: entry, deviceName: send.deviceName || entry.deviceName || 'default'});
    });

    report.unmatchedSends += pending.length;

    return pairs;
}

function findLatestMatchingRequestIndex(pending, receiveEntry) {
    for (let i = pending.length - 1; i >= 0; i--) {
        if (modbusResponseMatchesRequest(pending[i].bytes, receiveEntry.bytes)) {
            return i;
        }
    }
    return -1;
}

function detectModbusImportDirection(line) {
    if (/Modbus\s*指令\s*应答|指令\s*应答|应答/.test(line)) return 'response';
    if (/侦听到?\s*Modbus\s*指令|侦听|接收到?\s*Modbus\s*指令|收到\s*Modbus\s*指令/.test(line)) return 'request';
    if (/发送/.test(line)) return 'request';
    if (/接收/.test(line)) return 'response';
    return '';
}

function extractModbusImportPayload(line) {
    const bracketPayload = chooseBestHexPayload([...line.matchAll(/<([^<>]+)>/g)].map(match => match[1]));
    if (bracketPayload) {
        return bracketPayload;
    }

    const markerMatch = line.match(/(?:侦听到?\s*Modbus\s*指令|接收到?\s*Modbus\s*指令|收到\s*Modbus\s*指令|Modbus\s*指令\s*应答|指令\s*应答|发送|接收|应答)\s*[:：]?\s*(.*)$/);
    if (markerMatch) {
        const markerPayload = chooseBestHexPayload([markerMatch[1]]);
        if (markerPayload) return markerPayload;
        return markerMatch[1].split(/[|｜]/)[0].trim();
    }

    const colonIndex = Math.max(line.lastIndexOf(':'), line.lastIndexOf('：'));
    if (colonIndex >= 0) {
        const tail = line.slice(colonIndex + 1);
        const tailPayload = chooseBestHexPayload([tail]);
        if (tailPayload) return tailPayload;
        return tail.split(/[|｜]/)[0].trim();
    }

    return '';
}

function extractImportDeviceName(line) {
    const matches = [...line.matchAll(/【([^】]+)】/g)].map(match => match[1].trim()).filter(Boolean);
    if (matches.length >= 3) return matches[2];
    return '';
}

function modbusResponseMatchesRequest(requestBytes, responseBytes) {
    const req = parseRequestForPairing(requestBytes);
    if (!req) return false;
    return req.protocol === 'tcp'
        ? tcpResponseMatchesRequest(responseBytes, req)
        : rtuResponseMatchesRequest(responseBytes, req);
}

function parseRequestForPairing(bytes) {
    const tcp = parseTCPRequest(bytes);
    if (tcp) return tcp;
    const rtu = parseRTURequest(bytes);
    return rtu && !rtu.error ? rtu : null;
}

function tcpResponseMatchesRequest(bytes, req) {
    if (bytes.length < 9) return false;
    const transactionId = (bytes[0] << 8) | bytes[1];
    const protocolId = (bytes[2] << 8) | bytes[3];
    const length = (bytes[4] << 8) | bytes[5];
    if (transactionId !== req.transactionId || protocolId !== 0 || length !== bytes.length - 6) return false;
    return responsePduMatchesRequest(bytes.slice(6), req);
}

function rtuResponseMatchesRequest(bytes, req) {
    if (bytes.length < 5 || !validateCRC(bytes)) return false;
    return responsePduMatchesRequest(bytes.slice(0, -2), req);
}

function responsePduMatchesRequest(pdu, req) {
    if (pdu.length < 2 || pdu[0] !== req.unitId) return false;
    const functionCode = pdu[1];
    if (functionCode & 0x80) {
        return (functionCode & 0x7F) === req.functionCode && pdu.length === 3;
    }
    if (functionCode !== req.functionCode) return false;

    if ([1, 2, 3, 4].includes(req.functionCode)) {
        if (pdu.length < 3) return false;
        const expectedBytes = req.functionCode === 1 || req.functionCode === 2
            ? Math.ceil(req.quantity / 8)
            : req.quantity * 2;
        return pdu[2] === expectedBytes && pdu.length === 3 + pdu[2];
    }

    if (req.functionCode === 5 || req.functionCode === 6) {
        return pdu.length === 6 &&
            pdu[2] === ((req.startAddress >> 8) & 0xFF) &&
            pdu[3] === (req.startAddress & 0xFF) &&
            req.writeData?.length === 2 &&
            pdu[4] === req.writeData[0] &&
            pdu[5] === req.writeData[1];
    }

    if (req.functionCode === 15 || req.functionCode === 16) {
        return pdu.length === 6 &&
            pdu[2] === ((req.startAddress >> 8) & 0xFF) &&
            pdu[3] === (req.startAddress & 0xFF) &&
            pdu[4] === ((req.quantity >> 8) & 0xFF) &&
            pdu[5] === (req.quantity & 0xFF);
    }

    return false;
}

function parsePrivateFramePairs(text, report) {
    const entries = [];
    let cursor = 0;

    while (cursor < text.length) {
        const nextSend = text.indexOf('【发送】', cursor);
        const nextReceive = text.indexOf('【接收】', cursor);
        const candidates = [nextSend, nextReceive].filter(pos => pos >= 0);
        if (!candidates.length) break;

        const entryStart = Math.min(...candidates);
        const direction = entryStart === nextSend ? '发送' : '接收';
        const payloadStart = text.indexOf('<', entryStart);
        if (payloadStart < 0) {
            report.parseErrors++;
            break;
        }
        const payloadEnd = text.indexOf('>', payloadStart + 1);
        if (payloadEnd < 0) {
            report.parseErrors++;
            break;
        }

        const rawPayload = text.slice(payloadStart + 1, payloadEnd);
        const parsed = parsePrivatePayload(rawPayload);
        if (!parsed) {
            report.parseErrors++;
        } else {
            entries.push({
                direction,
                bytes: parsed.bytes,
                hex: parsed.hex,
                encoding: parsed.encoding
            });
        }
        cursor = payloadEnd + 1;
    }

    const queue = [];
    const pairs = [];
    entries.forEach(entry => {
        if (entry.direction === '发送') {
            queue.push(entry);
            return;
        }
        if (!queue.length) {
            report.unmatchedReceives++;
            return;
        }
        const send = queue.shift();
        pairs.push({send, receive: entry});
    });

    report.unmatchedSends += queue.length;
    return pairs;
}

function parsePrivatePayload(raw) {
    const mixed = parsePrivateMixedPayload(raw);
    if (mixed) return mixed;

    const compactHex = raw.replace(/\s+/g, '').toUpperCase();
    if (compactHex && compactHex.length % 2 === 0 && /^[0-9A-F]+$/.test(compactHex)) {
        const parsed = parseHexPayload(raw);
        if (!parsed) return null;
        return {...parsed, encoding: 'hex'};
    }

    const normalized = raw.replace(/\r/g, '');
    if (!normalized.length) return null;
    const bytes = Array.from(new TextEncoder().encode(normalized));
    const hex = bytes.map(b => b.toString(16).toUpperCase().padStart(2, '0')).join('');
    return {bytes, hex, encoding: 'ascii'};
}

function parsePrivateMixedPayload(raw) {
    const separatorIndex = raw.search(/[|｜]/);
    if (separatorIndex < 0) return null;

    const hexPart = raw.slice(0, separatorIndex).trim();
    const compactHex = hexPart.replace(/\s+/g, '').toUpperCase();
    if (!compactHex || compactHex.length % 2 !== 0 || !/^[0-9A-F]+$/.test(compactHex)) {
        return null;
    }

    const parsed = parseHexPayload(hexPart);
    return parsed ? {...parsed, encoding: 'hex'} : null;
}

function nextPrivateImportRuleName(rules) {
    const used = new Set((Array.isArray(rules) ? rules : []).map(rule => String(rule?.name || '').trim()));
    let index = 1;
    while (used.has(`因子${index}`)) index++;
    return `因子${index}`;
}

function parseHexPayload(raw) {
    const hex = raw.replace(/[^0-9A-Fa-f]/g, '');
    if (!hex || hex.length % 2 !== 0) {
        return null;
    }
    const bytes = [];
    for (let i = 0; i < hex.length; i += 2) {
        const val = parseInt(hex.substr(i, 2), 16);
        if (Number.isNaN(val)) {
            return null;
        }
        bytes.push(val);
    }
    return {hex: hex.toUpperCase(), bytes};
}

function chooseBestHexPayload(candidates) {
    let best = null;
    candidates.forEach(candidate => {
        const parsed = parseStrictHexPayload(candidate);
        if (!parsed) return;
        if (!best || parsed.bytes.length > best.bytes.length) {
            best = parsed;
        }
    });
    return best ? best.hex : '';
}

function parseStrictHexPayload(raw) {
    if (!raw) return null;
    const parts = String(raw).split('|');
    for (let i = parts.length - 1; i >= 0; i--) {
        const compactHex = parts[i].trim().replace(/\s+/g, '').toUpperCase();
        if (!compactHex || compactHex.length % 2 !== 0 || !/^[0-9A-F]+$/.test(compactHex)) {
            continue;
        }
        return parseHexPayload(compactHex);
    }
    return null;
}

function normalizeModbusImportBytes(bytes) {
    return convertModbusTCPToRTU(bytes) || bytes;
}

function convertModbusTCPToRTU(bytes) {
    if (!Array.isArray(bytes) || bytes.length < 8) return null;
    const protocolId = (bytes[2] << 8) | bytes[3];
    if (protocolId !== 0) return null;
    const length = (bytes[4] << 8) | bytes[5];
    if (length < 2 || length !== bytes.length - 6) return null;
    const rtu = bytes.slice(6);
    const crc = crc16(rtu);
    return [...rtu, crc & 0xFF, (crc >> 8) & 0xFF];
}

function parseRequest(bytes, report) {
    const tcp = parseTCPRequest(bytes);
    if (tcp) return tcp;

    const rtu = parseRTURequest(bytes);
    if (rtu && rtu.error === 'crc') {
        report.crcErrors++;
        return null;
    }
    if (rtu) return rtu;

    report.parseErrors++;
    return null;
}

function parseResponse(bytes, protocol, report) {
    if (protocol === 'tcp') {
        const resp = parseTCPResponse(bytes);
        if (!resp) {
            report.parseErrors++;
            return null;
        }
        return resp;
    }

    const resp = parseRTUResponse(bytes);
    if (resp && resp.error === 'crc') {
        report.crcErrors++;
        return null;
    }
    if (!resp) {
        report.parseErrors++;
        return null;
    }
    return resp;
}

function parseTCPRequest(bytes) {
    if (bytes.length < 12) return null;
    const transactionId = (bytes[0] << 8) | bytes[1];
    const protocolId = (bytes[2] << 8) | bytes[3];
    if (protocolId !== 0) return null;
    const length = (bytes[4] << 8) | bytes[5];
    if (length !== bytes.length - 6) return null;
    return {
        protocol: 'tcp',
        transactionId,
        unitId: bytes[6],
        functionCode: bytes[7],
        startAddress: (bytes[8] << 8) | bytes[9],
        quantity: (bytes[10] << 8) | bytes[11]
    };
}

function parseTCPResponse(bytes) {
    if (bytes.length < 9) return null;
    const transactionId = (bytes[0] << 8) | bytes[1];
    const protocolId = (bytes[2] << 8) | bytes[3];
    if (protocolId !== 0) return null;
    const length = (bytes[4] << 8) | bytes[5];
    if (length !== bytes.length - 6) return null;
    const unitId = bytes[6];
    const functionCode = bytes[7];
    if (functionCode & 0x80) return null;
    const byteCount = bytes[8];
    if (bytes.length < 9 + byteCount) return null;
    const data = bytes.slice(9, 9 + byteCount);
    return {protocol: 'tcp', transactionId, unitId, functionCode, data};
}

function parseRTURequest(bytes) {
    if (bytes.length < 8) return null;
    if (!validateCRC(bytes)) {
        return {error: 'crc'};
    }
    return {
        protocol: 'rtu',
        unitId: bytes[0],
        functionCode: bytes[1],
        startAddress: (bytes[2] << 8) | bytes[3],
        quantity: (bytes[4] << 8) | bytes[5]
    };
}

function parseRTUResponse(bytes) {
    if (bytes.length < 5) return null;
    if (!validateCRC(bytes)) {
        return {error: 'crc'};
    }
    const unitId = bytes[0];
    const functionCode = bytes[1];
    if (functionCode & 0x80) return null;
    const byteCount = bytes[2];
    if (bytes.length < 3 + byteCount + 2) return null;
    const data = bytes.slice(3, 3 + byteCount);
    return {protocol: 'rtu', unitId, functionCode, data};
}

async function findOrCreateSlave(connId, slaveAddr, deviceName, report) {
    let node = deviceTree.find(n => n.connection.id === connId);
    if (!node) {
        if (report && report.errors) report.errors.push('?????');
        return null;
    }

    let slave = node.slaves.find(s => s.slaveAddr === slaveAddr);
    if (slave) return slave;

    const name = uniqueImportSlaveName(connId, deviceName || `?? ${slaveAddr}`, slaveAddr);
    try {
        await api.createSlave(connId, {name, slaveAddr});
        report.createdSlaves++;
        await loadTree();
        node = deviceTree.find(n => n.connection.id === connId);
        slave = node?.slaves.find(s => s.slaveAddr === slaveAddr);
        return slave || null;
    } catch (e) {
        if (report && report.errors) {
            const msg = e?.error || e?.message || '??????';
            report.errors.push(`???????${msg}`);
        }
        return null;
    }
}

function uniqueImportSlaveName(connId, baseName, slaveAddr) {
    const trimmedBase = (baseName || `?? ${slaveAddr}`).trim() || `?? ${slaveAddr}`;
    const used = new Set();
    deviceTree.forEach(node => {
        (node.slaves || []).forEach(slave => {
            used.add(String(slave.name || '').trim().toLowerCase());
        });
    });
    if (!used.has(trimmedBase.toLowerCase())) return trimmedBase;

    let candidate = `${trimmedBase}-${slaveAddr}`;
    let index = 1;
    while (used.has(candidate.toLowerCase())) {
        index++;
        candidate = `${trimmedBase}-${slaveAddr}-${index}`;
    }
    return candidate;
}

function getRegisterEndAddr(reg) {
    const rt = getRegType(reg.startAddr);
    if (!rt) return reg.startAddr;
    if (rt.fc === 1 || rt.fc === 2) {
        return reg.startAddr + (reg.hexData.length / 2) * 8 - 1;
    }
    return reg.startAddr + (reg.hexData.length / 4) - 1;
}

function isAddressCoveredByRegs(addr, regs) {
    return regs.some(reg => addr >= reg.startAddr && addr <= getRegisterEndAddr(reg));
}

async function ensureRegisterCache(connId, slaveId) {
    if (!registerCache[slaveId]) {
        try {
            registerCache[slaveId] = await api.getRegisters(connId, slaveId);
        } catch {
            registerCache[slaveId] = [];
        }
    }
}

async function applyRegisterUpdate(connId, slaveId, fc, logicalStart, quantity, dataBytes, report) {
    await ensureRegisterCache(connId, slaveId);

    const regs = registerCache[slaveId] || [];
    const regsOfType = regs.filter(r => getRegType(r.startAddr)?.fc === fc);
    const isBitType = fc === 1 || fc === 2;
    const logicalEnd = logicalStart + quantity - 1;

    let updatedRegisters = 0;
    let createdRegisters = 0;
    let skippedBits = 0;

    if (isBitType) {
        const bitValues = [];
        for (let i = 0; i < quantity; i++) {
            const byteIdx = Math.floor(i / 8);
            const bitIdx = i % 8;
            bitValues[i] = ((dataBytes[byteIdx] >> bitIdx) & 1) === 1;
        }

        for (const reg of regsOfType) {
            const regEnd = getRegisterEndAddr(reg);
            const overlapStart = Math.max(logicalStart, reg.startAddr);
            const overlapEnd = Math.min(logicalEnd, regEnd);
            if (overlapStart > overlapEnd) continue;

            const bytes = hexToBytes(reg.hexData.toUpperCase());
            for (let addr = overlapStart; addr <= overlapEnd; addr++) {
                const bitOffset = addr - reg.startAddr;
                const byteIdx = Math.floor(bitOffset / 8);
                const bitIdx = bitOffset % 8;
                const value = bitValues[addr - logicalStart];
                if (value) {
                    bytes[byteIdx] |= (1 << bitIdx);
                } else {
                    bytes[byteIdx] &= ~(1 << bitIdx);
                }
            }
            reg.hexData = bytesToHex(bytes);
            await api.updateRegister(connId, slaveId, reg.id, reg);
            updatedRegisters++;
        }

        const createdCoverage = new Set();
        for (let addr = logicalStart; addr <= logicalEnd; addr++) {
            if (isAddressCoveredByRegs(addr, regsOfType) || createdCoverage.has(addr)) {
                continue;
            }

            const blockStart = addr;
            const blockEnd = blockStart + 7;
            let canCreate = true;
            for (let a = blockStart; a <= blockEnd; a++) {
                if (isAddressCoveredByRegs(a, regsOfType) || createdCoverage.has(a)) {
                    canCreate = false;
                    break;
                }
            }
            if (!canCreate) {
                skippedBits++;
                continue;
            }

            let byteVal = 0;
            for (let bit = 0; bit < 8; bit++) {
                const addrPos = blockStart + bit;
                if (addrPos >= logicalStart && addrPos <= logicalEnd) {
                    const bitVal = bitValues[addrPos - logicalStart];
                    if (bitVal) {
                        byteVal |= (1 << bit);
                    }
                }
            }

            const hexData = bytesToHex([byteVal]);
            try {
                await api.createRegister(connId, slaveId, {
                    startAddr: blockStart,
                    hexData,
                    names: '',
                    coefficients: '',
                    jitterAmp: 0
                });
                createdRegisters++;
                for (let a = blockStart; a <= blockEnd; a++) {
                    createdCoverage.add(a);
                }
            } catch (e) {
                report.warnings++;
            }
        }
    } else {
        const regValues = [];
        for (let i = 0; i < quantity; i++) {
            const idx = i * 2;
            regValues[i] = [dataBytes[idx], dataBytes[idx + 1]];
        }

        const covered = new Set();
        for (const reg of regsOfType) {
            const regEnd = getRegisterEndAddr(reg);
            const overlapStart = Math.max(logicalStart, reg.startAddr);
            const overlapEnd = Math.min(logicalEnd, regEnd);
            if (overlapStart > overlapEnd) continue;

            let hexData = reg.hexData.toUpperCase();
            for (let addr = overlapStart; addr <= overlapEnd; addr++) {
                const offset = (addr - reg.startAddr) * 4;
                if (offset + 4 > hexData.length) continue;
                const value = regValues[addr - logicalStart];
                if (!value) continue;
                hexData = hexData.slice(0, offset) + bytesToHex(value) + hexData.slice(offset + 4);
                covered.add(addr);
            }
            reg.hexData = hexData;
            await api.updateRegister(connId, slaveId, reg.id, reg);
            updatedRegisters++;
        }

        let addr = logicalStart;
        while (addr <= logicalEnd) {
            if (covered.has(addr) || isAddressCoveredByRegs(addr, regsOfType)) {
                addr++;
                continue;
            }

            const segStart = addr;
            while (addr <= logicalEnd && !covered.has(addr) && !isAddressCoveredByRegs(addr, regsOfType)) {
                addr++;
            }
            const segEnd = addr - 1;

            let hexData = '';
            for (let a = segStart; a <= segEnd; a++) {
                const value = regValues[a - logicalStart] || [0x00, 0x00];
                hexData += bytesToHex(value);
            }

            try {
                await api.createRegister(connId, slaveId, {
                    startAddr: segStart,
                    hexData,
                    names: '',
                    coefficients: '',
                    jitterAmp: 0
                });
                createdRegisters++;
            } catch (e) {
                report.warnings++;
            }
        }
    }

    return {updatedRegisters, createdRegisters, skippedBits};
}

// Modal functions
function showModal(id) {
    document.getElementById(id).classList.add('show');
}

function closeModal(id) {
    document.getElementById(id).classList.remove('show');
}

// Device CRUD
function openAddDeviceModal() {
    document.getElementById('connectionModalTitle').textContent = '添加设备';
    document.getElementById('connId').value = '';
    document.getElementById('slaveId').value = '';
    document.getElementById('connName').value = '';
    document.getElementById('connPort').value = '';
    setSlaveAddrMode('specific', 1);
    showModal('connectionModal');
}

const addConnectionBtn = document.getElementById('addConnectionBtn');
if (addConnectionBtn) {
    addConnectionBtn.onclick = () => {
        openAddDeviceModal();
    };
}

document.querySelectorAll('input[name="slaveAddrMode"]').forEach(radio => {
    radio.addEventListener('change', () => {
        const input = document.getElementById('slaveAddr');
        const currentAddr = input?.value || input?.dataset.lastSpecificAddr || 1;
        if (radio.value === 'any') {
            if (input && currentAddr) input.dataset.lastSpecificAddr = currentAddr;
            setSlaveAddrMode('any');
        } else {
            setSlaveAddrMode('specific', input?.dataset.lastSpecificAddr || currentAddr || 1);
        }
    });
});

function editDevice(connId, slaveId) {
    const node = deviceTree.find(n => n.connection.id === connId);
    const slave = node?.slaves.find(s => s.id === slaveId);
    if (!node || !slave) return;

    document.getElementById('connectionModalTitle').textContent = '编辑设备';
    document.getElementById('connId').value = connId;
    document.getElementById('slaveId').value = slaveId;
    document.getElementById('connName').value = slave.name;
    document.getElementById('connPort').value = node.connection.port;
    setSlaveAddrMode(Number(slave.slaveAddr) === 0 ? 'any' : 'specific', slave.slaveAddr);
    showModal('connectionModal');
}

async function copyDevice(connId, slaveId) {
    const node = deviceTree.find(n => n.connection.id === connId);
    const slave = node?.slaves.find(s => s.id === slaveId);
    if (!node || !slave) {
        alert('复制失败：未找到设备');
        return;
    }

    const newName = buildCopyDeviceName(slave.name);
    const port = getNextPort();
    if (!port || port < 1 || port > 65535) {
        alert('复制失败：无法分配有效端口');
        return;
    }

    try {
        const newConn = await api.createConnection({name: newName, port});
        const newSlave = await api.createSlave(newConn.id, {
            name: newName,
            slaveAddr: slave.slaveAddr
        });

        let regs = [];
        try {
            regs = await api.getRegisters(connId, slaveId);
        } catch {
            regs = [];
        }

        for (const reg of regs) {
            await api.createRegister(newConn.id, newSlave.id, {
                startAddr: reg.startAddr,
                hexData: String(reg.hexData || '').toUpperCase(),
                names: reg.names || '',
                coefficients: reg.coefficients || '',
                jitterAmp: Number.isInteger(reg.jitterAmp) ? reg.jitterAmp : parseInt(reg.jitterAmp || 0, 10) || 0
            });
        }

        await loadTree();
    } catch (e) {
        alert('复制失败：' + (e.error || e.message));
    }
}

function getNextPort() {
    if (!deviceTree.length) return 1502;
    const maxPort = Math.max(...deviceTree.map(n => n.connection.port || 0));
    return maxPort + 1;
}
window.getNextPort = getNextPort;

function normalizeDeviceName(name) {
    return name.trim().toLowerCase();
}

function isDuplicateDeviceName(name, excludeSlaveId) {
    const normalized = normalizeDeviceName(name);
    if (!normalized) return false;
    return deviceTree.some(node => (
        node.slaves.some(slave => slave.id !== excludeSlaveId && normalizeDeviceName(slave.name) === normalized)
    ));
}

function hasAnyAddressDevice(port, excludeSlaveId) {
    const node = deviceTree.find(n => Number(n.connection.port) === Number(port));
    return !!node?.slaves.some(slave => slave.id !== excludeSlaveId && Number(slave.slaveAddr) === 0);
}

function buildCopyDeviceName(baseName) {
    const base = (baseName || '').trim() || '设备';
    let candidate = `${base}_副本`;
    if (!isDuplicateDeviceName(candidate)) return candidate;
    let index = 2;
    while (isDuplicateDeviceName(`${base}_副本${index}`)) {
        index++;
    }
    return `${base}_副本${index}`;
}

document.getElementById('connectionForm').onsubmit = async (e) => {
    e.preventDefault();

    const name = document.getElementById('connName').value.trim();
    const portInput = document.getElementById('connPort').value;
    const slaveAddrInput = document.getElementById('slaveAddr').value;
    const slaveAddrMode = getSlaveAddrMode();

    let port = portInput ? parseInt(portInput) : getNextPort();
    if (!port || port < 1 || port > 65535) {
        alert('请输入有效的端口号 (1-65535)');
        document.getElementById('connPort').focus();
        return;
    }

    let slaveAddr = 0;
    if (slaveAddrMode !== 'any') {
        slaveAddr = slaveAddrInput ? parseInt(slaveAddrInput) : 1;
    }
    if (slaveAddrMode !== 'any' && (!slaveAddr || slaveAddr < 1 || slaveAddr > 247)) {
        alert('请输入有效的从机地址 (1-247)');
        document.getElementById('slaveAddr').focus();
        return;
    }

    const connId = document.getElementById('connId').value;
    const slaveId = document.getElementById('slaveId').value;
    const slaveName = name || (slaveAddr === 0 ? '任意地址设备' : `从站${slaveAddr}`);
    let openAfterSave = null;

    if (isDuplicateDeviceName(slaveName, slaveId)) {
        alert('设备名称不能重复');
        document.getElementById('connName').focus();
        return;
    }

    if (slaveAddr === 0 && hasAnyAddressDevice(port, slaveId)) {
        alert('该端口已有任意地址设备');
        return;
    }

    try {
        if (slaveId) {
            const node = deviceTree.find(n => n.connection.id === connId);
            if (node && node.connection.port !== port) {
                alert('暂不支持修改端口，请删除后重新添加。');
                return;
            }
            const savedSlave = await api.updateSlave(connId, slaveId, {name: slaveName, slaveAddr});
            openAfterSave = {connId, slaveId: savedSlave?.id || slaveId};
        } else {
            let node = deviceTree.find(n => n.connection.port === port);
            let targetConnId = node?.connection.id;
            if (!targetConnId) {
                const conn = await api.createConnection({name: `端口${port}`, port});
                targetConnId = conn.id;
            }
            const savedSlave = await api.createSlave(targetConnId, {name: slaveName, slaveAddr});
            openAfterSave = {connId: targetConnId, slaveId: savedSlave?.id};
        }
        closeModal('connectionModal');
        await loadTree();
        if (openAfterSave?.connId && openAfterSave?.slaveId) {
            const node = deviceTree.find(n => n.connection.id === openAfterSave.connId);
            const slave = node?.slaves.find(s => s.id === openAfterSave.slaveId);
            if (node && slave) {
                await openFirstRegTypeIfAny(node.connection, slave);
            }
        }
    } catch (e) {
        alert('保存失败: ' + (e.error || e.message));
    }
};

async function deleteDevice(connId, slaveId) {
    if (!confirm('确定要删除此设备及其所有寄存器吗?')) return;
    try {
        await api.deleteSlave(connId, slaveId);
        delete registerCache[slaveId];
        closeTabsBySlave(slaveId);

        const node = deviceTree.find(n => n.connection.id === connId);
        if (node && node.slaves.length <= 1) {
            closeTabsByConnection(connId);
        }

        await loadTree();
    } catch (e) {
        alert('删除失败: ' + (e.error || e.message));
    }
}

// Register CRUD
function showAddRegister(connId, slaveId) {
    document.getElementById('registerModalTitle').textContent = '添加寄存器';
    document.getElementById('regConnId').value = connId;
    document.getElementById('regSlaveId').value = slaveId;
    document.getElementById('regId').value = '';
    document.getElementById('regStartAddr').value = '';
    document.getElementById('regHexData').value = '';
    document.getElementById('regNames').value = '';
    document.getElementById('regCoefficients').value = '';
    const randomEnabledEl = document.getElementById('regRandomEnabled');
    const jitterAmpEl = document.getElementById('regJitterAmp');
    if (randomEnabledEl) {
        randomEnabledEl.checked = false;
    }
    if (jitterAmpEl) {
        jitterAmpEl.value = '5';
    }
    toggleRegisterJitterInput(false);
    setRegisterHexError('');
    setRegisterJitterError('');
    showModal('registerModal');
}

async function showEditRegister(connId, slaveId, regId) {
    try {
        const reg = await api.getRegister(connId, slaveId, regId);
        document.getElementById('registerModalTitle').textContent = '编辑寄存器';
        document.getElementById('regConnId').value = connId;
        document.getElementById('regSlaveId').value = slaveId;
        document.getElementById('regId').value = regId;
        document.getElementById('regStartAddr').value = reg.startAddr;
        document.getElementById('regHexData').value = reg.hexData;
        // Handle names - could be array or comma-separated string
        const names = Array.isArray(reg.names) ? reg.names.join(',') : (reg.names || '');
        document.getElementById('regNames').value = names;
        // Handle coefficients - could be array or comma-separated string
        const coeffs = Array.isArray(reg.coefficients) ? reg.coefficients.join(',') : (reg.coefficients || '');
        document.getElementById('regCoefficients').value = coeffs;
        const randomEnabledEl = document.getElementById('regRandomEnabled');
        const jitterAmpEl = document.getElementById('regJitterAmp');
        const jitterAmp = Number.isInteger(reg.jitterAmp) ? reg.jitterAmp : parseInt(reg.jitterAmp || 0, 10);
        const enabled = !!jitterAmp;
        if (randomEnabledEl) {
            randomEnabledEl.checked = enabled;
        }
        if (jitterAmpEl) {
            jitterAmpEl.value = enabled ? String(jitterAmp) : '5';
        }
        toggleRegisterJitterInput(enabled);
        setRegisterHexError('');
        setRegisterJitterError('');
        showModal('registerModal');
    } catch (e) {
        alert('加载寄存器失败: ' + (e.error || e.message));
    }
}

async function deleteRegisterAddr(connId, slaveId, regId) {
    if (!confirm('确定要删除此寄存器块吗?')) return;
    try {
        await api.deleteRegister(connId, slaveId, regId);
        delete registerCache[slaveId];
        refreshTab();
        await loadTree();
    } catch (e) {
        alert('删除失败: ' + (e.error || e.message));
    }
}

function setRegisterHexError(message) {
    const el = document.getElementById('regHexError');
    if (!el) return;
    if (message) {
        el.textContent = message;
        el.style.display = 'block';
    } else {
        el.textContent = '';
        el.style.display = 'none';
    }
}

function setRegisterJitterError(message) {
    const el = document.getElementById('regJitterError');
    if (!el) return;
    if (message) {
        el.textContent = message;
        el.style.display = 'block';
    } else {
        el.textContent = '';
        el.style.display = 'none';
    }
}

function toggleRegisterJitterInput(enabled, withDefault = false) {
    const group = document.getElementById('regJitterGroup');
    const input = document.getElementById('regJitterAmp');
    if (!group || !input) return;

    group.style.display = enabled ? '' : 'none';
    if (enabled && withDefault) {
        input.value = '5';
    }
    if (!enabled) {
        setRegisterJitterError('');
    }
}

document.getElementById('registerForm').onsubmit = async (e) => {
    e.preventDefault();
    const connId = document.getElementById('regConnId').value;
    const slaveId = document.getElementById('regSlaveId').value;
    const id = document.getElementById('regId').value;
    const startAddrVal = document.getElementById('regStartAddr').value;
    const hexInputEl = document.getElementById('regHexData');
    const randomEnabledEl = document.getElementById('regRandomEnabled');
    const jitterAmpEl = document.getElementById('regJitterAmp');
    const rawHex = hexInputEl.value.trim().toUpperCase();
    if (!rawHex) {
        if (id) {
            setRegisterHexError('清空并保存会删除该寄存器块。');
            if (!confirm('清空并保存将删除该寄存器块，是否继续？')) {
                hexInputEl.focus();
                return;
            }
            try {
                await api.deleteRegister(connId, slaveId, id);
                closeModal('registerModal');
                delete registerCache[slaveId];
                refreshTab();
                await loadTree();
            } catch (e) {
                setRegisterHexError(`删除失败：${e.error || e.message}`);
            }
            return;
        }
        setRegisterHexError('十六进制数据不能为空。');
        hexInputEl.focus();
        return;
    }
    const startAddr = parseInt(startAddrVal);
    const regType = getRegType(startAddr);
    if (!/^[0-9A-F]+$/.test(rawHex)) {
        setRegisterHexError('只能输入 0-9、A-F。');
        hexInputEl.focus();
        return;
    }
    if (regType) {
        const isBitType = regType.fc === 1 || regType.fc === 2;
        if ((isBitType && rawHex.length % 2 !== 0) || (!isBitType && rawHex.length % 4 !== 0)) {
            const hint = isBitType ? '线圈/离散输入需为 2 的倍数字符' : '寄存器需为 4 的倍数字符';
            setRegisterHexError(`长度不合法：${hint}。`);
            hexInputEl.focus();
            return;
        }
    }
    setRegisterHexError('');

    let jitterAmp = 0;
    if (randomEnabledEl && randomEnabledEl.checked) {
        const rawJitter = jitterAmpEl ? jitterAmpEl.value.trim() : '';
        if (!/^\d+$/.test(rawJitter)) {
            setRegisterJitterError('请输入 0-65535 的整数。');
            jitterAmpEl?.focus();
            return;
        }
        jitterAmp = parseInt(rawJitter, 10);
        if (jitterAmp < 0 || jitterAmp > 65535) {
            setRegisterJitterError('抖动范围必须在 0-65535 之间。');
            jitterAmpEl?.focus();
            return;
        }
    }
    setRegisterJitterError('');

    const data = {
        startAddr: startAddr,
        hexData: rawHex,
        names: document.getElementById('regNames').value,
        coefficients: document.getElementById('regCoefficients').value,
        jitterAmp: jitterAmp
    };

    try {
        if (id) {
            await api.updateRegister(connId, slaveId, id, data);
        } else {
            await api.createRegister(connId, slaveId, data);
        }
        closeModal('registerModal');
        delete registerCache[slaveId];
        refreshTab();
        await loadTree();
    } catch (e) {
        alert('保存失败: ' + (e.error || e.message));
    }
};

document.getElementById('regHexData').addEventListener('input', () => {
    setRegisterHexError('');
});

document.getElementById('regRandomEnabled').addEventListener('change', (e) => {
    toggleRegisterJitterInput(e.target.checked, e.target.checked);
});

document.getElementById('regJitterAmp').addEventListener('input', () => {
    setRegisterJitterError('');
});

// Load data
async function loadTree() {
    try {
        deviceTree = await api.getTree();
        renderTree();
    } catch (e) {
        console.error('加载设备树失败:', e);
    }
}

// Init
ensureModbusTreeFooter();
loadTree();

