/**
 * 按响应/请求类型渲染内容（图片、CSS、HTML、JSON 等）
 */
(function (global) {
  const { tryParseJson } = global.NeUtils;
  const { isFormDataRecord, renderFormDataSection } = global.NeFormData || {};

  /**
   * 判断内容视图模式
   * @param {object} record
   * @param {'response'|'request'} tab
   * @returns {'loading'|'empty'|'json'|'form-data'|'image'|'icon'|'css'|'html'|'script'|'text'|'query'|'request-mixed'|'request-form-mixed'}
   */
  function getContentViewMode(record, tab) {
    const isResponse = tab === 'response';
    const mime = (isResponse ? record.mime : '') || '';
    const raw = isResponse ? record.responseRaw : record.requestRaw;
    const encoding = isResponse ? record.responseEncoding : null;

    if (isResponse && record.responseLoaded !== true && !raw) {
      return 'loading';
    }

    const m = mime.toLowerCase();
    if (m.startsWith('image/')) {
      if (m.includes('icon') || m.includes('x-icon')) return 'icon';
      return 'image';
    }
    if (/\.ico(\?|$)/i.test(record.url)) return 'icon';

    if (m.includes('text/css') || /\.css(\?|$)/i.test(record.url)) return 'css';
    if (m.includes('text/html') || m.includes('application/xhtml')) return 'html';
    if (m.includes('javascript') || m.includes('ecmascript')) return 'script';

    if (isResponse && encoding === 'base64' && m.startsWith('image/')) return 'image';

    const body = isResponse ? record.responseBody : record.requestBody;
    if (body !== null && typeof body === 'object') return 'json';
    if (m.includes('json')) return 'json';
    if (typeof raw === 'string' && raw.trim() && tryParseJson(raw) !== null) return 'json';

    if (!isResponse) {
      const isForm = isFormDataRecord && isFormDataRecord(record);
      const qp = record.queryParams || {};
      const hasQuery = Object.keys(qp).length > 0;
      const hasBody = raw && raw !== '(无请求体)' && raw !== '(加载中…)';

      if (isForm) {
        if (hasQuery) return 'request-form-mixed';
        return 'form-data';
      }

      if (hasQuery && !hasBody) return 'query';
      if (hasQuery && hasBody) return 'request-mixed';
    }

    if (!raw || raw === '(加载中…)' || raw === '(无请求体)') return 'empty';
    return 'text';
  }

  /**
   * 是否使用 JSON 树 + 节点搜索工具栏
   */
  function usesJsonTree(mode) {
    return mode === 'json' || mode === 'query' || mode === 'request-mixed';
  }

  /**
   * 渲染 Query String 参数块
   */
  function renderQueryParamsSection(container, record) {
    const section = document.createElement('div');
    section.className = 'content-section';
    const title = document.createElement('div');
    title.className = 'content-section-title';
    title.textContent = 'Query String Parameters';
    section.appendChild(title);

    const body = document.createElement('div');
    body.className = 'content-section-body';
    if (global.JsonTreeViewer) {
      const viewer = new global.JsonTreeViewer(body);
      viewer.setData(record.queryParams || {});
      section.appendChild(body);
      return { section, jsonViewer: viewer };
    }
    const pre = document.createElement('pre');
    pre.className = 'headers-plain';
    pre.textContent = JSON.stringify(record.queryParams, null, 2);
    body.appendChild(pre);
    section.appendChild(body);
    return { section, jsonViewer: null };
  }

  /**
   * 获取原始响应/请求文本（Response / Request 子 Tab）
   */
  function getRawBodyText(record, tab) {
    const isResponse = tab === 'response';
    if (isResponse) {
      if (record.responseLoaded !== true) return '(加载中…)';
      if (record.responseEncoding === 'base64') {
        const len = (record.responseRaw || '').length;
        return `/* Base64 编码，${len} 字符 */\n${record.responseRaw || ''}`;
      }
      return record.responseRaw != null ? String(record.responseRaw) : '';
    }
    const lines = [record.url || ''];
    const raw = record.requestRaw;
    if (raw && raw !== '(无请求体)') {
      lines.push('', '--- body ---', String(raw));
    }
    return lines.join('\n');
  }

  /**
   * 渲染原始数据（Response / Request 原文）
   */
  function renderRawBody(container, record, tab) {
    container.innerHTML = '';
    const text = getRawBodyText(record, tab);
    renderPre(container, text, 'content-raw');
    return { mode: 'raw' };
  }

  /**
   * 渲染 Preview 格式化内容
   * @param {HTMLElement} container
   * @param {object} record
   * @param {'response'|'request'} tab
   * @returns {{ mode: string, jsonViewer?: object }}
   */
  function renderBodyContent(container, record, tab) {
    container.innerHTML = '';
    const mode = getContentViewMode(record, tab);
    const isResponse = tab === 'response';
    const mime = (isResponse ? record.mime : '') || 'application/octet-stream';
    const raw = isResponse ? record.responseRaw : record.requestRaw;

    if (mode === 'loading') {
      container.textContent = '加载中…';
      return { mode };
    }

    // 仅 URL Query 参数（常见于 GET）
    if (mode === 'query') {
      const q = renderQueryParamsSection(container, record);
      container.appendChild(q.section);
      return { mode, jsonViewer: q.jsonViewer };
    }

    // Form Data（multipart / x-www-form-urlencoded）
    if (mode === 'form-data') {
      renderFormDataSection(container, record);
      return { mode };
    }

    // Query + Form Data
    if (mode === 'request-form-mixed') {
      const q = renderQueryParamsSection(container, record);
      container.appendChild(q.section);
      renderFormDataSection(container, record);
      return { mode, jsonViewer: q.jsonViewer };
    }

    // Query 参数 + 其他请求体
    if (mode === 'request-mixed') {
      const q = renderQueryParamsSection(container, record);
      container.appendChild(q.section);
      const payloadTitle = document.createElement('div');
      payloadTitle.className = 'content-section-title';
      payloadTitle.textContent = 'Request Payload';
      container.appendChild(payloadTitle);
      const payloadWrap = document.createElement('div');
      payloadWrap.className = 'content-section-body';
      container.appendChild(payloadWrap);
      const inner = renderBodyContentInner(payloadWrap, record, tab, mime, raw, true);
      return {
        mode,
        jsonViewer: inner.jsonViewer || q.jsonViewer
      };
    }

    if (mode === 'empty') {
      container.innerHTML = '<span class="content-empty">（无请求体与 Query 参数）</span>';
      return { mode };
    }

    return renderBodyContentInner(container, record, tab, mime, raw);
  }

  /**
   * 仅根据请求体/响应体判断展示模式（不含 Query 参数分支）
   */
  function getBodyOnlyViewMode(record, tab, mime, raw) {
    const isResponse = tab === 'response';
    if (isResponse && record.responseLoaded !== true && !raw) return 'loading';

    const m = (mime || '').toLowerCase();
    if (m.startsWith('image/')) return m.includes('icon') || m.includes('x-icon') ? 'icon' : 'image';
    if (m.includes('text/css')) return 'css';
    if (m.includes('text/html')) return 'html';
    if (m.includes('javascript') || m.includes('ecmascript')) return 'script';

    const body = isResponse ? record.responseBody : record.requestBody;
    if (body !== null && typeof body === 'object') return 'json';
    if (m.includes('json')) return 'json';
    if (typeof raw === 'string' && raw.trim() && tryParseJson(raw) !== null) return 'json';
    if (!raw || raw === '(无请求体)') return 'text';
    return 'text';
  }

  function renderBodyContentInner(container, record, tab, mime, raw, bodyOnly) {
    const mode = bodyOnly
      ? getBodyOnlyViewMode(record, tab, mime, raw)
      : getContentViewMode(record, tab);
    const isResponse = tab === 'response';

    if (mode === 'image' || mode === 'icon') {
      renderImage(container, record, mime, isResponse);
      return { mode };
    }

    if (mode === 'css') {
      renderPre(container, raw, 'content-css');
      return { mode };
    }

    if (mode === 'html') {
      renderHtmlPreview(container, raw);
      return { mode };
    }

    if (mode === 'script') {
      renderPre(container, raw, 'content-script');
      return { mode };
    }

    if (mode === 'json') {
      const data =
        isResponse
          ? record.responseBody != null
            ? record.responseBody
            : tryParseJson(raw) ?? raw
          : record.requestBody != null
            ? record.requestBody
            : tryParseJson(raw) ?? raw;

      if (typeof data === 'object' && data !== null) {
        if (global.NeJsonTable && global.NeJsonTable.renderJsonWithViewToggle) {
          return global.NeJsonTable.renderJsonWithViewToggle(container, data);
        }
        if (global.JsonTreeViewer) {
          const viewer = new global.JsonTreeViewer(container);
          viewer.setData(data);
          return { mode, jsonViewer: viewer };
        }
      }
      renderPre(container, raw, 'content-json-fallback');
      return { mode: 'text' };
    }

    renderPre(container, String(raw), 'content-text');
    return { mode: 'text' };
  }

  function renderImage(container, record, mime, isResponse) {
    const wrap = document.createElement('div');
    wrap.className = 'content-image-wrap';

    const img = document.createElement('img');
    img.className = 'content-image';
    img.alt = record.name || 'image';

    if (isResponse && record.responseEncoding === 'base64' && record.responseRaw) {
      img.src = `data:${mime || 'image/png'};base64,${record.responseRaw}`;
    } else if (isResponse && record.responseRaw && record.responseRaw.startsWith('data:')) {
      img.src = record.responseRaw;
    } else {
      const pre = document.createElement('pre');
      pre.className = 'headers-plain';
      pre.textContent = '无法预览：响应非 base64 二进制，请查看原始数据。';
      container.appendChild(pre);
      return;
    }

    const meta = document.createElement('div');
    meta.className = 'content-image-meta';
    meta.textContent = `${mime} · ${formatSize(record.size)}`;

    img.onerror = () => {
      wrap.innerHTML = '';
      const err = document.createElement('pre');
      err.className = 'headers-plain';
      err.textContent = '图片加载失败';
      wrap.appendChild(err);
    };

    wrap.appendChild(img);
    wrap.appendChild(meta);
    container.appendChild(wrap);
  }

  function renderPre(container, text, className) {
    const pre = document.createElement('pre');
    pre.className = className || 'headers-plain';
    if (className === 'content-css' || className === 'content-script') {
      pre.textContent = formatCode(String(text || ''));
    } else {
      pre.textContent = String(text || '');
    }
    container.appendChild(pre);
  }

  function renderHtmlPreview(container, html) {
    const wrap = document.createElement('div');
    wrap.className = 'content-html-wrap';
    const iframe = document.createElement('iframe');
    iframe.className = 'content-html-frame';
    iframe.sandbox = 'allow-same-origin';
    iframe.srcdoc = String(html || '');
    wrap.appendChild(iframe);

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'content-toggle-source';
    toggle.textContent = '查看源代码';
    let showSource = false;
    toggle.addEventListener('click', () => {
      showSource = !showSource;
      toggle.textContent = showSource ? '查看预览' : '查看源代码';
      wrap.innerHTML = '';
      if (showSource) {
        renderPre(wrap, html, 'content-html-source');
      } else {
        const f = document.createElement('iframe');
        f.className = 'content-html-frame';
        f.sandbox = 'allow-same-origin';
        f.srcdoc = String(html || '');
        wrap.appendChild(f);
      }
      wrap.appendChild(toggle);
    });

    container.appendChild(wrap);
    wrap.appendChild(toggle);
  }

  function formatCode(text) {
    return text.replace(/\t/g, '  ');
  }

  function formatSize(bytes) {
    if (bytes == null || isNaN(bytes)) return '-';
    if (bytes < 1024) return `${bytes} B`;
    return `${(bytes / 1024).toFixed(2)} KB`;
  }

  global.NeContentRenderer = {
    getContentViewMode,
    usesJsonTree,
    getRawBodyText,
    renderRawBody,
    renderBodyContent
  };
})(typeof window !== 'undefined' ? window : self);
