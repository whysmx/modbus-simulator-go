(() => {
    const versions = [
        {
            version: 'v2.3',
            date: '2026-12-17',
            current: true,
            changes: [
                '新增首页更新日志，点击版本号即可查看历史版本内容。'
            ]
        },
        {
            version: 'v2.2',
            date: '2026-12-17',
            changes: [
                '修复 TCP 监听空闲时 CPU 占用过高的问题。',
                '为监听失败增加退避间隔，减少重复重试造成的 CPU 消耗。'
            ]
        },
        {
            version: 'v2.1',
            changes: [
                '支持任意从机地址响应请求。',
                '导入调试报文时自动匹配请求与响应帧。',
                '清空寄存器数据并保存时，自动删除对应寄存器块。',
                '增加寄存器快捷操作入口和 ADW2xx 四回路示例配置。'
            ]
        },
        {
            version: 'v2.0',
            date: '2026-04-27',
            changes: [
                '增加私有 TCP 协议配置与调试界面。',
                '调整设备树分组、排序和相关导入流程。'
            ]
        },
        {
            version: 'v1.6',
            date: '2026-02-11',
            changes: [
                '新增寄存器随机抖动幅度设置。'
            ]
        },
        {
            version: 'v1.5',
            date: '2026-02-03',
            changes: [
                '优化设备和寄存器的编辑流程。',
                '调整数据导入操作与表单校验。'
            ]
        },
        {
            version: 'v0.1.0',
            date: '2026-02-03',
            changes: [
                '更新设备模拟器首页界面与样式。',
                '增加 Windows 发布流程。'
            ]
        }
    ];

    const versionBadge = document.getElementById('versionBadge');
    const dialog = document.getElementById('changelogDialog');
    const changelogList = document.getElementById('changelogList');
    const closeButton = dialog?.querySelector('[data-changelog-close]');

    if (!versionBadge || !dialog || !changelogList || !closeButton) {
        return;
    }

    versions.forEach((version) => {
        const entry = document.createElement('li');
        entry.className = 'changelog-entry';

        const header = document.createElement('div');
        header.className = 'changelog-entry-header';

        const versionLabel = document.createElement('span');
        versionLabel.className = 'changelog-version';
        versionLabel.textContent = version.version;
        header.appendChild(versionLabel);

        if (version.date) {
            const date = document.createElement('time');
            date.className = 'changelog-date';
            date.dateTime = version.date;
            date.textContent = version.date;
            header.appendChild(date);
        }

        if (version.current) {
            const currentLabel = document.createElement('span');
            currentLabel.className = 'changelog-current';
            currentLabel.textContent = '当前版本';
            header.appendChild(currentLabel);
        }

        const changes = document.createElement('ul');
        version.changes.forEach((change) => {
            const item = document.createElement('li');
            item.textContent = change;
            changes.appendChild(item);
        });

        entry.append(header, changes);
        changelogList.appendChild(entry);
    });

    let opener = null;

    versionBadge.addEventListener('click', () => {
        opener = document.activeElement;
        dialog.showModal();
        closeButton.focus();
    });

    closeButton.addEventListener('click', () => {
        dialog.close();
    });

    dialog.addEventListener('click', (event) => {
        if (event.target === dialog) {
            dialog.close();
        }
    });

    dialog.addEventListener('close', () => {
        if (opener instanceof HTMLElement && opener.isConnected) {
            opener.focus();
        }
        opener = null;
    });
})();
