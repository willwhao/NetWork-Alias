/**
 * Form Data 展示（multipart/form-data、application/x-www-form-urlencoded）
 * 对齐 Chrome Network Payload：键值对解析视图 + View source / View parsed 切换
 */
(function (global) {
  /**
   * 从 Content-Type 或正文首行提取 multipart boundary
   * @param {string} mimeType
   * @param {string} raw
   * @returns {string|null}
   */
  function extractMultipartBoundary(mimeType, raw) {
    const fromMime = /boundary=([^;\s]+)/i.exec(mimeType || '');
    if (fromMime) {
      return fromMime[1].replace(/^["']|["']$/g, '');
    }
    const firstLine = (raw || '').split(/\r?\n/)[0] || '';
    if (firstLine.startsWith('--') && firstLine.length > 2) {
      return firstLine.slice(2);
    }
    return null;
  }

  /**
   * 无 HAR params 时，从 multipart 原文解析字段（兜底）
   * @param {string} raw
   * @param {string} boundary
   * @returns {Array<{name:string,value:string,fileName?:string,contentType?:string}>}
   */
  function parseMultipartRaw(raw, boundary) {
    if (!raw || !boundary) return [];
    const delim = `--${boundary}`;
    const chunks = raw.split(delim);
    const params = [];

    chunks.forEach((chunk) => {
      const trimmed = chunk.replace(/^\r?\n/, '').replace(/\r?\n--\s*$/, '').trim();
      if (!trimmed || trimmed === '--') return;

      const sep = trimmed.search(/\r?\n\r?\n/);
      if (sep < 0) return;

      const headerBlock = trimmed.slice(0, sep);
      const body = trimmed.slice(sep).replace(/^\r?\n\r?\n/, '').replace(/\r?\n$/, '');

      const nameMatch = /name="([^"]+)"/i.exec(headerBlock);
      if (!nameMatch) return;

      const fileMatch = /filename="([^"]*)"/i.exec(headerBlock);
      const typeMatch = /Content-Type:\s*([^\r\n]+)/i.exec(headerBlock);

      if (fileMatch) {
        params.push({
          name: nameMatch[1],
          value: '(binary)',
          fileName: fileMatch[1],
          contentType: typeMatch ? typeMatch[1].trim() : ''
        });
        return;
      }

      params.push({
        name: nameMatch[1],
        value: body
      });
    });

    return params;
  }

  /**
   * 解析 application/x-www-form-urlencoded 正文
   * @param {string} raw
   * @returns {Array<{name:string,value:string}>}
   */
  function parseUrlEncodedRaw(raw) {
    if (!raw || typeof raw !== 'string') return [];
    const params = [];
    raw.split('&').forEach((pair) => {
      if (!pair) return;
      const eq = pair.indexOf('=');
      const keyPart = eq >= 0 ? pair.slice(0, eq) : pair;
      const valPart = eq >= 0 ? pair.slice(eq + 1) : '';
      try {
        params.push({
          name: decodeURIComponent(keyPart.replace(/\+/g, ' ')),
          value: decodeURIComponent(valPart.replace(/\+/g, ' '))
        });
      } catch {
        params.push({ name: keyPart, value: valPart });
      }
    });
    return params;
  }

  /**
   * 读取请求 Content-Type 请求头
   * @param {object} record
   * @returns {string}
   */
  function getRequestContentType(record) {
    const headers = record.requestHeaders || {};
    return headers['Content-Type'] || headers['content-type'] || '';
  }

  /**
   * 是否为 Form Data 类请求（multipart / x-www-form-urlencoded）
   * @param {object} record
   * @returns {boolean}
   */
  function isFormDataRecord(record) {
    const mime = String(record.postDataMimeType || getRequestContentType(record)).toLowerCase();
    if (mime.includes('multipart/form-data')) return true;
    if (mime.includes('application/x-www-form-urlencoded')) return true;
    if (Array.isArray(record.formDataParams) && record.formDataParams.length > 0) return true;

    const raw = record.requestRaw;
    if (typeof raw === 'string' && /^--[\w-]+\r?\nContent-Disposition:/m.test(raw)) {
      return true;
    }
    return false;
  }

  /**
   * 获取 Form Data 字段列表（优先 HAR params，否则解析原文）
   * @param {object} record
   * @returns {Array<{name:string,value:string,fileName?:string,contentType?:string}>}
   */
  function getFormDataParams(record) {
    if (Array.isArray(record.formDataParams) && record.formDataParams.length) {
      return record.formDataParams.map((p) => ({
        name: p.name || '',
        value: p.value != null ? String(p.value) : '',
        fileName: p.fileName || '',
        contentType: p.contentType || ''
      }));
    }

    const mime = String(record.postDataMimeType || getRequestContentType(record)).toLowerCase();
    const raw = record.requestRaw || '';

    if (mime.includes('multipart/form-data') || /^--[\w-]+\r?\nContent-Disposition:/m.test(raw)) {
      const boundary = extractMultipartBoundary(mime, raw);
      return parseMultipartRaw(raw, boundary);
    }

    if (mime.includes('application/x-www-form-urlencoded')) {
      return parseUrlEncodedRaw(raw);
    }

    return [];
  }

  /**
   * 解析视图中的展示值（文件显示 binary，urlencoded 已解码）
   * @param {{name:string,value:string,fileName?:string}} param
   * @returns {string}
   */
  function formatFormDataDisplayValue(param) {
    if (param.fileName && (!param.value || param.value === '(binary)')) {
      return '(binary)';
    }
    if (param.value === '(binary)') return '(binary)';
    return param.value != null ? String(param.value) : '';
  }

  /**
   * 渲染 Form Data 键值对表格
   * @param {HTMLElement} container
   * @param {Array<object>} params
   */
  function renderFormDataKeyValues(container, params) {
    container.innerHTML = '';
    const grid = document.createElement('div');
    grid.className = 'form-data-kv';

    params.forEach((param) => {
      const row = document.createElement('div');
      row.className = 'form-data-kv-row';

      const keyEl = document.createElement('div');
      keyEl.className = 'form-data-kv-key';
      keyEl.textContent = param.name;

      const valEl = document.createElement('div');
      valEl.className = 'form-data-kv-value';
      const display = formatFormDataDisplayValue(param);
      valEl.textContent = display;
      if (display === '(binary)') {
        valEl.classList.add('is-binary');
      }

      row.appendChild(keyEl);
      row.appendChild(valEl);
      grid.appendChild(row);
    });

    if (!params.length) {
      const empty = document.createElement('div');
      empty.className = 'form-data-empty';
      empty.textContent = '（未能解析 Form Data 字段）';
      container.appendChild(empty);
      return;
    }

    container.appendChild(grid);
  }

  /**
   * 渲染 Form Data 源码（multipart 原文等）
   * @param {HTMLElement} container
   * @param {object} record
   */
  function renderFormDataSource(container, record) {
    container.innerHTML = '';
    const pre = document.createElement('pre');
    pre.className = 'form-data-source';
    pre.textContent = record.requestRaw || '';
    container.appendChild(pre);
  }

  /**
   * 渲染 Form Data 区块（含折叠与 View source / View parsed）
   * @param {HTMLElement} parent
   * @param {object} record
   * @returns {{ section: HTMLElement }}
   */
  function renderFormDataSection(parent, record) {
    const section = document.createElement('div');
    section.className = 'content-section form-data-section';

    const header = document.createElement('div');
    header.className = 'form-data-header';

    const collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.className = 'form-data-collapse';
    collapseBtn.textContent = '▼';
    collapseBtn.title = '展开/折叠';

    const title = document.createElement('span');
    title.className = 'form-data-title';
    title.textContent = 'Form Data';

    const viewBar = document.createElement('div');
    viewBar.className = 'form-data-view-bar';

    const body = document.createElement('div');
    body.className = 'content-section-body form-data-body';

    const params = getFormDataParams(record);
    /** @type {'parsed'|'source'} */
    let viewMode = 'parsed';

    const btnParsed = document.createElement('button');
    btnParsed.type = 'button';
    btnParsed.className = 'form-data-view-btn';
    btnParsed.textContent = 'View decoded';

    const btnSource = document.createElement('button');
    btnSource.type = 'button';
    btnSource.className = 'form-data-view-btn';
    btnSource.textContent = 'View source';

    const btnBackParsed = document.createElement('button');
    btnBackParsed.type = 'button';
    btnBackParsed.className = 'form-data-view-btn';
    btnBackParsed.textContent = 'View parsed';
    btnBackParsed.hidden = true;

    const syncView = () => {
      btnParsed.hidden = viewMode !== 'parsed';
      btnSource.hidden = viewMode !== 'parsed';
      btnBackParsed.hidden = viewMode !== 'source';
      btnParsed.classList.toggle('active', viewMode === 'parsed');
      btnSource.classList.toggle('active', viewMode === 'source');

      body.innerHTML = '';
      if (viewMode === 'parsed') {
        renderFormDataKeyValues(body, params);
      } else {
        renderFormDataSource(body, record);
      }
    };

    btnParsed.addEventListener('click', () => {
      viewMode = 'parsed';
      syncView();
    });
    btnSource.addEventListener('click', () => {
      viewMode = 'source';
      syncView();
    });
    btnBackParsed.addEventListener('click', () => {
      viewMode = 'parsed';
      syncView();
    });

    let collapsed = false;
    collapseBtn.addEventListener('click', () => {
      collapsed = !collapsed;
      collapseBtn.textContent = collapsed ? '▶' : '▼';
      body.hidden = collapsed;
      viewBar.hidden = collapsed;
    });

    viewBar.appendChild(btnParsed);
    viewBar.appendChild(btnSource);
    viewBar.appendChild(btnBackParsed);

    header.appendChild(collapseBtn);
    header.appendChild(title);
    header.appendChild(viewBar);

    section.appendChild(header);
    section.appendChild(body);
    parent.appendChild(section);

    syncView();

    return { section };
  }

  /**
   * 复制用：Form Data 文本
   * @param {object} record
   * @param {'parsed'|'source'} [mode]
   * @returns {string}
   */
  function getFormDataCopyText(record, mode) {
    if (mode === 'source') {
      return record.requestRaw || '';
    }
    const params = getFormDataParams(record);
    if (!params.length) return record.requestRaw || '';
    return params
      .map((p) => `${p.name}: ${formatFormDataDisplayValue(p)}`)
      .join('\n');
  }

  global.NeFormData = {
    isFormDataRecord,
    getFormDataParams,
    renderFormDataSection,
    getFormDataCopyText
  };
})(typeof window !== 'undefined' ? window : self);
