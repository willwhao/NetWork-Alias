/**
 * JSON 格式化面板：左原文 / 右美化高亮，支持压缩、复制、下载
 */
(function (global) {
  const { tryParseJson, looksLikeJsonString, copyToClipboard } = global.NeUtils;

  /** 面板状态（切 Tab 后保留编辑内容） */
  const state = {
    text: '',
    keepEscapes: true,
    dirty: false,
    lastSeedId: null,
    /** @type {'pretty'|'compress'} */
    viewMode: 'pretty'
  };

  /**
   * HTML 转义
   * @param {string} s
   */
  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  /**
   * 展开嵌套在字符串里的 JSON（调试用）
   * @param {unknown} value
   * @param {number} depth
   */
  function expandNestedJsonStrings(value, depth) {
    if (depth > 8) return value;
    if (Array.isArray(value)) {
      return value.map((v) => expandNestedJsonStrings(v, depth + 1));
    }
    if (value && typeof value === 'object') {
      const out = {};
      Object.keys(value).forEach((k) => {
        out[k] = expandNestedJsonStrings(value[k], depth + 1);
      });
      return out;
    }
    if (typeof value === 'string' && looksLikeJsonString(value)) {
      const parsed = tryParseJson(value);
      if (parsed !== null) return expandNestedJsonStrings(parsed, depth + 1);
    }
    return value;
  }

  /**
   * 解析输入文本为对象；失败返回 null
   * @param {string} text
   */
  function parseInput(text) {
    const trimmed = String(text || '').trim();
    if (!trimmed) return null;
    let parsed = tryParseJson(trimmed);
    if (parsed !== null) return parsed;
    // 整段被二次转义的 JSON 字符串
    if (
      (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'"))
    ) {
      const inner = tryParseJson(trimmed);
      if (typeof inner === 'string') {
        parsed = tryParseJson(inner);
        if (parsed !== null) return parsed;
      }
    }
    return null;
  }

  /**
   * 生成格式化 / 压缩文本
   * @param {string} text
   * @param {{ keepEscapes?: boolean, compress?: boolean }} opts
   * @returns {{ ok: boolean, text: string, error?: string }}
   */
  function formatJsonText(text, opts) {
    const keepEscapes = opts && opts.keepEscapes !== false;
    const compress = !!(opts && opts.compress);
    const trimmed = String(text || '').trim();
    if (!trimmed) return { ok: true, text: '' };

    let data = parseInput(trimmed);
    if (data === null) {
      return { ok: false, text: '', error: 'JSON 解析失败，请检查语法' };
    }
    if (!keepEscapes) data = expandNestedJsonStrings(data, 0);
    try {
      return {
        ok: true,
        text: compress ? JSON.stringify(data) : JSON.stringify(data, null, 2)
      };
    } catch (e) {
      return { ok: false, text: '', error: (e && e.message) || '序列化失败' };
    }
  }

  /**
   * 简单 JSON 语法高亮
   * @param {string} jsonStr
   */
  function highlightJson(jsonStr) {
    const escaped = escapeHtml(jsonStr);
    return escaped.replace(
      /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g,
      (match, str, colon, keyword) => {
        if (str) {
          return colon
            ? `<span class="jf-key">${str}</span>${colon}`
            : `<span class="jf-str">${str}</span>`;
        }
        if (keyword) return `<span class="jf-kw">${keyword}</span>`;
        return `<span class="jf-num">${match}</span>`;
      }
    );
  }

  /**
   * 从记录取可格式化的 body 文本
   * @param {object|null} record
   * @param {'response'|'request'} source
   */
  function getSeedText(record, source) {
    if (!record) return '';
    if (source === 'request') {
      const raw = record.requestRaw;
      if (!raw || raw === '(无请求体)' || raw === '(加载中…)') return '';
      return String(raw);
    }
    if (record.responseEncoding === 'base64') return '';
    if (record.responseBody != null && typeof record.responseBody === 'object') {
      try {
        return JSON.stringify(record.responseBody);
      } catch {
        /* fallthrough */
      }
    }
    if (record.responseRaw != null && record.responseRaw !== '(加载中…)') {
      return String(record.responseRaw);
    }
    return '';
  }

  /**
   * 按需从当前记录灌入左侧（同记录保留编辑；换记录则重灌）
   * @param {object|null} record
   */
  function maybeSeedFromRecord(record) {
    if (!record) return;
    if (state.lastSeedId === record.id) return;
    // 尚未绑定记录时用户已粘贴：保留内容，只绑定 id
    if (state.dirty && state.lastSeedId == null && state.text) {
      state.lastSeedId = record.id;
      return;
    }
    const seed =
      getSeedText(record, 'response') || getSeedText(record, 'request') || '';
    state.text = seed;
    state.dirty = false;
    state.lastSeedId = record.id;
    state.viewMode = 'pretty';
  }

  /**
   * 渲染右侧高亮区（含行号）
   * @param {HTMLElement} codeEl
   * @param {HTMLElement} gutterEl
   * @param {string} text
   * @param {boolean} isError
   */
  function renderOutput(codeEl, gutterEl, text, isError) {
    const lines = text === '' ? [''] : String(text).split('\n');
    gutterEl.innerHTML = lines
      .map((_, i) => `<span class="jf-ln">${i + 1}</span>`)
      .join('');
    if (isError) {
      codeEl.innerHTML = `<span class="jf-err">${escapeHtml(text)}</span>`;
    } else if (!text) {
      codeEl.innerHTML = '<span class="jf-placeholder">格式化结果将显示在这里</span>';
    } else {
      codeEl.innerHTML = highlightJson(text);
    }
  }

  /**
   * 同步右侧预览
   * @param {HTMLElement} root
   */
  function refreshOutput(root) {
    const codeEl = root.querySelector('.jf-code');
    const gutterEl = root.querySelector('.jf-gutter');
    const statusEl = root.querySelector('.jf-status');
    if (!codeEl || !gutterEl) return;

    const compress = state.viewMode === 'compress';
    const result = formatJsonText(state.text, {
      keepEscapes: state.keepEscapes,
      compress
    });

    if (!String(state.text || '').trim()) {
      renderOutput(codeEl, gutterEl, '', false);
      if (statusEl) statusEl.textContent = '';
      root._jfOutputText = '';
      return;
    }

    if (!result.ok) {
      renderOutput(codeEl, gutterEl, result.error || '解析失败', true);
      if (statusEl) statusEl.textContent = result.error || '';
      root._jfOutputText = '';
      return;
    }

    renderOutput(codeEl, gutterEl, result.text, false);
    if (statusEl) {
      statusEl.textContent = compress ? '已压缩' : '已格式化';
    }
    root._jfOutputText = result.text;
  }

  /**
   * 下载当前输出
   * @param {string} text
   */
  function downloadText(text) {
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `formatted-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  /**
   * 渲染 JSON 格式化面板
   * @param {HTMLElement} container
   * @param {object|null} record
   * @param {{ onToast?: (msg: string) => void }} [options]
   */
  function renderJsonFormatter(container, record, options) {
    const onToast = (options && options.onToast) || (() => {});
    maybeSeedFromRecord(record);

    container.innerHTML = '';
    const root = document.createElement('div');
    root.className = 'jf-root';

    // 工具栏
    const toolbar = document.createElement('div');
    toolbar.className = 'jf-toolbar';

    const keepLabel = document.createElement('label');
    keepLabel.className = 'jf-keep';
    keepLabel.title = '关闭后会尝试展开字符串内嵌套的 JSON';
    const keepCb = document.createElement('input');
    keepCb.type = 'checkbox';
    keepCb.checked = state.keepEscapes;
    keepLabel.appendChild(keepCb);
    keepLabel.appendChild(document.createTextNode(' 保留转义'));
    toolbar.appendChild(keepLabel);

    const mkBtn = (label, title, cls) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `jf-btn${cls ? ` ${cls}` : ''}`;
      btn.textContent = label;
      btn.title = title;
      return btn;
    };

    const btnPretty = mkBtn('格式化', '美化缩进显示', 'jf-btn-primary');
    const btnCompress = mkBtn('压缩', '压缩为单行', 'jf-btn-primary');
    const btnLoadRes = mkBtn('载入响应', '用当前请求的响应体填充左侧');
    const btnLoadReq = mkBtn('载入请求', '用当前请求的请求体填充左侧');
    if (!record) {
      btnLoadRes.disabled = true;
      btnLoadReq.disabled = true;
      btnLoadRes.title = '请先选择一条网络记录';
      btnLoadReq.title = '请先选择一条网络记录';
    }
    const btnClear = mkBtn('清空', '清空左右两侧');
    const btnCopy = mkBtn('复制', '复制右侧格式化结果');
    const btnDownload = mkBtn('下载', '下载右侧 JSON 文件');

    toolbar.appendChild(btnPretty);
    toolbar.appendChild(btnCompress);
    toolbar.appendChild(btnLoadRes);
    toolbar.appendChild(btnLoadReq);
    toolbar.appendChild(btnClear);
    toolbar.appendChild(btnCopy);
    toolbar.appendChild(btnDownload);

    const statusEl = document.createElement('span');
    statusEl.className = 'jf-status';
    toolbar.appendChild(statusEl);

    root.appendChild(toolbar);

    // 双栏
    const panes = document.createElement('div');
    panes.className = 'jf-panes';

    const left = document.createElement('div');
    left.className = 'jf-pane jf-pane-left';
    const leftTitle = document.createElement('div');
    leftTitle.className = 'jf-pane-title';
    leftTitle.textContent = '原始 JSON';
    const textarea = document.createElement('textarea');
    textarea.className = 'jf-input';
    textarea.spellcheck = false;
    textarea.placeholder = '粘贴 JSON，或点「载入响应 / 载入请求」';
    textarea.value = state.text;
    left.appendChild(leftTitle);
    left.appendChild(textarea);

    const right = document.createElement('div');
    right.className = 'jf-pane jf-pane-right';
    const rightTitle = document.createElement('div');
    rightTitle.className = 'jf-pane-title';
    rightTitle.textContent = '格式化预览';
    const preview = document.createElement('div');
    preview.className = 'jf-preview';
    const gutter = document.createElement('div');
    gutter.className = 'jf-gutter';
    gutter.setAttribute('aria-hidden', 'true');
    const code = document.createElement('pre');
    code.className = 'jf-code';
    preview.appendChild(gutter);
    preview.appendChild(code);
    right.appendChild(rightTitle);
    right.appendChild(preview);

    panes.appendChild(left);
    panes.appendChild(right);
    root.appendChild(panes);
    container.appendChild(root);

    let debounceTimer = 0;
    const scheduleRefresh = () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => refreshOutput(root), 120);
    };

    textarea.addEventListener('input', () => {
      state.text = textarea.value;
      state.dirty = true;
      state.viewMode = 'pretty';
      scheduleRefresh();
    });

    keepCb.addEventListener('change', () => {
      state.keepEscapes = keepCb.checked;
      refreshOutput(root);
    });

    btnPretty.addEventListener('click', () => {
      state.viewMode = 'pretty';
      const result = formatJsonText(state.text, {
        keepEscapes: state.keepEscapes,
        compress: false
      });
      if (result.ok && result.text) {
        state.text = result.text;
        textarea.value = result.text;
        state.dirty = true;
      }
      refreshOutput(root);
      if (!result.ok) onToast(result.error || '格式化失败');
      else onToast('已格式化');
    });

    btnCompress.addEventListener('click', () => {
      state.viewMode = 'compress';
      const result = formatJsonText(state.text, {
        keepEscapes: state.keepEscapes,
        compress: true
      });
      if (result.ok && result.text) {
        state.text = result.text;
        textarea.value = result.text;
        state.dirty = true;
      }
      refreshOutput(root);
      if (!result.ok) onToast(result.error || '压缩失败');
      else onToast('已压缩');
    });

    btnLoadRes.addEventListener('click', () => {
      const seed = getSeedText(record, 'response');
      if (!seed) {
        onToast('当前记录无可用响应体');
        return;
      }
      state.text = seed;
      state.dirty = true;
      state.lastSeedId = record ? record.id : null;
      state.viewMode = 'pretty';
      textarea.value = seed;
      refreshOutput(root);
      onToast('已载入响应体');
    });

    btnLoadReq.addEventListener('click', () => {
      const seed = getSeedText(record, 'request');
      if (!seed) {
        onToast('当前记录无可用请求体');
        return;
      }
      state.text = seed;
      state.dirty = true;
      state.lastSeedId = record ? record.id : null;
      state.viewMode = 'pretty';
      textarea.value = seed;
      refreshOutput(root);
      onToast('已载入请求体');
    });

    btnClear.addEventListener('click', () => {
      state.text = '';
      state.dirty = true;
      state.viewMode = 'pretty';
      textarea.value = '';
      refreshOutput(root);
      onToast('已清空');
    });

    btnCopy.addEventListener('click', async () => {
      const out = root._jfOutputText || '';
      if (!out) {
        onToast('没有可复制的内容');
        return;
      }
      await copyToClipboard(out);
      onToast('已复制');
    });

    btnDownload.addEventListener('click', () => {
      const out = root._jfOutputText || '';
      if (!out) {
        onToast('没有可下载的内容');
        return;
      }
      downloadText(out);
      onToast('已开始下载');
    });

    refreshOutput(root);
  }

  global.NeJsonFormatter = {
    renderJsonFormatter,
    formatJsonText,
    getSeedText
  };
})(typeof window !== 'undefined' ? window : self);
