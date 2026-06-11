/**
 * 重发请求草稿：Method / Query / Headers / Body
 */
(function (global) {
  const HTTP_METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS'];

  /** fetch/XHR 禁止由脚本设置的请求头 */
  const FORBIDDEN_HEADER_NAMES = new Set([
    'host', 'connection', 'content-length', 'transfer-encoding', 'keep-alive',
    'te', 'trailer', 'upgrade', 'via', 'accept-encoding', 'accept-charset',
    'cookie', 'cookie2', 'origin', 'referer', 'user-agent',
    'sec-fetch-site', 'sec-fetch-mode', 'sec-fetch-dest', 'sec-fetch-user',
    'sec-ch-ua', 'sec-ch-ua-mobile', 'sec-ch-ua-platform',
    'proxy-connection', 'proxy-authorization'
  ]);

  function createDraftFromRecord(record) {
    const baseUrl =
      record.urlBase ||
      (global.NeUtils && global.NeUtils.parseUrlQueryParams
        ? global.NeUtils.parseUrlQueryParams(record.url).baseUrl
        : record.url.split('?')[0]);

    const queryParams = {};
    Object.entries(record.queryParams || {}).forEach(([k, v]) => {
      queryParams[k] = Array.isArray(v) ? v.join(',') : String(v ?? '');
    });

    const headers = {};
    Object.entries(record.requestHeaders || {}).forEach(([k, v]) => {
      headers[k] = v == null ? '' : String(v);
    });

    let body = '';
    if (record.requestRaw && record.requestRaw !== '(无请求体)' && record.requestRaw !== '(加载中…)') {
      body = String(record.requestRaw);
    }

    return {
      recordId: record.id,
      method: (record.method || 'GET').toUpperCase(),
      baseUrl,
      queryParams,
      headers,
      body,
      withCredentials: false
    };
  }

  /** 仅识别扩展 eval 重发产生的捕获（VM / 空 url 的 script 帧） */
  function isExtensionReplayCapture(record) {
    if (!record) return false;
    const init = record.initiatorRaw;
    if (!init) return false;

    const frames =
      (init.stack && init.stack.callFrames) ||
      (record.initiator && record.initiator.frames) ||
      [];

    for (let i = 0; i < frames.length; i++) {
      const url = (frames[i] && frames[i].url) || '';
      if (/^VM\d+/i.test(url)) return true;
      if (!url && init.type === 'script') return true;
    }
    return false;
  }

  function sanitizeReplayHeaders(headers) {
    const out = {};
    Object.entries(headers || {}).forEach(([name, value]) => {
      if (value == null || value === '') return;
      const lower = String(name).toLowerCase().trim();
      if (!lower || FORBIDDEN_HEADER_NAMES.has(lower)) return;
      if (lower.startsWith('sec-')) return;
      out[name] = String(value);
    });
    return out;
  }

  function buildQueryString(queryParams) {
    const parts = [];
    Object.entries(queryParams || {}).forEach(([name, value]) => {
      if (!name) return;
      parts.push(
        `${encodeURIComponent(name)}=${encodeURIComponent(value == null ? '' : String(value))}`
      );
    });
    return parts.join('&');
  }

  function buildUrlFromDraft(draft) {
    const base = draft.baseUrl || '';
    const qs = buildQueryString(draft.queryParams);
    return qs ? `${base}?${qs}` : base;
  }

  /**
   * 将完整 URL 写回草稿（更新 baseUrl 与 queryParams）
   * @returns {{ ok: boolean, error?: string }}
   */
  function applyUrlToDraft(draft, urlString) {
    if (!draft) return { ok: false, error: 'no draft' };
    const raw = String(urlString || '').trim();
    if (!raw) return { ok: false, error: 'empty' };

    const parse = global.NeUtils && global.NeUtils.parseUrlQueryParams;
    const parsed = parse ? parse(raw) : { baseUrl: raw.split('?')[0], object: {} };

    if (!parsed.baseUrl) return { ok: false, error: 'invalid' };

    draft.baseUrl = parsed.baseUrl;
    const qp = {};
    Object.entries(parsed.object || {}).forEach(([k, v]) => {
      qp[k] = Array.isArray(v) ? v.join(',') : String(v ?? '');
    });
    draft.queryParams = qp;
    return { ok: true };
  }

  function buildReplayPayload(draft) {
    const method = (draft.method || 'GET').toUpperCase();
    const url = buildUrlFromDraft(draft);
    const headers = sanitizeReplayHeaders(draft.headers);
    const body = draft.body != null ? String(draft.body) : '';
    const hasBody = body.length > 0 && method !== 'GET' && method !== 'HEAD';

    return {
      method,
      url,
      headers,
      body: hasBody ? body : null,
      withCredentials: false
    };
  }

  global.NeReplayDraft = {
    HTTP_METHODS,
    createDraftFromRecord,
    sanitizeReplayHeaders,
    isExtensionReplayCapture,
    buildQueryString,
    buildUrlFromDraft,
    buildReplayPayload,
    applyUrlToDraft
  };
})(typeof window !== 'undefined' ? window : self);
