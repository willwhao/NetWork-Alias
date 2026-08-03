/**
 * 别名持久化：使用 chrome.storage.local
 * 键为「HTTP 方法 + 规范化路径」（不含 IP/域名、不含 query）：
 * - 末尾动态 ID（117、119）会剥离，REST 删改查共用别名
 * - 跨环境（dev/test/prod 不同 IP）同一路径共用别名
 */
(function (global) {
  const STORAGE_KEY = 'networkExplorerAliases';
  const SETTINGS_KEY = 'networkExplorerSettings';
  const HTTP_METHOD_RE = /^(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)\s+(.+)$/i;

  /** @type {string} 开发代理前缀，如 /dev-api；匹配与保存别名时会从路径中剥离 */
  let aliasProxyPrefix = '';

  /**
   * @param {string} prefix 如 /dev-api 或 dev-api
   * @returns {string}
   */
  function normalizeProxyPrefix(prefix) {
    const s = String(prefix || '').trim();
    if (!s) return '';
    let p = s;
    if (!p.startsWith('/')) p = `/${p}`;
    if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
    return p;
  }

  /** @param {string} prefix */
  function setAliasProxyPrefix(prefix) {
    aliasProxyPrefix = normalizeProxyPrefix(prefix);
  }

  /** @returns {string} */
  function getAliasProxyPrefix() {
    return aliasProxyPrefix;
  }

  /**
   * 从 pathname 去掉配置的代理前缀
   * @param {string} pathname
   * @param {string} [proxyPrefix]
   * @returns {string}
   */
  function stripProxyPrefix(pathname, proxyPrefix) {
    const proxy = normalizeProxyPrefix(proxyPrefix != null ? proxyPrefix : aliasProxyPrefix);
    if (!proxy || !pathname) return pathname || '/';
    if (pathname === proxy) return '/';
    const withSlash = `${proxy}/`;
    if (pathname.startsWith(withSlash)) {
      const rest = pathname.slice(withSlash.length);
      return rest ? `/${rest}` : '/';
    }
    return pathname;
  }

  /**
   * 别名用规范化路径：去动态 ID + 去代理前缀
   * @param {string} pathname
   * @returns {string}
   */
  function canonicalizePathnameForAlias(pathname) {
    return stripProxyPrefix(normalizePathnameForAlias(pathname));
  }

  /**
   * 判断路径段是否为常见的动态 ID（非语义路径，如 list、file）
   * @param {string} segment
   * @returns {boolean}
   */
  function isDynamicPathSegment(segment) {
    if (!segment) return false;
    let decoded = segment;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      decoded = segment;
    }

    // 纯数字 ID：117、119
    if (/^\d+$/.test(decoded)) return true;
    // UUID
    if (
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        decoded
      )
    ) {
      return true;
    }
    // MongoDB ObjectId（24 位十六进制）
    if (/^[0-9a-fA-F]{24}$/.test(decoded)) return true;
    // 长整型 snowflake（≥15 位数字）
    if (/^\d{15,}$/.test(decoded)) return true;
    return false;
  }

  /**
   * 规范化 pathname：去掉末尾一段动态 ID，便于 REST 删改查复用别名
   * 例：/vsp-metadata/datasets/119 → /vsp-metadata/datasets
   * @param {string} pathname
   * @returns {string}
   */
  function normalizePathnameForAlias(pathname) {
    const parts = (pathname || '/').split('/').filter(Boolean);
    if (!parts.length) return '/';

    const last = parts[parts.length - 1];
    if (isDynamicPathSegment(last)) {
      parts.pop();
    }

    return parts.length ? `/${parts.join('/')}` : '/';
  }

  /**
   * 从 URL 或 aliasKey 片段解析 pathname 并规范化
   * @param {string} pathOrUrl 如 `/api/user` 或 `http://host/api/user`
   * @returns {string|null}
   */
  function extractNormalizedPathFromKeyPart(pathOrUrl) {
    const s = String(pathOrUrl || '').trim();
    if (!s) return null;

    if (/^https?:\/\//i.test(s)) {
      try {
        return normalizePathnameForAlias(new URL(s).pathname);
      } catch {
        return null;
      }
    }

    if (s.startsWith('/')) {
      return normalizePathnameForAlias(s);
    }

    return null;
  }

  /**
   * 解析 aliasKey → { method, pathname }（pathname 已规范化）
   * @param {string} key
   * @returns {{ method: string, pathname: string }|null}
   */
  function parseAliasKey(key) {
    const m = HTTP_METHOD_RE.exec(String(key || '').trim());
    if (!m) return null;

    const method = m[1].toUpperCase();
    const pathname = extractNormalizedPathFromKeyPart(m[2].trim());
    if (!pathname) return null;

    return { method, pathname };
  }

  /**
   * 生成接口别名键：METHOD + 规范化路径（**不含 origin / IP**）
   * 例：GET http://192.168.11.21:8080/system/user/getInfo → GET /system/user/getInfo
   * 例：DELETE http://host/vsp-metadata/datasets/119 → DELETE /vsp-metadata/datasets
   * @param {string} method
   * @param {string} url
   * @returns {string}
   */
  function buildAliasKey(method, url) {
    const m = (method || 'GET').toUpperCase();
    const raw = String(url || '').trim();
    try {
      const u = /^https?:\/\//i.test(raw) || /^chrome-extension:\/\//i.test(raw)
        ? new URL(raw)
        : new URL(raw, 'http://alias.local');
      const normalizedPath = canonicalizePathnameForAlias(u.pathname);
      return `${m} ${normalizedPath}`;
    } catch {
      return `${m} ${raw}`;
    }
  }

  /**
   * 旧版别名键（含 origin + 完整 pathname）— 仅作文档/迁移参考
   * @deprecated 查找时通过 parseAliasKey 按路径匹配，无需单独构造
   */
  function buildLegacyAliasKey(method, url) {
    try {
      const u = new URL(url);
      return `${(method || 'GET').toUpperCase()} ${u.origin}${u.pathname}`;
    } catch {
      return `${(method || 'GET').toUpperCase()} ${url}`;
    }
  }

  /**
   * 当前请求对应的规范化路径
   * @param {string} method
   * @param {string} url
   * @returns {{ method: string, pathname: string }|null}
   */
  function getAliasMatchIdentity(method, url) {
    try {
      const u = new URL(url);
      return {
        method: (method || 'GET').toUpperCase(),
        pathname: canonicalizePathnameForAlias(u.pathname)
      };
    } catch {
      return null;
    }
  }

  /**
   * 路径是否可视为同一接口（精确相等，或一方为另一方的路径后缀）
   * 例：/dev-api/system/dict/data/list ↔ /system/dict/data/list（代理前缀差异）
   * @param {string} requestPathname
   * @param {string} aliasPathname
   * @returns {boolean}
   */
  function pathnamesAliasCompatible(requestPathname, aliasPathname) {
    if (requestPathname === aliasPathname) return true;
    if (!aliasPathname || aliasPathname === '/') return false;

    function endsAtSegmentBoundary(full, suffix) {
      if (full.length < suffix.length || !full.endsWith(suffix)) return false;
      if (full.length === suffix.length) return true;
      return full[full.length - suffix.length - 1] === '/';
    }

    return (
      endsAtSegmentBoundary(requestPathname, aliasPathname) ||
      endsAtSegmentBoundary(aliasPathname, requestPathname)
    );
  }

  /**
   * 从别名表查找：优先精确键；回退按路径后缀匹配（代理前缀 / 旧键格式）
   * @param {Record<string, string>} aliases
   * @param {string} method
   * @param {string} url
   * @returns {{ aliasKey: string, alias: string }}
   */
  function lookupAlias(aliases, method, url) {
    const aliasKey = buildAliasKey(method, url);
    const map = aliases || {};
    if (map[aliasKey]) {
      return { aliasKey, alias: map[aliasKey] };
    }

    const identity = getAliasMatchIdentity(method, url);
    if (!identity) {
      return { aliasKey, alias: '' };
    }

    let best = null;
    let bestPathLen = -1;

    for (const [k, v] of Object.entries(map)) {
      if (!v) continue;
      const parsed = parseAliasKey(k);
      if (!parsed || parsed.method !== identity.method) continue;

      if (parsed.pathname === identity.pathname) {
        return { aliasKey, alias: v };
      }

      const aliasCanonical = canonicalizePathnameForAlias(parsed.pathname);
      if (aliasCanonical === identity.pathname) {
        return { aliasKey, alias: v };
      }

      if (!pathnamesAliasCompatible(identity.pathname, aliasCanonical)) continue;

      const pathLen = aliasCanonical.length;
      if (pathLen > bestPathLen) {
        bestPathLen = pathLen;
        best = v;
      }
    }

    if (best) {
      return { aliasKey, alias: best };
    }

    return { aliasKey, alias: '' };
  }

  /**
   * 将别名映射应用到内存中的请求记录（导入别名或刷新后）
   * @param {Array<object>} records
   * @param {Record<string, string>} aliases
   */
  function applyAliasesToRecords(records, aliases) {
    if (!Array.isArray(records)) return;
    records.forEach((rec) => {
      if (!rec || !rec.url) return;
      const { aliasKey, alias } = lookupAlias(aliases, rec.method, rec.url);
      rec.aliasKey = aliasKey;
      rec.alias = alias;
    });
  }

  /**
   * 从 URL 提取显示用短名称（路径最后一段）
   * @param {string} url
   * @returns {string}
   */
  function extractDisplayName(url) {
    try {
      const u = new URL(url);
      const parts = u.pathname.split('/').filter(Boolean);
      if (parts.length) return decodeURIComponent(parts[parts.length - 1]);
      return u.host || url;
    } catch {
      const parts = String(url).split('/').filter(Boolean);
      return parts.length ? parts[parts.length - 1] : url;
    }
  }

  /**
   * 从 URL 提取路径（不含 query），用于表格 Path 列
   * @param {string} url
   * @returns {string}
   */
  function extractUrlPath(url) {
    try {
      const u = new URL(url);
      const p = u.pathname || '/';
      return decodeURIComponent(p);
    } catch {
      const s = String(url);
      const q = s.indexOf('?');
      const base = q >= 0 ? s.slice(0, q) : s;
      const m = base.match(/^[a-z]+:\/\/[^/]+(\/[^#]*)?/i);
      if (m && m[1]) {
        try {
          return decodeURIComponent(m[1]);
        } catch {
          return m[1];
        }
      }
      return '/';
    }
  }

  /** @returns {Promise<Record<string, string>>} */
  function loadAliases() {
    return new Promise((resolve) => {
      chrome.storage.local.get([STORAGE_KEY], (result) => {
        resolve(result[STORAGE_KEY] || {});
      });
    });
  }

  /**
   * 保存别名（按 METHOD + 路径）；清理同接口的旧键（含不同 IP 的 origin 键）
   * @param {string} method
   * @param {string} url
   * @param {string} alias
   */
  function saveAliasForRequest(method, url, alias) {
    const key = buildAliasKey(method, url);
    const identity = getAliasMatchIdentity(method, url);

    return loadAliases().then((map) => {
      const trimmed = (alias || '').trim();

      if (identity) {
        const canonicalRequest = identity.pathname;
        Object.keys(map).forEach((k) => {
          const parsed = parseAliasKey(k);
          if (!parsed || parsed.method !== identity.method) return;
          const canonicalKey = canonicalizePathnameForAlias(parsed.pathname);
          if (
            canonicalKey === canonicalRequest ||
            pathnamesAliasCompatible(canonicalRequest, canonicalKey)
          ) {
            delete map[k];
          }
        });
      }

      if (trimmed) {
        map[key] = trimmed;
      } else {
        delete map[key];
      }

      return new Promise((resolve) => {
        chrome.storage.local.set({ [STORAGE_KEY]: map }, () => resolve(map));
      });
    });
  }

  /**
   * 按 aliasKey 保存（兼容旧调用；新逻辑请用 saveAliasForRequest）
   * @param {string} key
   * @param {string} alias
   */
  function saveAlias(key, alias) {
    return loadAliases().then((map) => {
      const trimmed = (alias || '').trim();
      if (trimmed) {
        map[key] = trimmed;
      } else {
        delete map[key];
      }
      return new Promise((resolve) => {
        chrome.storage.local.set({ [STORAGE_KEY]: map }, () => resolve(map));
      });
    });
  }

  const DEFAULT_SIDEBAR_WIDTH = 220;
  const MIN_SIDEBAR_WIDTH = 160;
  const MAX_SIDEBAR_WIDTH = 600;

  /** @returns {Promise<{ preserveLog: boolean, viewMode: string, sidebarWidth: number }>} */
  function loadSettings() {
    return new Promise((resolve) => {
      chrome.storage.local.get([SETTINGS_KEY], (result) => {
        const s = result[SETTINGS_KEY] || {};
        let sidebarWidth = parseInt(s.sidebarWidth, 10);
        if (isNaN(sidebarWidth)) sidebarWidth = DEFAULT_SIDEBAR_WIDTH;
        sidebarWidth = Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, sidebarWidth));
        resolve({
          preserveLog: !!s.preserveLog,
          viewMode: s.viewMode || 'table',
          sidebarWidth,
          resourceFilter: s.resourceFilter || 'all',
          columnWidths: s.columnWidths || {},
          visibleColumns: s.visibleColumns || null,
          sortColumn: s.sortColumn || null,
          sortDirection: s.sortDirection || null,
          bodySubTab: ['preview', 'raw', 'replay'].includes(s.bodySubTab) ? s.bodySubTab : 'preview',
          /** 全字匹配（URL 过滤与 JSON 节点搜索共用） */
          wholeWordMatch: !!s.wholeWordMatch,
          /** 开发代理前缀（Vite 等），导出 JSON 字段名为 proxy */
          proxyPrefix: normalizeProxyPrefix(s.proxyPrefix),
          /** JSON Preview：树形 / 表格（有对象数组时可用） */
          jsonPreviewMode: s.jsonPreviewMode === 'table' ? 'table' : 'tree'
        });
      });
    });
  }

  global.NeStorageDefaults = {
    DEFAULT_SIDEBAR_WIDTH,
    MIN_SIDEBAR_WIDTH,
    MAX_SIDEBAR_WIDTH
  };

  /** @param {object} partial */
  function saveSettings(partial) {
    return loadSettings().then((current) => {
      const next = { ...current, ...partial };
      return new Promise((resolve) => {
        chrome.storage.local.set({ [SETTINGS_KEY]: next }, () => resolve(next));
      });
    });
  }

  /**
   * 批量合并导入别名
   * @param {Record<string, string>} imported
   */
  function mergeAliases(imported) {
    return loadAliases().then((map) => {
      Object.entries(imported || {}).forEach(([key, val]) => {
        const trimmed = (val || '').trim();
        if (trimmed) map[key] = trimmed;
        else delete map[key];
      });
      return new Promise((resolve) => {
        chrome.storage.local.set({ [STORAGE_KEY]: map }, () => resolve(map));
      });
    });
  }

  global.NeStorage = {
    buildAliasKey,
    buildLegacyAliasKey,
    parseAliasKey,
    lookupAlias,
    applyAliasesToRecords,
    normalizePathnameForAlias,
    canonicalizePathnameForAlias,
    normalizeProxyPrefix,
    setAliasProxyPrefix,
    getAliasProxyPrefix,
    stripProxyPrefix,
    isDynamicPathSegment,
    extractDisplayName,
    extractUrlPath,
    loadAliases,
    saveAlias,
    saveAliasForRequest,
    mergeAliases,
    loadSettings,
    saveSettings
  };
})(typeof window !== 'undefined' ? window : self);
