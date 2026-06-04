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
  const { bindJsonLeafContextMenu } = global.NeJsonContextMenu || {};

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
     * 当前行是否命中搜索（草图效果：仅键名含关键词则整行高亮，如 userId / flowGroupId）
     * @param {string} key
     */
    rowMatchesSearch(key) {
      if (!this.searchQuery || key === '') return false;
      return this.getHighlightRanges(key).length > 0;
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
      host.querySelectorAll('.jt-leaf.jt-row-hit').forEach((row) => {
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

        // 不对 Object/Array 的 summary 行高亮，避免出现「整块区域发黄」（仅叶子键值行高亮）

        return wrap;
      }

      // 原始值叶子节点
      const line = document.createElement('div');
      line.className = 'jt-leaf';
      const keySpan = document.createElement('span');
      keySpan.className = 'jt-key';
      keySpan.textContent = key !== '' ? `${key}: ` : '';
      const valSpan = document.createElement('span');
      valSpan.className = 'jt-value';
      const display = typeof value === 'string' ? `"${value}"` : String(value);
      valSpan.textContent = display;

      // 右键复制菜单（所有叶子节点）
      if (bindJsonLeafContextMenu) {
        bindJsonLeafContextMenu(line, key, value);
      }

      // 未转义 JSON 字符串：提供解析与快捷复制按钮
      if (typeof value === 'string' && looksLikeJsonString(value)) {
        const parsed = tryParseJson(value);
        if (parsed !== null) {
          const actions = document.createElement('span');
          actions.className = 'jt-json-action';
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'jt-btn-parse';
          btn.title = '查看格式化后的值（弹窗）';
          btn.textContent = '{ }';
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            showJsonPopup(key, parsed);
          });
          const copyBtn = document.createElement('button');
          copyBtn.type = 'button';
          copyBtn.className = 'jt-btn-copy';
          copyBtn.title = '复制原始值';
          copyBtn.textContent = '⎘';
          copyBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            navigator.clipboard.writeText(value);
          });
          const fmtBtn = document.createElement('button');
          fmtBtn.type = 'button';
          fmtBtn.className = 'jt-btn-fmt';
          fmtBtn.title = '复制格式化后的值';
          fmtBtn.textContent = '{}';
          fmtBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            navigator.clipboard.writeText(JSON.stringify(parsed, null, 2));
          });
          actions.appendChild(copyBtn);
          actions.appendChild(fmtBtn);
          actions.appendChild(btn);
          line.appendChild(keySpan);
          line.appendChild(valSpan);
          line.appendChild(actions);
          wrap.appendChild(line);

          if (this.rowMatchesSearch(key)) {
            this.registerRowHit(line);
          }

          return wrap;
        }
      }

      line.appendChild(keySpan);
      line.appendChild(valSpan);
      wrap.appendChild(line);

      if (this.rowMatchesSearch(key)) {
        this.registerRowHit(line);
      }

      return wrap;
    }
  }

  /**
   * 弹窗展示解析后的 JSON
   */
  function showJsonPopup(title, data) {
    const overlay = document.createElement('div');
    overlay.className = 'jt-popup-overlay';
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
    box.appendChild(header);
    box.appendChild(body);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    const remove = () => overlay.remove();
    close.addEventListener('click', remove);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) remove();
    });
  }

  global.JsonTreeViewer = JsonTreeViewer;
  global.showJsonPopup = showJsonPopup;
})(typeof window !== 'undefined' ? window : self);
