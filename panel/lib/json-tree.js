/**
 * 可折叠 JSON 树查看器，支持键值搜索、内嵌 JSON 字符串解析弹窗
 */
(function (global) {
  const {
    tryParseJson,
    looksLikeJsonString,
    findSearchMatchRanges,
    mergeMatchRanges
  } = global.NeUtils;
  const {
    bindJsonRowContextMenu,
    resolvePopupData,
    valueToCopyString
  } = global.NeJsonContextMenu || {};

  function getPopupStackLevel() {
    return document.querySelectorAll('.jt-popup-overlay').length;
  }

  /** 继承外层详情工具栏的搜索选项（若存在） */
  function readOuterSearchDefaults() {
    const nodeSearch = document.getElementById('nodeSearch');
    const searchCase = document.getElementById('searchCase');
    const searchFuzzy = document.getElementById('searchFuzzy');
    const searchWholeWord = document.getElementById('searchWholeWord');
    return {
      query: nodeSearch ? nodeSearch.value : '',
      caseSensitive: searchCase ? searchCase.checked : false,
      fuzzy: searchFuzzy ? searchFuzzy.checked : false,
      wholeWord: searchWholeWord ? searchWholeWord.checked : false
    };
  }

  /**
   * 弹窗内 JSON 节点搜索栏（黄底高亮与外层一致）
   * @param {JsonTreeViewer} viewer
   */
  function mountPopupSearchToolbar(viewer) {
    const toolbar = document.createElement('div');
    toolbar.className = 'jt-popup-toolbar detail-toolbar';

    const label = document.createElement('span');
    label.textContent = '搜索节点:';
    toolbar.appendChild(label);

    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = '通过键/值查询节点';
    toolbar.appendChild(input);

    const mkCheck = (text, title) => {
      const lab = document.createElement('label');
      if (title) lab.title = title;
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      lab.appendChild(cb);
      lab.appendChild(document.createTextNode(` ${text}`));
      toolbar.appendChild(lab);
      return cb;
    };

    const caseCb = mkCheck('Aa');
    const fuzzyCb = mkCheck('模糊查找');
    const wholeCb = mkCheck('全字匹配', '仅匹配完整单词；开启模糊查找时不生效');
    const loopCb = mkCheck('循环');

    const nav = document.createElement('span');
    nav.className = 'search-nav';
    const countEl = document.createElement('span');
    countEl.textContent = '0个结果';
    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.textContent = '↑';
    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.textContent = '↓';
    nav.appendChild(countEl);
    nav.appendChild(prevBtn);
    nav.appendChild(nextBtn);
    toolbar.appendChild(nav);

    const defaults = readOuterSearchDefaults();
    input.value = defaults.query;
    caseCb.checked = defaults.caseSensitive;
    fuzzyCb.checked = defaults.fuzzy;
    wholeCb.checked = defaults.wholeWord;

    const applySearch = () => {
      viewer.setSearchOptions({
        query: input.value,
        caseSensitive: caseCb.checked,
        fuzzy: fuzzyCb.checked,
        wholeWord: wholeCb.checked
      });
      countEl.textContent = `${viewer.getMatchCount()}个结果`;
    };

    const goMatch = (dir) => {
      if (!viewer.getMatchCount()) return;
      if (dir > 0) viewer.nextMatch();
      else viewer.prevMatch();
    };

    input.addEventListener('input', applySearch);
    caseCb.addEventListener('change', applySearch);
    fuzzyCb.addEventListener('change', applySearch);
    wholeCb.addEventListener('change', applySearch);
    nextBtn.addEventListener('click', () => goMatch(1));
    prevBtn.addEventListener('click', () => goMatch(-1));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') goMatch(e.shiftKey ? -1 : 1);
    });

    applySearch();
    setTimeout(() => input.focus(), 0);
    return toolbar;
  }

  /** 行内操作按钮 SVG（14×14，currentColor 随 hover 变色） */
  const JT_ACTION_ICONS = {
    copy:
      '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="5.5" width="7.5" height="8.5" rx="1" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M4 4.5h7.5v8.5" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    format:
      '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.2c-.7 0-1 .35-1 .95s.3.95 1 .95h.25V4.2H4.5zm7 0v1.9h.25c.7 0 1-.35 1-.95s-.3-.95-1-.95H11.5z" fill="currentColor"/><path d="M9 7.5H3.5M9 10.5H3.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>',
    popup:
      '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="5" width="8" height="8.5" rx="1" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M8 2.5h5.5v5.5M13.5 2.5L8 8" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  /**
   * @param {string} className
   * @param {string} title
   * @param {'copy'|'format'|'popup'} icon
   * @param {(ev: MouseEvent) => void} onClick
   */
  function createJsonActionButton(className, title, icon, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `jt-action-btn ${className}`;
    btn.title = title;
    btn.innerHTML = JT_ACTION_ICONS[icon] || '';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick(e);
    });
    return btn;
  }

  /**
   * 行内快捷操作：复制 / 格式化复制 / 弹窗解析（与外层一致）
   */
  function appendJsonRowActions(parent, key, value) {
    const actions = document.createElement('span');
    actions.className = 'jt-json-action';

    actions.appendChild(
      createJsonActionButton('jt-btn-copy', '复制 Value', 'copy', () => {
        navigator.clipboard.writeText(valueToCopyString(value));
      })
    );

    const popupData = resolvePopupData ? resolvePopupData(value) : null;
    if (popupData !== null) {
      actions.appendChild(
        createJsonActionButton('jt-btn-fmt', '复制格式化后的值', 'format', () => {
          navigator.clipboard.writeText(JSON.stringify(popupData, null, 2));
        })
      );

      actions.appendChild(
        createJsonActionButton('jt-btn-parse', '查看格式化后的值（弹窗）', 'popup', () => {
          showJsonPopup(key || 'data', popupData);
        })
      );
    }

    parent.appendChild(actions);
    return actions;
  }

  class JsonTreeViewer {
    /**
     * @param {HTMLElement} container
     * @param {object} options
     */
    constructor(container, options = {}) {
      this.container = container;
      this.options = options;
      this.data = null;
      this.searchQuery = '';
      this.caseSensitive = false;
      this.fuzzy = false;
      /** 全字匹配：关键词两侧须为非单词字符 */
      this.wholeWord = false;
      this.matchNodes = [];
      this.matchIndex = -1;
      this.pathLabel = options.pathLabelEl || null;
    }

    /**
     * 设置要展示的数据
     * @param {*} data - 对象、数组或原始字符串
     * @param {string} [pathHint] - 顶部路径提示
     */
    setData(data, pathHint) {
      if (typeof data === 'string') {
        const parsed = tryParseJson(data);
        this.data = parsed !== null ? parsed : data;
      } else {
        this.data = data;
      }
      if (this.pathLabel && pathHint) {
        this.pathLabel.textContent = pathHint;
      }
      this.render();
    }

    setSearchOptions({ query, caseSensitive, fuzzy, wholeWord }) {
      this.searchQuery = query || '';
      this.caseSensitive = !!caseSensitive;
      this.fuzzy = !!fuzzy;
      this.wholeWord = !!wholeWord;
      this.render();
    }

    nextMatch() {
      if (!this.matchNodes.length) return;
      this.matchIndex = (this.matchIndex + 1) % this.matchNodes.length;
      this.highlightCurrent();
    }

    prevMatch() {
      if (!this.matchNodes.length) return;
      this.matchIndex = (this.matchIndex - 1 + this.matchNodes.length) % this.matchNodes.length;
      this.highlightCurrent();
    }

    getMatchCount() {
      return this.matchNodes.length;
    }

    highlightCurrent() {
      this.container.querySelectorAll('.jt-row-hit-current').forEach((el) => {
        el.classList.remove('jt-row-hit-current');
      });
      if (this.matchIndex >= 0 && this.matchNodes[this.matchIndex]) {
        const el = this.matchNodes[this.matchIndex];
        el.classList.add('jt-row-hit-current');
        el.scrollIntoView({ block: 'nearest' });
      }
    }

    /** 当前搜索选项 */
    getSearchOpts() {
      return {
        caseSensitive: this.caseSensitive,
        fuzzy: this.fuzzy,
        wholeWord: this.wholeWord
      };
    }

    /**
     * 获取文本中需高亮的区间
     * @param {string} text
     */
    getHighlightRanges(text) {
      if (!this.searchQuery) return [];
      return mergeMatchRanges(
        findSearchMatchRanges(text, this.searchQuery, this.getSearchOpts())
      );
    }

    /**
     * 当前行是否命中搜索（键名或值匹配则整行黄底高亮）
     * @param {string} key
     * @param {*} value
     */
    valueSearchText(value) {
      if (value === null) return 'null';
      if (value === undefined) return '';
      if (typeof value === 'string') return value;
      if (typeof value === 'object') return '';
      return String(value);
    }

    rowMatchesSearch(key, value) {
      if (!this.searchQuery) return false;
      if (key !== '' && this.getHighlightRanges(key).length > 0) return true;
      const text = this.valueSearchText(value);
      if (text && this.getHighlightRanges(text).length > 0) return true;
      return false;
    }

    /**
     * 登记命中行；渲染结束后计算缩进，使黄底横跨详情区宽度（非仅文字宽度）
     * @param {HTMLElement} rowEl
     */
    registerRowHit(rowEl) {
      rowEl.classList.add('jt-row-hit');
      this.matchNodes.push(rowEl);
    }

    /**
     * 为命中行设置缩进与宿主宽度，供 ::before 绘制「仅该行」的全宽黄底（不污染父级 Object/Array 行）
     */
    applyRowFullWidthHighlight() {
      const host = this.container;
      const hostRect = host.getBoundingClientRect();
      const hostWidth = Math.round(hostRect.width);
      host.querySelectorAll('.jt-leaf.jt-row-hit, .jt-summary.jt-row-hit').forEach((row) => {
        const rowLeft = row.getBoundingClientRect().left;
        const indent = Math.max(0, Math.round(rowLeft - hostRect.left));
        row.style.setProperty('--jt-row-indent', `${indent}px`);
        row.style.setProperty('--jt-host-width', `${hostWidth}px`);
      });
    }

    render() {
      this.matchNodes = [];
      this.matchIndex = -1;
      this.container.innerHTML = '';
      this.container.classList.add('jt-tree-host');
      if (this.data === undefined) {
        this.container.textContent = '';
        return;
      }
      if (this.data === null) {
        const span = document.createElement('span');
        span.className = 'jt-null';
        span.textContent = 'null';
        this.container.appendChild(span);
        return;
      }
      if (typeof this.data !== 'object') {
        const pre = document.createElement('pre');
        pre.className = 'jt-primitive';
        pre.textContent = String(this.data);
        this.container.appendChild(pre);
        return;
      }
      const root = this.buildNode(this.data, '', true);
      this.container.appendChild(root);
      if (this.matchNodes.length) {
        this.applyRowFullWidthHighlight();
        this.matchIndex = 0;
        this.highlightCurrent();
      }
    }

    buildNode(value, key, isRoot) {
      const wrap = document.createElement('div');
      wrap.className = 'jt-node';

      if (value !== null && typeof value === 'object') {
        const isArr = Array.isArray(value);
        const keys = isArr ? value.map((_, i) => i) : Object.keys(value);
        const summary = document.createElement('div');
        summary.className = 'jt-summary';
        const toggle = document.createElement('span');
        toggle.className = 'jt-toggle';
        toggle.textContent = '▼';
        const label = document.createElement('span');
        label.className = 'jt-key';
        if (!isRoot && key !== '') {
          label.textContent = `${key}: `;
        }
        const typeLabel = document.createElement('span');
        typeLabel.className = 'jt-type';
        typeLabel.textContent = isArr ? `Array [${keys.length}]` : `Object [${keys.length}]`;
        summary.appendChild(toggle);
        if (!isRoot) summary.appendChild(label);
        summary.appendChild(typeLabel);

        if (!isRoot && bindJsonRowContextMenu) {
          bindJsonRowContextMenu(summary, key, value);
        }
        if (!isRoot) {
          appendJsonRowActions(summary, key, value);
        }

        const children = document.createElement('div');
        children.className = 'jt-children';

        let expanded = true;
        const setExpanded = (exp) => {
          expanded = exp;
          toggle.textContent = exp ? '▼' : '▶';
          children.style.display = exp ? 'block' : 'none';
        };
        summary.addEventListener('click', (e) => {
          if (e.target.closest('.jt-json-action')) return;
          setExpanded(!expanded);
        });

        keys.forEach((k) => {
          children.appendChild(this.buildNode(value[k], String(k), false));
        });

        wrap.appendChild(summary);
        wrap.appendChild(children);

        if (!isRoot && this.rowMatchesSearch(key, value)) {
          this.registerRowHit(summary);
        }

        return wrap;
      }

      const line = document.createElement('div');
      line.className = 'jt-leaf';
      const keySpan = document.createElement('span');
      keySpan.className = 'jt-key';
      keySpan.textContent = key !== '' ? `${key}: ` : '';
      const valSpan = document.createElement('span');
      valSpan.className = 'jt-value';
      const display = typeof value === 'string' ? `"${value}"` : String(value);
      valSpan.textContent = display;

      line.appendChild(keySpan);
      line.appendChild(valSpan);

      if (bindJsonRowContextMenu) {
        bindJsonRowContextMenu(line, key, value);
      }
      appendJsonRowActions(line, key, value);

      wrap.appendChild(line);

      if (this.rowMatchesSearch(key, value)) {
        this.registerRowHit(line);
      }

      return wrap;
    }
  }

  /**
   * 弹窗展示解析后的 JSON（支持嵌套弹窗）
   */
  function showJsonPopup(title, data) {
    const level = getPopupStackLevel();
    const zIndex = 10000 + level * 10;

    const overlay = document.createElement('div');
    overlay.className = 'jt-popup-overlay';
    overlay.style.zIndex = String(zIndex);

    const box = document.createElement('div');
    box.className = 'jt-popup-box';
    const header = document.createElement('div');
    header.className = 'jt-popup-header';
    header.textContent = title || 'JSON';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'jt-popup-close';
    close.textContent = '×';
    header.appendChild(close);
    const body = document.createElement('div');
    body.className = 'jt-popup-body';
    const viewer = new JsonTreeViewer(body);
    viewer.setData(data);
    const toolbar = mountPopupSearchToolbar(viewer);
    box.appendChild(header);
    box.appendChild(toolbar);
    box.appendChild(body);
    overlay.appendChild(box);
    document.body.appendChild(overlay);

    const remove = () => overlay.remove();
    close.addEventListener('click', remove);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) remove();
    });
    box.addEventListener('click', (e) => e.stopPropagation());
    box.addEventListener('contextmenu', (e) => e.stopPropagation());
  }

  global.JsonTreeViewer = JsonTreeViewer;
  global.showJsonPopup = showJsonPopup;
})(typeof window !== 'undefined' ? window : self);
