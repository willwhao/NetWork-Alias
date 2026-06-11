/**
 * 请求概要（对齐 Chrome DevTools Network → Headers → General）
 */
(function (global) {
  const { isRequestFailed } = global.NeUtils || {};

  const STATUS_PHRASES = {
    200: 'OK', 201: 'Created', 204: 'No Content', 301: 'Moved Permanently',
    302: 'Found', 304: 'Not Modified', 400: 'Bad Request', 401: 'Unauthorized',
    403: 'Forbidden', 404: 'Not Found', 500: 'Internal Server Error',
    502: 'Bad Gateway', 503: 'Service Unavailable'
  };

  function phraseForStatus(code) {
    const n = Number(code);
    if (STATUS_PHRASES[n]) return STATUS_PHRASES[n];
    if (!n || n === 0) return 'Failed';
    if (n >= 200 && n < 300) return 'OK';
    if (n >= 400) return 'Error';
    return '';
  }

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

  function formatRemoteAddress(entry, url) {
    const ip = entry && (entry.serverIPAddress || entry.serverIpAddress);
    if (ip) {
      try {
        const u = new URL(url);
        const port = entry.port || u.port;
        if (port && String(ip).indexOf(':') === -1) return `${ip}:${port}`;
      } catch { /* ignore */ }
      return String(ip);
    }
    return remoteFromUrl(url);
  }

  function resolveReferrerPolicy(entry, requestHeaders) {
    if (entry && entry._referrerPolicy) return String(entry._referrerPolicy);
    const h = requestHeaders || {};
    const hit = Object.keys(h).find((k) => k.toLowerCase() === 'referrer-policy');
    return hit && h[hit] ? h[hit] : '—';
  }

  function buildGeneralFromHar(entry, url, method, response, requestHeaders) {
    const status = response && response.status != null ? response.status : 0;
    const phrase = (response && response.statusText) || phraseForStatus(status);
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

  function renderGeneralView(container, info, options) {
    if (!container || !info) return;
    options = options || {};

    const panel = document.createElement('div');
    panel.className = 'general-panel';
    const title = document.createElement('div');
    title.className = 'general-section-title';
    title.textContent = 'General';
    panel.appendChild(title);

    const list = document.createElement('dl');
    list.className = 'general-kv';

    const addRow = (label, valueEl) => {
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.appendChild(valueEl);
      list.appendChild(dt);
      list.appendChild(dd);
    };

    const urlSpan = document.createElement('span');
    urlSpan.className = 'general-url';
    urlSpan.textContent = info.requestUrl == null ? '—' : String(info.requestUrl);
    urlSpan.title = urlSpan.textContent;
    addRow('Request URL', urlSpan);

    if (options.draft && global.NeReplayUI) {
      const methodWrap = document.createElement('div');
      methodWrap.className = 'general-method-row';
      if (options.methodEditing && global.NeReplayUI.createMethodSelect) {
        methodWrap.appendChild(global.NeReplayUI.createMethodSelect(
          options.draft.method || info.requestMethod,
          (m) => {
            options.draft.method = m;
            if (options.onMethodChange) options.onMethodChange(m);
          }
        ));
      } else {
        const methodSpan = document.createElement('span');
        methodSpan.className = 'general-method-text';
        methodSpan.textContent = (options.draft.method || info.requestMethod || '—').toUpperCase();
        methodWrap.appendChild(methodSpan);
      }
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'replay-edit-toggle-btn';
      editBtn.textContent = options.methodEditing ? '完成编辑' : '编辑 Method';
      editBtn.addEventListener('click', () => {
        if (options.onToggleMethodEdit) options.onToggleMethodEdit(!options.methodEditing);
      });
      methodWrap.appendChild(editBtn);
      addRow('Request Method', methodWrap);
    } else {
      const methodSpan = document.createElement('span');
      methodSpan.textContent = info.requestMethod || '—';
      addRow('Request Method', methodSpan);
    }

    const statusWrap = document.createElement('span');
    statusWrap.className = 'general-status';
    const dot = document.createElement('span');
    dot.className = `general-status-dot ${info.failed ? 'fail' : 'ok'}`;
    dot.setAttribute('aria-hidden', 'true');
    statusWrap.appendChild(dot);
    const statusText = document.createElement('span');
    statusText.textContent = info.statusLabel == null ? '—' : String(info.statusLabel);
    statusWrap.appendChild(statusText);
    addRow('Status Code', statusWrap);

    const remoteSpan = document.createElement('span');
    remoteSpan.textContent = info.remoteAddress == null ? '—' : String(info.remoteAddress);
    addRow('Remote Address', remoteSpan);

    const refSpan = document.createElement('span');
    refSpan.textContent = info.referrerPolicy == null ? '—' : String(info.referrerPolicy);
    addRow('Referrer Policy', refSpan);

    panel.appendChild(list);

    if (options.draft) {
      const hint = document.createElement('div');
      hint.className = 'replay-general-hint';
      hint.textContent = '默认只读；点「编辑参数 / 编辑请求头 / 编辑 Method」修改后，再点「重新发送」。';
      panel.appendChild(hint);
    }

    container.appendChild(panel);
  }

  global.NeGeneralInfo = { buildGeneralFromHar, renderGeneralView };
})(typeof window !== 'undefined' ? window : self);
