/**
 * Network Alias 主面板逻辑
 * - 监听 chrome.devtools.network.onRequestFinished
 * - 表格 / 分栏双视图
 * - 接口别名持久化（chrome.storage.local）
 */
(function () {
  const {
    buildAliasKey,
    lookupAlias,
    applyAliasesToRecords,
    extractDisplayName,
    extractUrlPath,
    loadAliases,
    saveAliasForRequest,
    mergeAliases,
    loadSettings,
    saveSettings
  } = NeStorage;

  const { extractAliasesFromImport } = NeImportAliases;

  const { MIN_SIDEBAR_WIDTH, MAX_SIDEBAR_WIDTH } = NeStorageDefaults || {
    MIN_SIDEBAR_WIDTH: 160,
    MAX_SIDEBAR_WIDTH: 600
  };

  const {
    formatDateTime,
    formatBytes,
    formatDuration,
    getParserLabel,
    tryParseJson,
    headersToObject,
    RESOURCE_FILTER_TABS,
    classifyResourceType,
    isRequestFailed,
    matchesResourceFilter,
    parseUrlQueryParams,
    textMatchesSearch,
    extractBizResult,
    isRecordFailed
  } = NeUtils;

  const { bindBodyActionBar, hideBodyActionBar } = NeBodyActions;

  const {
    TABLE_COLUMNS,
    mergeColumnWidths,
    normalizeVisibleColumns,
    getColumnById,
    getSortValue
  } = NeTableColumns;

  const { parseInitiator, renderInitiatorView } = NeInitiator;
  const { buildGeneralFromHar, renderGeneralView } = NeGeneralInfo;
  const {
    usesJsonTree,
    renderBodyContent,
    renderRawBody,
    getRawBodyText
  } = NeContentRenderer;

  /** @type {Array<object>} 已捕获请求记录 */
  let records = [];
  /** @type {Record<string, string>} 别名映射 aliasKey -> alias */
  let aliases = {};
  let selectedId = null;
  let nextId = 1;
  let preserveLog = false;
  let viewMode = 'table';
  let activeTab = 'response';
  let jsonViewer = null;
  /** @type {number} 分栏左侧宽度（px） */
  let sidebarWidth = 220;
  /** @type {string} 资源类型筛选：all | fetch | doc ... */
  let resourceFilter = 'all';
  /** @type {Record<string, number>} 表格列宽 */
  let columnWidths = {};
  /** @type {string[]} 当前显示的列 id */
  let visibleColumns = [];
  /** @type {string|null} 排序列 id，null 表示按请求时间（捕获顺序） */
  let sortColumn = null;
  /** @type {'asc'|'desc'|null} */
  let sortDirection = null;
  /** @type {'preview'|'raw'} 响应/请求内容子 Tab */
  let bodySubTab = 'preview';
  /** 双击设别名后短暂忽略列表 click */
  let suppressListClickUntil = 0;
  /** 拖动列顺序后短暂忽略排序 click */
  let suppressSortClickUntil = 0;
  /** 当前正在拖动的列 id */
  let draggingColumnId = null;
  /** 全字匹配（顶部 URL 过滤与详情 JSON 搜索共用，持久化） */
  let wholeWordMatch = false;

  // DOM
  const filterInput = document.getElementById('filterInput');
  const filterWholeWord = document.getElementById('filterWholeWord');
  const btnFilterClear = document.getElementById('btnFilterClear');
  const resourceFiltersEl = document.getElementById('resourceFilters');
  const btnClear = document.getElementById('btnClear');
  const btnExport = document.getElementById('btnExport');
  const btnImportAliases = document.getElementById('btnImportAliases');
  const preserveLogEl = document.getElementById('preserveLog');
  const btnCloseSplit = document.getElementById('btnCloseSplit');
  const tableWrap = document.getElementById('tableWrap');
  const splitWrap = document.getElementById('splitWrap');
  const sidebar = document.getElementById('sidebar');
  const sidebarResizer = document.getElementById('sidebarResizer');
  const tableColgroup = document.getElementById('tableColgroup');
  const tableHeadRow = document.getElementById('tableHeadRow');
  const dataTable = document.getElementById('dataTable');
  const columnMenu = document.getElementById('columnMenu');
  const tableBody = document.getElementById('tableBody');
  const requestList = document.getElementById('requestList');
  const detailTabs = document.getElementById('detailTabs');
  const detailToolbar = document.getElementById('detailToolbar');
  const detailContent = document.getElementById('detailContent');
  const pathHint = document.getElementById('pathHint');
  const bodySubRow = document.getElementById('bodySubRow');
  const bodySubTabsEl = document.getElementById('bodySubTabs');
  const bodyActionBar = document.getElementById('bodyActionBar');
  let copyToastTimer = null;
  const statusBar = document.getElementById('statusBar');
  const nodeSearch = document.getElementById('nodeSearch');
  const searchCase = document.getElementById('searchCase');
  const searchFuzzy = document.getElementById('searchFuzzy');
  const searchWholeWord = document.getElementById('searchWholeWord');
  const searchLoop = document.getElementById('searchLoop');
  const searchCount = document.getElementById('searchCount');
  const searchPrev = document.getElementById('searchPrev');
  const searchNext = document.getElementById('searchNext');
  const importFile = document.getElementById('importFile');

  /**
   * 初始化：加载设置与别名，绑定事件，开始监听网络
   */
  async function init() {
    aliases = await loadAliases();
    const settings = await loadSettings();
    preserveLog = settings.preserveLog;
    viewMode = settings.viewMode || 'table';
    sidebarWidth = settings.sidebarWidth || 220;
    resourceFilter = settings.resourceFilter || 'all';
    columnWidths = mergeColumnWidths(settings.columnWidths);
    visibleColumns = normalizeVisibleColumns(settings.visibleColumns);
    sortColumn = settings.sortColumn || null;
    sortDirection = settings.sortDirection || null;
    bodySubTab = settings.bodySubTab === 'raw' ? 'raw' : 'preview';
    wholeWordMatch = !!settings.wholeWordMatch;
    preserveLogEl.checked = preserveLog;
    syncWholeWordCheckboxes();
    applySidebarWidth(sidebarWidth);
    buildTableHead();
    setViewMode(viewMode, false);
    buildResourceFilterTabs();
    setResourceFilterActive(resourceFilter);
    updateFilterClearBtn();

    bindEvents();
    bindSidebarResizer();
    bindColumnHeaderMenu();
    listenNetwork();

    // 页面导航时若不保留记录则清空
    if (chrome.devtools && chrome.devtools.network.onNavigated) {
      chrome.devtools.network.onNavigated.addListener(() => {
        if (!preserveLog) {
          records = [];
          selectedId = null;
          render();
        }
      });
    }
  }

  /**
   * 构建资源类型过滤按钮行
   */
  function buildResourceFilterTabs() {
    if (!resourceFiltersEl) return;
    resourceFiltersEl.innerHTML = '';
    RESOURCE_FILTER_TABS.forEach((tab) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.filter = tab.id;
      btn.textContent = tab.label;
      btn.title = `筛选：${tab.label}`;
      btn.addEventListener('click', () => {
        resourceFilter = tab.id;
        setResourceFilterActive(tab.id);
        saveSettings({ resourceFilter: tab.id });
        render();
      });
      resourceFiltersEl.appendChild(btn);
    });
  }

  /** 更新资源类型按钮激活态 */
  function setResourceFilterActive(filterId) {
    if (!resourceFiltersEl) return;
    resourceFiltersEl.querySelectorAll('button').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.filter === filterId);
    });
  }

  /**
   * 同步两处「全字」勾选状态并写回设置
   * @param {boolean} checked
   */
  function setWholeWordMatch(checked) {
    wholeWordMatch = !!checked;
    syncWholeWordCheckboxes();
    saveSettings({ wholeWordMatch });
    render();
    if (jsonViewer) {
      jsonViewer.setSearchOptions(getJsonSearchOptions());
      updateSearchCount();
    }
  }

  /** 顶部过滤栏与详情搜索栏的全字勾选保持一致 */
  function syncWholeWordCheckboxes() {
    if (filterWholeWord) filterWholeWord.checked = wholeWordMatch;
    if (searchWholeWord) searchWholeWord.checked = wholeWordMatch;
  }

  /** JSON 节点搜索参数（与详情工具栏勾选一致） */
  function getJsonSearchOptions() {
    return {
      query: nodeSearch.value,
      caseSensitive: searchCase.checked,
      fuzzy: searchFuzzy.checked,
      wholeWord: wholeWordMatch
    };
  }

  /** URL 过滤框有内容时显示清空按钮 */
  function updateFilterClearBtn() {
    if (!btnFilterClear || !filterInput) return;
    const hasText = !!(filterInput.value || '').trim();
    btnFilterClear.hidden = !hasText;
  }

  function bindEvents() {
    filterInput.addEventListener('input', () => {
      updateFilterClearBtn();
      render();
    });
    if (filterWholeWord) {
      filterWholeWord.addEventListener('change', () => {
        setWholeWordMatch(filterWholeWord.checked);
      });
    }
    btnFilterClear.addEventListener('click', () => {
      filterInput.value = '';
      updateFilterClearBtn();
      render();
      filterInput.focus();
    });
    btnClear.addEventListener('click', () => {
      records = [];
      selectedId = null;
      render();
    });
    btnExport.addEventListener('click', exportData);
    btnImportAliases.addEventListener('click', () => importFile.click());
    importFile.addEventListener('change', onImportAliases);

    preserveLogEl.addEventListener('change', () => {
      preserveLog = preserveLogEl.checked;
      saveSettings({ preserveLog });
    });

    btnCloseSplit.addEventListener('click', () => {
      setViewMode('table');
      saveSettings({ viewMode: 'table' });
    });

    detailTabs.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.tab;
        detailTabs.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
        renderDetail();
      });
    });

    if (bodySubTabsEl) {
      bodySubTabsEl.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          const sub = btn.dataset.subtab;
          if (sub === 'preview' || sub === 'raw') {
            bodySubTab = sub;
            saveSettings({ bodySubTab: sub });
            bodySubTabsEl.querySelectorAll('button').forEach((b) => {
              b.classList.toggle('active', b === btn);
            });
            renderDetail();
          }
        });
      });
    }

    if (detailToolbar) detailToolbar.classList.add('hidden');

    const applySearch = () => {
      if (!jsonViewer) return;
      jsonViewer.setSearchOptions(getJsonSearchOptions());
      updateSearchCount();
    };
    nodeSearch.addEventListener('input', applySearch);
    searchCase.addEventListener('change', applySearch);
    searchFuzzy.addEventListener('change', applySearch);
    if (searchWholeWord) {
      searchWholeWord.addEventListener('change', () => {
        setWholeWordMatch(searchWholeWord.checked);
      });
    }
    searchNext.addEventListener('click', () => goSearchMatch(1));
    searchPrev.addEventListener('click', () => goSearchMatch(-1));
    nodeSearch.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') goSearchMatch(e.shiftKey ? -1 : 1);
    });

    document.addEventListener('keydown', (e) => {
      const filtered = getDisplayRecords();
      if (!filtered.length) return;
      const idx = filtered.findIndex((r) => r.id === selectedId);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const next = filtered[Math.min(idx + 1, filtered.length - 1)] || filtered[0];
        selectRecord(next.id);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prev = filtered[Math.max(idx - 1, 0)] || filtered[filtered.length - 1];
        selectRecord(prev.id);
      }
    });
  }

  /**
   * 应用并保存分栏左侧宽度
   * @param {number} width
   */
  function applySidebarWidth(width) {
    if (!sidebar) return;
    sidebar.style.width = `${width}px`;
  }

  /**
   * 分栏左侧拖拽调整宽度，松手后写入 storage
   */
  function bindSidebarResizer() {
    if (!sidebarResizer || !sidebar || !splitWrap) return;

    let dragging = false;
    let startX = 0;
    let startWidth = 0;

    const onMove = (e) => {
      if (!dragging) return;
      const delta = e.clientX - startX;
      const maxW = Math.min(
        MAX_SIDEBAR_WIDTH,
        Math.floor(splitWrap.clientWidth * 0.6)
      );
      const next = Math.max(MIN_SIDEBAR_WIDTH, Math.min(maxW, startWidth + delta));
      sidebarWidth = next;
      applySidebarWidth(next);
    };

    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      sidebarResizer.classList.remove('dragging');
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      saveSettings({ sidebarWidth });
    };

    sidebarResizer.addEventListener('mousedown', (e) => {
      e.preventDefault();
      dragging = true;
      startX = e.clientX;
      startWidth = sidebar.offsetWidth;
      sidebarResizer.classList.add('dragging');
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
  }

  /**
   * 切换表格 / 分栏视图
   * @param {'table'|'split'} mode
   * @param {boolean} [doRender=true]
   */
  function setViewMode(mode, doRender = true) {
    viewMode = mode;
    const isTable = mode === 'table';
    tableWrap.classList.toggle('active', isTable);
    splitWrap.classList.toggle('active', !isTable);
    if (doRender) render();
  }

  /** 进入分栏视图并选中指定记录 */
  function openSplitView(recordId) {
    if (recordId != null) selectedId = recordId;
    setViewMode('split');
    saveSettings({ viewMode: 'split' });
  }

  /**
   * 调整可见列顺序（表头拖拽）
   * @param {string} fromColId
   * @param {string} toColId
   */
  function reorderVisibleColumns(fromColId, toColId) {
    const fromIdx = visibleColumns.indexOf(fromColId);
    const toIdx = visibleColumns.indexOf(toColId);
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;
    const next = [...visibleColumns];
    next.splice(fromIdx, 1);
    next.splice(toIdx, 0, fromColId);
    visibleColumns = next;
    saveSettings({ visibleColumns: [...visibleColumns] });
    buildTableHead();
    if (viewMode === 'table') renderTable();
  }

  /**
   * 表头标签区拖拽：调整列顺序（与列宽 resizer、点击排序互不干扰）
   * @param {HTMLTableCellElement} th
   * @param {string} colId
   */
  function bindThColumnReorder(th, colId) {
    const labelWrap = th.querySelector('.th-label-wrap');
    if (!labelWrap) return;

    labelWrap.setAttribute('draggable', 'true');
    labelWrap.title = '拖动调整列顺序；点击切换排序（升序→降序→默认）';

    labelWrap.addEventListener('dragstart', (e) => {
      e.stopPropagation();
      draggingColumnId = colId;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', colId);
      th.classList.add('th-drag-source');
    });

    labelWrap.addEventListener('dragend', () => {
      draggingColumnId = null;
      if (tableHeadRow) {
        tableHeadRow.querySelectorAll('th').forEach((cell) => {
          cell.classList.remove('th-drag-source', 'th-drag-over');
        });
      }
    });

    th.addEventListener('dragover', (e) => {
      if (!draggingColumnId || draggingColumnId === colId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      th.classList.add('th-drag-over');
    });

    th.addEventListener('dragleave', (e) => {
      if (!th.contains(e.relatedTarget)) {
        th.classList.remove('th-drag-over');
      }
    });

    th.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      th.classList.remove('th-drag-over');
      const fromId = e.dataTransfer.getData('text/plain') || draggingColumnId;
      if (fromId && fromId !== colId) {
        suppressSortClickUntil = Date.now() + 400;
        reorderVisibleColumns(fromId, colId);
      }
    });
  }

  /**
   * 构建表头与 colgroup（列宽、拖拽手柄、右键菜单目标）
   */
  function buildTableHead() {
    if (!tableColgroup || !tableHeadRow) return;

    tableColgroup.innerHTML = '';
    tableHeadRow.innerHTML = '';

    visibleColumns.forEach((colId) => {
      const col = getColumnById(colId);
      if (!col) return;

      const colEl = document.createElement('col');
      colEl.dataset.col = colId;
      colEl.style.width = `${columnWidths[colId]}px`;
      tableColgroup.appendChild(colEl);

      const th = document.createElement('th');
      th.dataset.col = colId;

      const labelWrap = document.createElement('span');
      labelWrap.className = 'th-label-wrap';
      labelWrap.addEventListener('click', (e) => {
        e.stopPropagation();
        if (Date.now() < suppressSortClickUntil) return;
        cycleSort(colId);
      });

      const label = document.createElement('span');
      label.className = 'th-label';
      label.textContent = col.label;

      const sortEl = document.createElement('span');
      sortEl.className = 'th-sort';
      applySortIndicator(sortEl, colId);

      labelWrap.appendChild(label);
      labelWrap.appendChild(sortEl);
      th.appendChild(labelWrap);

      const resizer = document.createElement('span');
      resizer.className = 'th-resizer';
      resizer.title = '拖动调整列宽';
      bindThResizer(resizer, colId);
      th.appendChild(resizer);
      bindThColumnReorder(th, colId);
      tableHeadRow.appendChild(th);
    });
  }

  /**
   * 绑定表头列宽拖拽
   */
  function bindThResizer(handle, colId) {
    const colDef = getColumnById(colId);
    if (!colDef) return;

    let dragging = false;
    let startX = 0;
    let startW = 0;

    const onMove = (e) => {
      if (!dragging) return;
      const next = Math.max(colDef.minWidth, startW + (e.clientX - startX));
      columnWidths[colId] = next;
      const colEl = tableColgroup.querySelector(`col[data-col="${colId}"]`);
      if (colEl) colEl.style.width = `${next}px`;
    };

    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      handle.classList.remove('dragging');
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      saveSettings({ columnWidths: { ...columnWidths } });
    };

    handle.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragging = true;
      startX = e.clientX;
      startW = columnWidths[colId];
      handle.classList.add('dragging');
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
  }

  /**
   * 表头右键：勾选需要显示的列
   */
  function bindColumnHeaderMenu() {
    if (!dataTable || !columnMenu || !tableHeadRow) return;

    const hideMenu = () => {
      columnMenu.hidden = true;
    };

    document.addEventListener('click', hideMenu);
    columnMenu.addEventListener('click', (e) => e.stopPropagation());

    tableHeadRow.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showColumnMenu(e.clientX, e.clientY);
    });

    function showColumnMenu(x, y) {
      columnMenu.innerHTML = '';
      const title = document.createElement('div');
      title.className = 'column-menu-title';
      title.textContent = '显示列';
      columnMenu.appendChild(title);

      const visibleCount = visibleColumns.length;

      TABLE_COLUMNS.forEach((col) => {
        const label = document.createElement('label');
        const checked = visibleColumns.includes(col.id);
        const onlyOne = visibleCount === 1 && checked;
        if (onlyOne) label.classList.add('disabled');

        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = checked;
        input.disabled = onlyOne;
        input.addEventListener('change', () => {
          if (input.checked) {
            if (!visibleColumns.includes(col.id)) {
              visibleColumns.push(col.id);
            }
          } else if (visibleColumns.length > 1) {
            visibleColumns = visibleColumns.filter((id) => id !== col.id);
          } else {
            return;
          }
          visibleColumns = normalizeVisibleColumns(visibleColumns);
          saveSettings({ visibleColumns: [...visibleColumns] });
          buildTableHead();
          renderTable();
          showColumnMenu(x, y);
        });

        label.appendChild(input);
        label.appendChild(document.createTextNode(col.label));
        columnMenu.appendChild(label);
      });

      columnMenu.hidden = false;
      columnMenu.style.left = `${x}px`;
      columnMenu.style.top = `${y}px`;

      const rect = columnMenu.getBoundingClientRect();
      if (rect.right > window.innerWidth) {
        columnMenu.style.left = `${Math.max(0, x - rect.width)}px`;
      }
      if (rect.bottom > window.innerHeight) {
        columnMenu.style.top = `${Math.max(0, y - rect.height)}px`;
      }
    }
  }

  /**
   * 表头排序三态切换：无 → 升序 → 降序 → 无（恢复按请求时间）
   */
  function cycleSort(colId) {
    if (sortColumn !== colId) {
      sortColumn = colId;
      sortDirection = 'asc';
    } else if (sortDirection === 'asc') {
      sortDirection = 'desc';
    } else {
      sortColumn = null;
      sortDirection = null;
    }
    saveSettings({ sortColumn, sortDirection });
    buildTableHead();
    render();
  }

  function applySortIndicator(el, colId) {
    el.classList.remove('asc', 'desc');
    if (sortColumn === colId && sortDirection) {
      el.classList.add(sortDirection);
    }
  }

  /**
   * 过滤后排序（默认保持捕获顺序 = 请求时间先后）
   */
  function getDisplayRecords() {
    const list = getFilteredRecords();
    if (!sortColumn || !sortDirection) return list;

    const col = getColumnById(sortColumn);
    const dir = sortDirection === 'asc' ? 1 : -1;

    return [...list].sort((a, b) => {
      const va = getSortValue(a, sortColumn);
      const vb = getSortValue(b, sortColumn);
      if (col && (col.sortType === 'number' || col.sortType === 'time')) {
        return (Number(va) - Number(vb)) * dir;
      }
      const sa = String(va);
      const sb = String(vb);
      if (sa < sb) return -1 * dir;
      if (sa > sb) return 1 * dir;
      return 0;
    });
  }

  /** 显示/更新 Preview · Response 子 Tab */
  function updateBodySubTabsVisibility() {
    if (!bodySubRow) return;
    const show = activeTab === 'response' || activeTab === 'request';
    bodySubRow.hidden = !show;
    if (!show) {
      hideBodyActionBar(bodyActionBar);
      return;
    }
    const rawBtn = bodySubTabsEl && bodySubTabsEl.querySelector('[data-subtab="raw"]');
    if (rawBtn) {
      rawBtn.textContent = activeTab === 'response' ? 'Response' : 'Request';
    }
    if (bodySubTabsEl) {
      bodySubTabsEl.querySelectorAll('button').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.subtab === bodySubTab);
      });
    }
  }

  /** 绑定 Preview/Response 操作栏（复制等） */
  function setupBodyActionBar(record) {
    if (!bodyActionBar || !record) return;
    bindBodyActionBar(bodyActionBar, {
      record,
      tab: activeTab,
      bodySubTab,
      getRawBodyText,
      onCopyDone: showCopyToast
    });
  }

  function showCopyToast(msg) {
    if (!statusBar) return;
    const prev = statusBar.dataset.prev || statusBar.textContent;
    if (!statusBar.dataset.prev) statusBar.dataset.prev = prev;
    statusBar.textContent = msg;
    clearTimeout(copyToastTimer);
    copyToastTimer = setTimeout(() => {
      const filtered = getFilteredRecords();
      statusBar.textContent = `${filtered.length} / ${records.length} 记录`;
      delete statusBar.dataset.prev;
    }, 1500);
  }

  /** 更新路径提示：请求 Tab 下拆分 baseUrl 与 Query */
  function updatePathHint(record) {
    if (!pathHint) return;
    if (activeTab === 'general') {
      pathHint.textContent = '';
      pathHint.hidden = true;
      return;
    }
    pathHint.hidden = false;
    if (activeTab === 'request' && record.queryParamsList && record.queryParamsList.length) {
      pathHint.innerHTML = '';
      const method = document.createElement('span');
      method.className = 'path-method';
      method.textContent = `${record.method} `;
      const base = document.createElement('span');
      base.className = 'path-base';
      base.textContent = record.urlBase || record.url;
      base.title = record.urlBase || record.url;
      const q = document.createElement('span');
      q.className = 'path-query';
      q.textContent = ` ?${record.url.split('?')[1] || ''}`;
      q.title = 'URL Query 参数已在下方 Query String Parameters 中展示';
      pathHint.appendChild(method);
      pathHint.appendChild(base);
      pathHint.appendChild(q);
    } else {
      pathHint.textContent = record.url;
    }
  }

  /** 是否显示 JSON 节点搜索工具栏 */
  function updateDetailToolbarVisibility(record) {
    if (!detailToolbar) return;
    let show = false;
    if (activeTab === 'responseHeaders' || activeTab === 'requestHeaders') {
      show = true;
    } else if (activeTab === 'response' || activeTab === 'request') {
      if (bodySubTab !== 'raw' && record) {
        const mode = NeContentRenderer.getContentViewMode(record, activeTab);
        show = usesJsonTree(mode);
      }
    }
    detailToolbar.classList.toggle('hidden', !show);
  }

  /**
   * 生成单元格 HTML
   */
  function getCellHtml(r, colId) {
    switch (colId) {
      case 'name':
        return escapeHtml(r.name);
      case 'path':
        return `<span class="path-cell" title="${escapeHtml(r.url)}">${escapeHtml(r.path || '/')}</span>`;
      case 'alias':
        return `<span class="alias-cell ${r.alias ? '' : 'empty'}">${escapeHtml(r.alias || '双击编辑')}</span>`;
      case 'status':
        return String(r.status);
      case 'bizCode':
        if (!r.responseLoaded && r.bizCode == null) {
          return '<span class="biz-cell biz-pending">…</span>';
        }
        if (r.bizCode == null && r.bizCode !== 0) {
          return '<span class="biz-cell biz-empty">-</span>';
        }
        if (r.bizOk === false) {
          const msg = (r.bizMsg || '').trim() || `code ${r.bizCode}`;
          const title = `业务 code: ${r.bizCode}${r.bizMsg ? `\n${r.bizMsg}` : ''}`;
          return `<span class="biz-cell biz-fail" title="${escapeHtml(title)}">${escapeHtml(msg)}</span>`;
        }
        return `<span class="biz-cell biz-ok" title="${escapeHtml(r.bizMsg || '')}">${escapeHtml(String(r.bizCode))}</span>`;
      case 'parser':
        return escapeHtml(r.parser);
      case 'startTime':
        return escapeHtml(r.startTimeText);
      case 'duration':
        return escapeHtml(formatDuration(r.duration));
      case 'mime':
        return escapeHtml(r.mime || '-');
      case 'size':
        return escapeHtml(formatBytes(r.size));
      default:
        return '';
    }
  }

  function updateSearchCount() {
    const n = jsonViewer ? jsonViewer.getMatchCount() : 0;
    searchCount.textContent = `${n}个结果`;
  }

  /** 搜索匹配导航；循环开启时首尾相接 */
  function goSearchMatch(dir) {
    if (!jsonViewer) return;
    const total = jsonViewer.getMatchCount();
    if (!total) return;
    if (searchLoop.checked) {
      dir > 0 ? jsonViewer.nextMatch() : jsonViewer.prevMatch();
    } else {
      dir > 0 ? jsonViewer.nextMatch() : jsonViewer.prevMatch();
    }
    updateSearchCount();
  }

  /**
   * 监听 DevTools 网络请求完成事件
   */
  function listenNetwork() {
    chrome.devtools.network.onRequestFinished.addListener((har) => {
      const entry = har;
      const req = entry.request;
      const res = entry.response;
      const method = req.method || 'GET';
      const url = req.url;
      const aliasLookup = lookupAlias(aliases, method, url);
      const aliasKey = aliasLookup.aliasKey;
      const urlParts = parseUrlQueryParams(url);
      const name = extractDisplayName(url);
      const path = extractUrlPath(url);
      const mime = (res.content && res.content.mimeType) || '';
      const size = (res.content && res.content.size) != null ? res.content.size : 0;
      const startMs = new Date(entry.startedDateTime).getTime();
      const resourceType = classifyResourceType(entry, url, mime);
      const failed = isRequestFailed(res.status);

      const record = {
        id: nextId++,
        aliasKey,
        alias: aliasLookup.alias,
        name,
        path,
        url,
        urlBase: urlParts.baseUrl,
        queryParams: urlParts.object,
        queryParamsList: urlParts.list,
        method,
        status: res.status,
        failed,
        resourceType,
        parser: getParserLabel(mime),
        startTime: startMs,
        startTimeText: formatDateTime(startMs),
        duration: entry.time || 0,
        mime,
        size,
        requestHeaders: headersToObject(req.headers),
        responseHeaders: headersToObject(res.headers),
        general: buildGeneralFromHar(entry, url, method, res, headersToObject(req.headers)),
        requestBody: null,
        responseBody: null,
        responseRaw: '',
        requestRaw: '',
        /** postData.mimeType，用于识别 Form Data */
        postDataMimeType: '',
        /** HAR postData.params 解析后的表单字段 */
        formDataParams: [],
        responseEncoding: '',
        responseLoaded: false,
        bizCode: null,
        bizMsg: '',
        bizOk: null,
        /** HAR 原始 initiator，用于动态拼接发起链 */
        initiatorRaw: entry._initiator ? JSON.parse(JSON.stringify(entry._initiator)) : null,
        initiator: null
      };

      record.initiator = parseInitiator(entry, records, record);

      // 请求体（POST 等）；Form Data 保留 HAR params 与 mimeType
      if (req.postData) {
        record.postDataMimeType = req.postData.mimeType || '';
        if (Array.isArray(req.postData.params) && req.postData.params.length) {
          record.formDataParams = req.postData.params.map((p) => ({
            name: p.name || '',
            value: p.value != null ? String(p.value) : '',
            fileName: p.fileName || '',
            contentType: p.contentType || ''
          }));
        } else {
          record.formDataParams = [];
        }
        if (req.postData.text) {
          record.requestRaw = req.postData.text;
          // Form Data 不按整段 JSON 解析，避免 multipart 被误判
          if (NeFormData && NeFormData.isFormDataRecord(record)) {
            record.requestBody = null;
          } else {
            record.requestBody = tryParseJson(req.postData.text) ?? req.postData.text;
          }
        }
      }

      records.push(record);

      /**
       * 解析响应体中的业务 code/msg，并更新失败高亮（HTTP 200 但 code≠200 也标红）
       * @param {object} rec
       */
      const applyBizFromResponse = (rec) => {
        const biz = extractBizResult(rec.responseBody ?? rec.responseRaw);
        rec.bizCode = biz.bizCode;
        rec.bizMsg = biz.bizMsg;
        rec.bizOk = biz.bizOk;
        const hasBiz = rec.bizCode != null && rec.bizCode !== '';
        rec.failed = isRecordFailed(rec.status, rec.bizOk, hasBiz);
      };

      // 异步拉取响应体
      entry.getContent((content, encoding) => {
        record.responseLoaded = true;
        record.responseEncoding = encoding || '';

        if (encoding === 'base64') {
          record.responseRaw = content || '';
          try {
            const decoded = atob(content);
            const parsed = tryParseJson(decoded);
            record.responseBody = parsed !== null ? parsed : null;
          } catch {
            record.responseBody = null;
          }
        } else {
          record.responseRaw = content || '';
          const parsed = tryParseJson(record.responseRaw);
          record.responseBody = parsed !== null ? parsed : record.responseRaw;
        }

        applyBizFromResponse(record);

        if (selectedId === record.id) renderDetail();
        renderListPartial(record);
      });

      if (!selectedId) selectedId = record.id;
      render();
    });
  }

  function getFilterText() {
    return (filterInput.value || '').trim();
  }

  function getFilteredRecords() {
    let list = records.filter((r) =>
      matchesResourceFilter(r.resourceType || 'other', resourceFilter)
    );
    const q = getFilterText();
    if (!q) return list;
    return list.filter((r) => {
      const hay = [r.url, r.path, r.name, r.alias, r.method, String(r.status), r.bizMsg, String(r.bizCode ?? '')].join(' ');
      return textMatchesSearch(hay, q, {
        caseSensitive: false,
        fuzzy: false,
        wholeWord: wholeWordMatch
      });
    });
  }

  function selectRecord(id) {
    selectedId = id;
    render();
  }

  function render() {
    if (viewMode === 'table') {
      renderTable();
    } else {
      renderSidebar();
      renderDetail();
    }
    const filtered = getFilteredRecords();
    statusBar.textContent = `${filtered.length} / ${records.length} 记录`;
  }

  function renderListPartial(record) {
    if (viewMode === 'split' && selectedId === record.id) renderDetail();
    renderSidebar();
    if (viewMode === 'table') renderTable();
  }

  function renderTable() {
    if (viewMode !== 'table') return;
    const filtered = getDisplayRecords();
    tableBody.innerHTML = '';
    filtered.forEach((r) => {
      const tr = document.createElement('tr');
      tr.classList.toggle('selected', r.id === selectedId);
      tr.classList.toggle('row-failed', !!r.failed);
      tr.dataset.id = String(r.id);

      visibleColumns.forEach((colId) => {
        const td = document.createElement('td');
        td.dataset.col = colId;
        td.className = `col-${colId}`;
        if (colId === 'name') {
          td.title = r.url;
        }
        if (colId === 'bizCode') {
          td.title = r.bizOk === false ? `业务 code: ${r.bizCode}` : r.bizMsg || '';
        }
        td.innerHTML = getCellHtml(r, colId);

        if (colId === 'name') {
          td.addEventListener('click', (e) => {
            e.stopPropagation();
            openSplitView(r.id);
          });
        }
        if (colId === 'alias') {
          const aliasCell = td.querySelector('.alias-cell');
          aliasCell.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            startAliasEdit(r, aliasCell);
          });
        }
        tr.appendChild(td);
      });

      tr.addEventListener('click', (e) => {
        if (e.target.closest('.alias-cell')) return;
        if (e.target.closest('.col-name')) return;
        selectRecord(r.id);
      });

      tableBody.appendChild(tr);
    });
  }

  function renderSidebar() {
    const filtered = getDisplayRecords();
    requestList.innerHTML = '';
    filtered.forEach((r) => {
      const li = document.createElement('li');
      li.classList.toggle('selected', r.id === selectedId);
      li.classList.toggle('row-failed', !!r.failed);
      li.classList.toggle('has-alias-item', !!r.alias);
      // 上行：接口名；中行：Path；下行：别名或「双击设置别名」二选一
      const aliasLine = r.alias
        ? escapeHtml(r.alias)
        : '<span class="alias-hint">双击设置别名</span>';
      li.innerHTML = `
        <div class="item-name">${escapeHtml(r.name)}</div>
        <div class="item-path" title="${escapeHtml(r.url)}">${escapeHtml(r.path || '/')}</div>
        <div class="item-alias-slot ${r.alias ? 'has-alias' : 'is-hint'}">${aliasLine}</div>
        <div class="item-meta"><span class="item-status">${r.status}</span> · ${escapeHtml(formatDuration(r.duration))}</div>
      `;
      const slot = li.querySelector('.item-alias-slot');

      li.addEventListener('click', (e) => {
        if (Date.now() < suppressListClickUntil) return;
        if (e.target.closest('.alias-input')) return;
        selectRecord(r.id);
      });

      // DevTools 中 dblclick 常不可靠：用第二次 mousedown 进入编辑，并屏蔽紧随的 click 触发的 render
      if (slot) {
        slot.addEventListener('mousedown', (e) => {
          e.stopPropagation();
          if (e.detail === 2) {
            e.preventDefault();
            suppressListClickUntil = Date.now() + 500;
            startAliasEdit(r, slot);
          }
        });
        slot.addEventListener('dblclick', (e) => {
          e.preventDefault();
          e.stopPropagation();
          suppressListClickUntil = Date.now() + 500;
          startAliasEdit(r, slot);
        });
      }

      requestList.appendChild(li);
    });
  }

  /**
   * 开始编辑别名（行内输入框）
   */
  function startAliasEdit(record, anchorEl) {
    if (!anchorEl || anchorEl.querySelector('.alias-input')) return;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'alias-input';
    input.value = record.alias || '';
    input.placeholder = '输入接口用途说明…';

    const finish = async () => {
      const val = input.value.trim();
      aliases = await saveAliasForRequest(record.method, record.url, val);
      // 同一规范化 aliasKey 的所有记录（含不同 ID 的 DELETE/PUT）一并更新
      applyAliasesToRecords(records, aliases);
      render();
    };

    input.addEventListener('blur', finish);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        input.blur();
      }
      if (e.key === 'Escape') {
        input.removeEventListener('blur', finish);
        render();
      }
    });

    anchorEl.innerHTML = '';
    anchorEl.appendChild(input);
    requestAnimationFrame(() => {
      input.focus();
      input.select();
    });
  }

  function getSelectedRecord() {
    return records.find((r) => r.id === selectedId) || null;
  }

  function renderDetail() {
    detailContent.innerHTML = '';
    pathHint.textContent = '';
    jsonViewer = null;

    const r = getSelectedRecord();
    if (!r) {
      detailContent.textContent = '请选择一条记录';
      if (detailToolbar) detailToolbar.classList.add('hidden');
      if (bodySubRow) bodySubRow.hidden = true;
      hideBodyActionBar(bodyActionBar);
      return;
    }

    updateDetailToolbarVisibility(r);

    if (activeTab === 'general') {
      if (bodySubRow) bodySubRow.hidden = true;
      if (detailToolbar) detailToolbar.classList.add('hidden');
      hideBodyActionBar(bodyActionBar);
      pathHint.hidden = true;
      const generalInfo =
        r.general ||
        buildGeneralFromHar(
          {},
          r.url,
          r.method,
          { status: r.status, statusText: '' },
          r.requestHeaders
        );
      renderGeneralView(detailContent, generalInfo);
      searchCount.textContent = '0个结果';
      return;
    }

    if (activeTab === 'initiator') {
      if (bodySubRow) bodySubRow.hidden = true;
      if (detailToolbar) detailToolbar.classList.add('hidden');
      hideBodyActionBar(bodyActionBar);
      if (pathHint) pathHint.hidden = false;
      const initData = parseInitiator(
        { _initiator: r.initiatorRaw },
        records,
        r
      );
      r.initiator = initData;
      pathHint.textContent = initData.summary || r.url;
      renderInitiatorView(detailContent, initData, {
        onSelectRecord: (id) => {
          selectRecord(id);
          if (viewMode === 'table') openSplitView(id);
        }
      });
      searchCount.textContent = '0个结果';
      return;
    }

    updatePathHint(r);

    if (activeTab === 'response' || activeTab === 'request') {
      updateBodySubTabsVisibility();
      setupBodyActionBar(r);
      if (bodySubTab === 'raw') {
        renderRawBody(detailContent, r, activeTab);
        searchCount.textContent = '0个结果';
        updateDetailToolbarVisibility(r);
        return;
      }
      const result = renderBodyContent(detailContent, r, activeTab);
      if (result.jsonViewer) {
        jsonViewer = result.jsonViewer;
        jsonViewer.setSearchOptions(getJsonSearchOptions());
        updateSearchCount();
      } else {
        searchCount.textContent = '0个结果';
      }
      updateDetailToolbarVisibility(r);
      return;
    }

    if (bodySubRow) bodySubRow.hidden = true;
    hideBodyActionBar(bodyActionBar);

    let data;
    if (activeTab === 'responseHeaders') data = r.responseHeaders;
    else if (activeTab === 'requestHeaders') data = r.requestHeaders;

    if (typeof data === 'object' && data !== null) {
      jsonViewer = new JsonTreeViewer(detailContent, { pathLabelEl: null });
      jsonViewer.setData(data);
      jsonViewer.setSearchOptions(getJsonSearchOptions());
      updateSearchCount();
    } else {
      const pre = document.createElement('pre');
      pre.className = 'headers-plain';
      pre.textContent = String(data);
      detailContent.appendChild(pre);
      searchCount.textContent = '0个结果';
    }
  }

  function exportData() {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: '1.6.7',
      aliases,
      records: records.map((r) => ({
        name: r.name,
        path: r.path,
        alias: r.alias,
        aliasKey: r.aliasKey,
        url: r.url,
        method: r.method,
        status: r.status,
        bizCode: r.bizCode,
        bizMsg: r.bizMsg,
        startTimeText: r.startTimeText,
        duration: r.duration,
        mime: r.mime,
        size: r.size
      }))
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `network-alias-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function onImportAliases(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const json = JSON.parse(reader.result);
        const imported = extractAliasesFromImport(json, buildAliasKey);
        const count = Object.keys(imported).length;
        if (!count) throw new Error('no aliases found');

        aliases = await mergeAliases(imported);
        applyAliasesToRecords(records, aliases);
        render();
        alert(`别名导入成功，共 ${count} 条`);
      } catch (err) {
        console.error('import aliases failed', err);
        alert(
          '导入失败：支持本插件完整导出 JSON（可只修改 records 中的 alias）、顶层 aliases 对象，或 { "GET https://.../path": "说明" } 格式'
        );
      }
      importFile.value = '';
    };
    reader.readAsText(file);
  }

  function escapeHtml(s) {
    const d = document.createElement('div');
    d.textContent = s == null ? '' : String(s);
    return d.innerHTML;
  }

  function escapeAttr(s) {
    return escapeHtml(s).replace(/"/g, '&quot;');
  }

  init();
})();
