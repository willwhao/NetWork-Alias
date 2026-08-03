/**
 * JSON 对象数组表格预览：识别对象数组、树/表切换、序号、单元格搜索高亮、右键复制
 */
(function (global) {
  const { textMatchesSearch } = global.NeUtils || {};
  const WRAP_KEYS = ['rows', 'list', 'records', 'items', 'result', 'content', 'data'];

  /** @type {'tree'|'table'} */
  let preferredMode = 'tree';

  function setPreferredJsonViewMode(mode) {
    preferredMode = mode === 'table' ? 'table' : 'tree';
  }

  function getPreferredJsonViewMode() {
    return preferredMode;
  }

  function isPlainObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  function isObjectArray(arr) {
    if (!Array.isArray(arr) || !arr.length) return false;
    let objCount = 0;
    for (let i = 0; i < arr.length; i++) {
      if (isPlainObject(arr[i])) objCount++;
    }
    return objCount >= Math.ceil(arr.length / 2);
  }

  /**
   * @param {unknown} data
   * @returns {{ rows: object[], path: string }|null}
   */
  function findObjectArray(data) {
    if (isObjectArray(data)) return { rows: data, path: '' };
    if (!isPlainObject(data)) return null;

    for (const k of WRAP_KEYS) {
      if (isObjectArray(data[k])) return { rows: data[k], path: k };
    }

    if (isPlainObject(data.data)) {
      for (const k of WRAP_KEYS) {
        if (k === 'data') continue;
        if (isObjectArray(data.data[k])) return { rows: data.data[k], path: `data.${k}` };
      }
    }

    for (const [k, v] of Object.entries(data)) {
      if (isObjectArray(v)) return { rows: v, path: k };
    }

    return null;
  }

  function collectColumns(rows) {
    const cols = [];
    const seen = new Set();
    rows.forEach((row) => {
      if (!isPlainObject(row)) return;
      Object.keys(row).forEach((k) => {
        if (!seen.has(k)) {
          seen.add(k);
          cols.push(k);
        }
      });
    });
    return cols;
  }

  function valueToSearchText(value) {
    if (value === null) return 'null';
    if (value === undefined) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'object') {
      try {
        return JSON.stringify(value);
      } catch {
        return String(value);
      }
    }
    return String(value);
  }

  function formatCell(value) {
    if (value === null || value === undefined) {
      return { kind: 'empty', text: 'null', raw: value };
    }
    if (typeof value === 'object') {
      let text;
      try {
        text = JSON.stringify(value);
      } catch {
        text = String(value);
      }
      if (text.length > 80) text = `${text.slice(0, 77)}…`;
      return { kind: 'complex', text, raw: value };
    }
    if (typeof value === 'string') {
      const text = value.length > 120 ? `${value.slice(0, 117)}…` : value;
      return { kind: 'scalar', text, raw: value };
    }
    return { kind: 'scalar', text: String(value), raw: value };
  }

  function cellMatches(key, value, opts) {
    const q = (opts && opts.query) || '';
    if (!q || !textMatchesSearch) return false;
    const searchOpts = {
      caseSensitive: !!(opts && opts.caseSensitive),
      fuzzy: !!(opts && opts.fuzzy),
      wholeWord: !!(opts && opts.wholeWord)
    };
    if (key && textMatchesSearch(key, q, searchOpts)) return true;
    return textMatchesSearch(valueToSearchText(value), q, searchOpts);
  }

  function bindCellContextMenu(td, key, value) {
    const bind =
      global.NeJsonContextMenu && global.NeJsonContextMenu.bindJsonRowContextMenu;
    if (bind) bind(td, key, value);
  }

  /**
   * 表格搜索控制器（接口对齐 JsonTreeViewer 的搜索方法）
   */
  function createTableSearchController(scroller, matchCells) {
    let matchIndex = -1;
    let searchOpts = { query: '', caseSensitive: false, fuzzy: false, wholeWord: false };

    /**
     * 在表格滚动容器内定位命中单元格（横+纵）。
     * 不用 scrollIntoView，避免带动外层；横向预留 sticky 序号列宽度。
     * @param {HTMLElement} el
     */
    function scrollCellIntoScroller(el) {
      if (!scroller || !el) return;

      const stickyEl = scroller.querySelector('.jt-td-index, .jt-th-index');
      const stickyW = stickyEl ? stickyEl.offsetWidth : 44;
      const pad = 8;

      const sRect = scroller.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();

      // 纵向
      if (eRect.top < sRect.top + pad) {
        scroller.scrollTop -= sRect.top + pad - eRect.top;
      } else if (eRect.bottom > sRect.bottom - pad) {
        scroller.scrollTop += eRect.bottom - (sRect.bottom - pad);
      }

      // 横向：序号列本身不滚；其它列滚入「序号列右侧」可见区
      if (el.classList.contains('jt-td-index')) return;

      const leftBound = sRect.left + stickyW + pad;
      const rightBound = sRect.right - pad;
      // 重新取一次（纵向滚动后位置可能变）
      const r = el.getBoundingClientRect();
      if (r.left < leftBound) {
        scroller.scrollLeft -= leftBound - r.left;
      } else if (r.right > rightBound) {
        scroller.scrollLeft += r.right - rightBound;
      }
    }

    function applyHighlights() {
      matchCells.length = 0;
      scroller.querySelectorAll('.jt-td-hit, .jt-td-hit-current').forEach((el) => {
        el.classList.remove('jt-td-hit', 'jt-td-hit-current');
      });

      const q = searchOpts.query || '';
      if (!q) {
        matchIndex = -1;
        return;
      }

      scroller.querySelectorAll('td[data-jt-search]').forEach((td) => {
        const key = td.dataset.jtKey || '';
        let value;
        try {
          value = JSON.parse(td.dataset.jtValueJson || 'null');
        } catch {
          value = td.dataset.jtValueJson;
        }
        if (cellMatches(key, value, searchOpts)) {
          td.classList.add('jt-td-hit');
          matchCells.push(td);
        }
      });

      matchIndex = matchCells.length ? 0 : -1;
      highlightCurrent();
    }

    function highlightCurrent() {
      scroller.querySelectorAll('.jt-td-hit-current').forEach((el) => {
        el.classList.remove('jt-td-hit-current');
      });
      if (matchIndex >= 0 && matchCells[matchIndex]) {
        const el = matchCells[matchIndex];
        el.classList.add('jt-td-hit-current');
        scrollCellIntoScroller(el);
      }
    }

    return {
      setSearchOptions(opts) {
        searchOpts = {
          query: (opts && opts.query) || '',
          caseSensitive: !!(opts && opts.caseSensitive),
          fuzzy: !!(opts && opts.fuzzy),
          wholeWord: !!(opts && opts.wholeWord)
        };
        applyHighlights();
      },
      nextMatch() {
        if (!matchCells.length) return;
        matchIndex = (matchIndex + 1) % matchCells.length;
        highlightCurrent();
      },
      prevMatch() {
        if (!matchCells.length) return;
        matchIndex = (matchIndex - 1 + matchCells.length) % matchCells.length;
        highlightCurrent();
      },
      getMatchCount() {
        return matchCells.length;
      }
    };
  }

  /**
   * @param {HTMLElement} container
   * @param {object[]} rows
   * @param {string[]} columns
   * @param {{ sourcePath?: string }} [opts]
   * @returns {{ searchController: object }}
   */
  function renderJsonDataTable(container, rows, columns, opts) {
    const wrap = document.createElement('div');
    wrap.className = 'jt-table-wrap';

    const meta = document.createElement('div');
    meta.className = 'jt-table-meta';
    const pathLabel = opts && opts.sourcePath ? ` · ${opts.sourcePath}` : '';
    meta.textContent = `${rows.length} 行 · ${columns.length} 列${pathLabel}`;
    wrap.appendChild(meta);

    if (!columns.length && !rows.length) {
      const empty = document.createElement('div');
      empty.className = 'jt-table-empty';
      empty.textContent = '无可展示的数据';
      wrap.appendChild(empty);
      container.appendChild(wrap);
      return { searchController: null };
    }

    const scroller = document.createElement('div');
    scroller.className = 'jt-table-scroll';
    // Shift + 滚轮 → 横向滚动（无滚动条时也方便操作）
    scroller.addEventListener(
      'wheel',
      (e) => {
        if (!e.shiftKey) return;
        if (Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
        e.preventDefault();
        scroller.scrollLeft += e.deltaY;
      },
      { passive: false }
    );

    const table = document.createElement('table');
    table.className = 'jt-data-table';

    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');

    const thIndex = document.createElement('th');
    thIndex.className = 'jt-th-index';
    thIndex.textContent = '#';
    thIndex.title = '序号';
    headRow.appendChild(thIndex);

    columns.forEach((col) => {
      const th = document.createElement('th');
      th.textContent = col;
      th.title = col;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    rows.forEach((row, rowIdx) => {
      const tr = document.createElement('tr');

      const tdIndex = document.createElement('td');
      tdIndex.className = 'jt-td-index';
      const indexVal = rowIdx + 1;
      tdIndex.textContent = String(indexVal);
      tdIndex.dataset.jtSearch = '1';
      tdIndex.dataset.jtKey = '#';
      tdIndex.dataset.jtValueJson = JSON.stringify(indexVal);
      bindCellContextMenu(tdIndex, '#', indexVal);
      tr.appendChild(tdIndex);

      columns.forEach((col) => {
        const td = document.createElement('td');
        const hasKey = isPlainObject(row) && Object.prototype.hasOwnProperty.call(row, col);
        if (!hasKey) {
          td.className = 'jt-td-missing';
          td.textContent = '';
          td.dataset.jtSearch = '1';
          td.dataset.jtKey = col;
          td.dataset.jtValueJson = 'null';
          bindCellContextMenu(td, col, null);
          tr.appendChild(td);
          return;
        }

        const rawVal = row[col];
        const cell = formatCell(rawVal);
        td.dataset.jtSearch = '1';
        td.dataset.jtKey = col;
        try {
          td.dataset.jtValueJson = JSON.stringify(rawVal);
        } catch {
          td.dataset.jtValueJson = JSON.stringify(String(rawVal));
        }

        if (cell.kind === 'empty') {
          td.className = 'jt-td-null';
          td.textContent = cell.text;
        } else if (cell.kind === 'complex') {
          td.className = 'jt-td-complex';
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'jt-td-expand';
          btn.textContent = cell.text;
          btn.title = '查看完整值';
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (typeof global.showJsonPopup === 'function') {
              global.showJsonPopup(col, cell.raw);
            }
          });
          td.appendChild(btn);
        } else {
          td.textContent = cell.text;
          td.title = String(cell.raw);
        }

        bindCellContextMenu(td, col, rawVal);
        tr.appendChild(td);
      });

      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    scroller.appendChild(table);
    wrap.appendChild(scroller);
    container.appendChild(wrap);

    const matchCells = [];
    const searchController = createTableSearchController(scroller, matchCells);
    return { searchController };
  }

  /**
   * @param {HTMLElement} container
   * @param {unknown} data
   */
  function renderJsonWithViewToggle(container, data) {
    container.innerHTML = '';
    const found = findObjectArray(data);
    const canTable = !!found;

    let viewMode = preferredMode;
    if (viewMode === 'table' && !canTable) viewMode = 'tree';

    const root = document.createElement('div');
    root.className = 'jt-json-view-root';

    if (canTable) {
      const bar = document.createElement('div');
      bar.className = 'jt-view-toggle';

      const mk = (mode, label) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'jt-view-toggle-btn';
        btn.dataset.mode = mode;
        btn.textContent = label;
        if (mode === viewMode) btn.classList.add('active');
        btn.addEventListener('click', () => {
          if (preferredMode === mode && viewMode === mode) return;
          setPreferredJsonViewMode(mode);
          if (global.NeStorage && global.NeStorage.saveSettings) {
            global.NeStorage.saveSettings({ jsonPreviewMode: mode });
          }
          const result = renderJsonWithViewToggle(container, data);
          if (global.NePanelHooks && typeof global.NePanelHooks.onJsonViewChanged === 'function') {
            global.NePanelHooks.onJsonViewChanged(result);
          }
        });
        return btn;
      };

      bar.appendChild(mk('tree', '树形'));
      bar.appendChild(mk('table', '表格'));
      root.appendChild(bar);
    }

    const body = document.createElement('div');
    body.className = 'jt-json-view-body';
    root.appendChild(body);
    container.appendChild(root);

    if (viewMode === 'table' && found) {
      const cols = collectColumns(found.rows);
      const { searchController } = renderJsonDataTable(body, found.rows, cols, {
        sourcePath: found.path
      });
      return { mode: 'json', viewMode: 'table', jsonViewer: searchController };
    }

    if (global.JsonTreeViewer) {
      const viewer = new global.JsonTreeViewer(body);
      viewer.setData(data);
      return { mode: 'json', viewMode: 'tree', jsonViewer: viewer };
    }

    const pre = document.createElement('pre');
    pre.className = 'content-json-fallback';
    pre.textContent = JSON.stringify(data, null, 2);
    body.appendChild(pre);
    return { mode: 'json', viewMode: 'tree', jsonViewer: null };
  }

  global.NeJsonTable = {
    findObjectArray,
    collectColumns,
    isObjectArray,
    setPreferredJsonViewMode,
    getPreferredJsonViewMode,
    renderJsonWithViewToggle,
    renderJsonDataTable
  };
})(typeof window !== 'undefined' ? window : self);
