/**
 * 通用工具：时间格式化、体积、耗时、JSON 检测等
 */
(function (global) {
  /**
   * 格式化时间为 YYYY-MM-DD HH:mm:ss.SSS
   * @param {number} timestamp ms
   */
  function formatDateTime(timestamp) {
    const d = new Date(timestamp);
    const pad = (n, len = 2) => String(n).padStart(len, '0');
    return (
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
      `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.` +
      `${pad(d.getMilliseconds(), 3)}`
    );
  }

  /**
   * 字节数转可读大小
   * @param {number} bytes
   */
  function formatBytes(bytes) {
    if (bytes == null || isNaN(bytes)) return '-';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  /**
   * 耗时 ms 显示
   * @param {number} ms
   */
  function formatDuration(ms) {
    if (ms == null || isNaN(ms)) return '-';
    return `${ms.toFixed(1)} ms`;
  }

  /**
   * 根据 Content-Type 判断解析器类型
   * @param {string} mime
   */
  function getParserLabel(mime) {
    if (!mime) return '-';
    const m = mime.toLowerCase();
    if (m.includes('json')) return 'JSON';
    if (m.includes('xml')) return 'XML';
    if (m.includes('html')) return 'HTML';
    if (m.includes('text')) return 'Text';
    return mime.split(';')[0].trim();
  }

  /**
   * 尝试解析 JSON 字符串；失败返回 null
   * @param {string} text
   */
  function tryParseJson(text) {
    if (text == null || text === '') return null;
    const trimmed = String(text).trim();
    if (!trimmed) return null;
    try {
      return JSON.parse(trimmed);
    } catch {
      return null;
    }
  }

  /**
   * 检测字符串是否像未转义的 JSON 字符串值
   * @param {string} str
   */
  function looksLikeJsonString(str) {
    if (typeof str !== 'string') return false;
    const t = str.trim();
    return (
      (t.startsWith('{') && t.endsWith('}')) ||
      (t.startsWith('[') && t.endsWith(']'))
    );
  }

  /**
   * 将 headers 数组 [{name,value}] 转为对象
   * @param {Array<{name:string,value:string}>} headers
   */
  function headersToObject(headers) {
    const obj = {};
    (headers || []).forEach((h) => {
      obj[h.name] = h.value;
    });
    return obj;
  }

  /**
   * 解析 URL 查询参数
   * @param {string} url
   * @returns {{ list: Array<{name:string,value:string}>, object: Record<string,string>, baseUrl: string }}
   */
  function parseUrlQueryParams(url) {
    const result = { list: [], object: {}, baseUrl: url };
    try {
      const u = new URL(url);
      result.baseUrl = `${u.origin}${u.pathname}`;
      u.searchParams.forEach((value, name) => {
        result.list.push({ name, value });
        if (Object.prototype.hasOwnProperty.call(result.object, name)) {
          const prev = result.object[name];
          result.object[name] = Array.isArray(prev) ? [...prev, value] : [prev, value];
        } else {
          result.object[name] = value;
        }
      });
    } catch {
      const qIndex = String(url).indexOf('?');
      if (qIndex >= 0) {
        result.baseUrl = url.slice(0, qIndex);
        const qs = url.slice(qIndex + 1);
        qs.split('&').forEach((pair) => {
          const [k, v = ''] = pair.split('=');
          if (!k) return;
          const name = decodeURIComponent(k);
          const value = decodeURIComponent(v);
          result.list.push({ name, value });
          result.object[name] = value;
        });
      }
    }
    return result;
  }

  /**
   * 复制文本到剪贴板
   * @param {string} text
   */
  function copyToClipboard(text) {
    return navigator.clipboard.writeText(text == null ? '' : String(text));
  }

  /**
   * 转义正则特殊字符
   * @param {string} str
   */
  function escapeRegExp(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /**
   * 模糊匹配（子序列匹配，忽略大小写）
   */
  function fuzzyMatch(haystack, needle) {
    if (!needle) return true;
    const h = haystack.toLowerCase();
    const n = needle.toLowerCase();
    let i = 0;
    for (const c of n) {
      i = h.indexOf(c, i);
      if (i === -1) return false;
      i++;
    }
    return true;
  }

  /**
   * 全字匹配：关键词两侧须为非「单词字符」（字母、数字、下划线），避免子串误命中
   * 例：搜 user 不匹配 username；搜 Work 不匹配 WorkFlow 中的 Work
   * @param {string} haystack
   * @param {string} needle
   * @param {boolean} [caseSensitive]
   */
  function wholeWordMatch(haystack, needle, caseSensitive) {
    if (!needle) return true;
    const esc = escapeRegExp(needle);
    const flags = caseSensitive ? '' : 'i';
    const re = new RegExp(
      `(?:^|[^A-Za-z0-9_])${esc}(?:[^A-Za-z0-9_]|$)`,
      flags
    );
    return re.test(String(haystack));
  }

  /**
   * 在文本中找出所有与搜索条件匹配的区间（用于内联高亮，非整行背景）
   * @param {string} haystack
   * @param {string} needle
   * @param {{ caseSensitive?: boolean, fuzzy?: boolean, wholeWord?: boolean }} [opts]
   * @returns {Array<{ start: number, end: number }>}
   */
  function findSearchMatchRanges(haystack, needle, opts = {}) {
    const s = String(haystack ?? '');
    const q = String(needle ?? '');
    if (!q || !s) return [];

    const caseSensitive = !!opts.caseSensitive;
    const fuzzy = !!opts.fuzzy;
    const wholeWord = !!opts.wholeWord;
    const ranges = [];

    if (fuzzy) {
      const h = caseSensitive ? s : s.toLowerCase();
      const n = caseSensitive ? q : q.toLowerCase();
      let from = 0;
      while (from < h.length) {
        let hi = from;
        const idxs = [];
        for (let i = 0; i < n.length; i++) {
          const pos = h.indexOf(n[i], hi);
          if (pos === -1) break;
          idxs.push(pos);
          hi = pos + 1;
        }
        if (idxs.length !== n.length) break;
        const start = idxs[0];
        const end = idxs[idxs.length - 1] + 1;
        ranges.push({ start, end });
        from = start + 1;
      }
      return ranges;
    }

    if (wholeWord) {
      const esc = escapeRegExp(q);
      const flags = caseSensitive ? 'g' : 'gi';
      const re = new RegExp(
        `(?:^|[^A-Za-z0-9_])(${esc})(?:[^A-Za-z0-9_]|$)`,
        flags
      );
      let m;
      while ((m = re.exec(s)) !== null) {
        const start = m.index + m[0].indexOf(m[1]);
        ranges.push({ start, end: start + m[1].length });
        if (m[0].length === 0) re.lastIndex++;
      }
      return ranges;
    }

    const sh = caseSensitive ? s : s.toLowerCase();
    const n = caseSensitive ? q : q.toLowerCase();
    let i = 0;
    while (i < sh.length) {
      const pos = sh.indexOf(n, i);
      if (pos === -1) break;
      ranges.push({ start: pos, end: pos + q.length });
      i = pos + 1;
    }
    return ranges;
  }

  /**
   * 合并重叠区间
   * @param {Array<{ start: number, end: number }>} ranges
   */
  function mergeMatchRanges(ranges) {
    if (!ranges.length) return [];
    const sorted = [...ranges].sort((a, b) => a.start - b.start);
    const out = [{ ...sorted[0] }];
    for (let i = 1; i < sorted.length; i++) {
      const last = out[out.length - 1];
      const cur = sorted[i];
      if (cur.start <= last.end) {
        last.end = Math.max(last.end, cur.end);
      } else {
        out.push({ ...cur });
      }
    }
    return out;
  }

  /**
   * 统一文本搜索（URL 过滤、JSON 节点搜索等共用）
   * @param {string} haystack
   * @param {string} needle
   * @param {{ caseSensitive?: boolean, fuzzy?: boolean, wholeWord?: boolean }} [opts]
   */
  function textMatchesSearch(haystack, needle, opts = {}) {
    const q = String(needle ?? '');
    if (!q) return true;
    const s = String(haystack ?? '');
    const caseSensitive = !!opts.caseSensitive;
    const fuzzy = !!opts.fuzzy;
    const wholeWord = !!opts.wholeWord;

    if (fuzzy) {
      // 模糊模式下不按全字边界约束
      return fuzzyMatch(s, q);
    }
    if (wholeWord) {
      return wholeWordMatch(s, q, caseSensitive);
    }
    if (caseSensitive) return s.includes(q);
    return s.toLowerCase().includes(q.toLowerCase());
  }

  /**
   * 业务 code 是否视为成功（常见 200 / 0）
   * @param {*} code
   * @returns {boolean|null} null 表示无法判断
   */
  function isBizSuccessCode(code) {
    if (code == null || code === '') return null;
    const n = Number(code);
    if (!Number.isNaN(n)) return n === 200 || n === 0;
    const s = String(code).trim().toLowerCase();
    if (s === '200' || s === '0' || s === 'ok' || s === 'success') return true;
    return false;
  }

  /**
   * 从响应体解析后端业务 code / msg（常见 { code, msg, data }）
   * @param {*} body - 已解析对象或 JSON 字符串
   * @returns {{ bizCode: *, bizMsg: string, bizOk: boolean|null }}
   */
  function extractBizResult(body) {
    if (body == null) {
      return { bizCode: null, bizMsg: '', bizOk: null };
    }
    let obj = body;
    if (typeof body === 'string') {
      const parsed = tryParseJson(body);
      if (parsed === null || typeof parsed !== 'object') {
        return { bizCode: null, bizMsg: '', bizOk: null };
      }
      obj = parsed;
    }
    if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) {
      return { bizCode: null, bizMsg: '', bizOk: null };
    }
    const bizCode =
      obj.code != null
        ? obj.code
        : obj.errCode != null
          ? obj.errCode
          : typeof obj.status === 'number'
            ? obj.status
            : null;
    const bizMsg = String(
      obj.msg ?? obj.message ?? obj.errorMsg ?? obj.errMsg ?? ''
    );
    const bizOk = isBizSuccessCode(bizCode);
    return { bizCode, bizMsg, bizOk };
  }

  /**
   * 请求是否应标红：HTTP 失败或业务 code 非成功
   * @param {number} httpStatus
   * @param {boolean|null} bizOk
   * @param {boolean} hasBizCode
   */
  function isRecordFailed(httpStatus, bizOk, hasBizCode) {
    if (isRequestFailed(httpStatus)) return true;
    if (hasBizCode && bizOk === false) return true;
    return false;
  }

  /**
   * 资源类型筛选项（对齐 Chrome Network 面板）
   */
  const RESOURCE_FILTER_TABS = [
    { id: 'all', label: 'All' },
    { id: 'fetch', label: 'Fetch/XHR' },
    { id: 'doc', label: 'Doc' },
    { id: 'css', label: 'CSS' },
    { id: 'js', label: 'JS' },
    { id: 'font', label: 'Font' },
    { id: 'img', label: 'Img' },
    { id: 'media', label: 'Media' },
    { id: 'manifest', label: 'Manifest' },
    { id: 'ws', label: 'Socket' },
    { id: 'wasm', label: 'Wasm' },
    { id: 'other', label: 'Other' }
  ];

  /**
   * 根据 HAR _resourceType、MIME、URL 推断资源分类
   * @param {object} [harEntry] - DevTools onRequestFinished 的 HAR 条目
   * @param {string} url
   * @param {string} mime
   * @returns {string} 与 RESOURCE_FILTER_TABS.id 对应（不含 all）
   */
  function classifyResourceType(harEntry, url, mime) {
    const rt = ((harEntry && harEntry._resourceType) || '').toLowerCase();
    const m = (mime || '').toLowerCase();
    const u = (url || '').toLowerCase();

    if (rt === 'xhr' || rt === 'fetch') return 'fetch';
    if (rt === 'document') return 'doc';
    if (rt === 'stylesheet') return 'css';
    if (rt === 'script') return 'js';
    if (rt === 'font') return 'font';
    if (rt === 'image') return 'img';
    if (rt === 'media') return 'media';
    if (rt === 'manifest') return 'manifest';
    if (rt === 'websocket') return 'ws';
    if (rt === 'wasm') return 'wasm';

    if (u.startsWith('ws://') || u.startsWith('wss://')) return 'ws';
    if (m.includes('manifest+json') || u.endsWith('.webmanifest') || u.endsWith('manifest.json')) {
      return 'manifest';
    }
    if (m.includes('wasm')) return 'wasm';
    if (m.startsWith('image/') || /\.(png|jpe?g|gif|svg|webp|ico|bmp)(\?|$)/i.test(u)) return 'img';
    if (m.startsWith('font/') || /\.(woff2?|ttf|otf|eot)(\?|$)/i.test(u)) return 'font';
    if (m.startsWith('audio/') || m.startsWith('video/') || /\.(mp4|webm|mp3|ogg|avi)(\?|$)/i.test(u)) {
      return 'media';
    }
    if (m.includes('text/css') || /\.css(\?|$)/i.test(u)) return 'css';
    if (
      m.includes('javascript') ||
      m.includes('ecmascript') ||
      /\.(m?js)(\?|$)/i.test(u) ||
      u.includes('.bundle.')
    ) {
      return 'js';
    }
    if (m.includes('text/html') || m.includes('application/xhtml')) return 'doc';
    if (
      m.includes('json') ||
      m.includes('xml') ||
      u.includes('/api/') ||
      u.includes('graphql')
    ) {
      return 'fetch';
    }

    return 'other';
  }

  /**
   * 请求是否视为失败（用于红色高亮）
   * @param {number} status - HTTP 状态码，0 表示网络层失败
   */
  function isRequestFailed(status) {
    const code = Number(status);
    if (!code || code === 0) return true;
    return code >= 400;
  }

  /**
   * 记录是否匹配当前资源类型筛选
   * @param {string} resourceType
   * @param {string} filterId - all | fetch | doc ...
   */
  function matchesResourceFilter(resourceType, filterId) {
    if (!filterId || filterId === 'all') return true;
    return resourceType === filterId;
  }

  global.NeUtils = {
    formatDateTime,
    formatBytes,
    formatDuration,
    getParserLabel,
    tryParseJson,
    looksLikeJsonString,
    headersToObject,
    fuzzyMatch,
    wholeWordMatch,
    findSearchMatchRanges,
    mergeMatchRanges,
    textMatchesSearch,
    RESOURCE_FILTER_TABS,
    classifyResourceType,
    isRequestFailed,
    isRecordFailed,
    isBizSuccessCode,
    extractBizResult,
    matchesResourceFilter,
    parseUrlQueryParams,
    copyToClipboard
  };
})(typeof window !== 'undefined' ? window : self);
