/**
 * 请求概要（对齐 Chrome DevTools Network → Headers → General）
 */
(function (global) {
  const { isRequestFailed } = global.NeUtils || {};

  /** 常见 HTTP 状态短语（HAR 无 statusText 时回退） */
  const STATUS_PHRASES = {
    200: 'OK',
    201: 'Created',
    204: 'No Content',
    301: 'Moved Permanently',
    302: 'Found',
    304: 'Not Modified',
    400: 'Bad Request',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    500: 'Internal Server Error',
    502: 'Bad Gateway',
    503: 'Service Unavailable'
  };

  /**
   * 状态码对应短语
   * @param {number} code
   */
  function phraseForStatus(code) {
    const n = Number(code);
    if (STATUS_PHRASES[n]) return STATUS_PHRASES[n];
    if (!n || n === 0) return 'Failed';
    if (n >= 200 && n < 300) return 'OK';
    if (n >= 400) return 'Error';
    return '';
  }

  /**
   * 从 URL 解析 host:port
   * @param {string} url
   */
  function remoteFromUrl(url) {
    try {
      const u = new URL(url);
      const host = u.hostname;
      const port = u.port || (u.protocol === 'https:' ? '443' : '80');
      const def = (u.protocol === 'https:' && port === '443') || (u.protocol === 'http:' && port === '80');
      return def ? host : `${host}:${port}`;
    } catch {
      return '—';
    }
  }

  /**
   * 远程地址：优先 HAR serverIPAddress
   * @param {object} entry - HAR 条目
   * @param {string} url
   */
  function formatRemoteAddress(entry, url) {
    const ip = entry && (entry.serverIPAddress || entry.serverIpAddress);
    if (ip) {
      try {
        const u = new URL(url);
        const port = entry.port || u.port;
        if (port && String(ip).indexOf(':') === -1) {
          return `${ip}:${port}`;
        }
      } catch {
        /* ignore */
      }
      return String(ip);
    }
    return remoteFromUrl(url);
  }

  /**
   * Referrer Policy（Chrome HAR 扩展字段或请求头）
   * @param {object} entry
   * @param {Record<string, string>} requestHeaders
   */
  function resolveReferrerPolicy(entry, requestHeaders) {
    if (entry && entry._referrerPolicy) {
      return String(entry._referrerPolicy);
    }
    const h = requestHeaders || {};
    const keys = Object.keys(h);
    const hit = keys.find((k) => k.toLowerCase() === 'referrer-policy');
    if (hit && h[hit]) return h[hit];
    return '—';
  }

  /**
   * 从 HAR 构建概要对象
   * @param {object} entry
   * @param {string} url
   * @param {string} method
   * @param {{ status: number, statusText?: string }} response
   * @param {Record<string, string>} requestHeaders
   */
  function buildGeneralFromHar(entry, url, method, response, requestHeaders) {
    const status = response && response.status != null ? response.status : 0;
    const phrase =
      (response && response.statusText) || phraseForStatus(status);
    const statusLabel = phrase ? `${status} ${phrase}` : String(status);
    const failed = isRequestFailed ? isRequestFailed(status) : !status || status >= 400;

    return {
      requestUrl: url,
      requestMethod: (method || 'GET').toUpperCase(),
      statusCode: status,
      statusText: phrase,
      statusLabel,
      failed,
      remoteAddress: formatRemoteAddress(entry, url),
      referrerPolicy: resolveReferrerPolicy(entry, requestHeaders)
    };
  }

  /**
   * 渲染概要面板
   * @param {HTMLElement} container
   * @param {ReturnType<typeof buildGeneralFromHar>} info
   */
  function renderGeneralView(container, info) {
    if (!container || !info) return;

    const panel = document.createElement('div');
    panel.className = 'general-panel';

    const title = document.createElement('div');
    title.className = 'general-section-title';
    title.textContent = 'General';
    panel.appendChild(title);

    const rows = [
      { label: 'Request URL', value: info.requestUrl, className: 'general-url' },
      { label: 'Request Method', value: info.requestMethod },
      {
        label: 'Status Code',
        value: info.statusLabel,
        className: 'general-status',
        failed: info.failed
      },
      { label: 'Remote Address', value: info.remoteAddress },
      { label: 'Referrer Policy', value: info.referrerPolicy }
    ];

    const list = document.createElement('dl');
    list.className = 'general-kv';

    rows.forEach((row) => {
      const dt = document.createElement('dt');
      dt.textContent = row.label;
      const dd = document.createElement('dd');
      if (row.className === 'general-status') {
        const dot = document.createElement('span');
        dot.className = `general-status-dot ${row.failed ? 'fail' : 'ok'}`;
        dot.setAttribute('aria-hidden', 'true');
        dd.appendChild(dot);
      }
      const val = document.createElement('span');
      val.className = row.className || '';
      val.textContent = row.value == null ? '—' : String(row.value);
      if (row.className === 'general-url') {
        val.title = val.textContent;
      }
      dd.appendChild(val);
      list.appendChild(dt);
      list.appendChild(dd);
    });

    panel.appendChild(list);
    container.appendChild(panel);
  }

  global.NeGeneralInfo = {
    buildGeneralFromHar,
    renderGeneralView
  };
})(typeof window !== 'undefined' ? window : self);
