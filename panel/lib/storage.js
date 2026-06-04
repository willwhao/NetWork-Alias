/**
 * 别名持久化：使用 chrome.storage.local
 * 键为「方法 + URL 路径（不含动态 query 时可配置）」的稳定标识
 */
(function (global) {
  const STORAGE_KEY = 'networkExplorerAliases';
  const SETTINGS_KEY = 'networkExplorerSettings';

  /**
   * 生成接口唯一键，用于别名映射
   * 默认使用 METHOD + pathname，忽略 query，便于同一接口复用别名
   * @param {string} method
   * @param {string} url
   * @returns {string}
   */
  function buildAliasKey(method, url) {
    try {
      const u = new URL(url);
      return `${(method || 'GET').toUpperCase()} ${u.origin}${u.pathname}`;
    } catch {
      return `${(method || 'GET').toUpperCase()} ${url}`;
    }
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
          bodySubTab: s.bodySubTab || 'preview',
          /** 全字匹配（URL 过滤与 JSON 节点搜索共用） */
          wholeWordMatch: !!s.wholeWordMatch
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
    extractDisplayName,
    extractUrlPath,
    loadAliases,
    saveAlias,
    mergeAliases,
    loadSettings,
    saveSettings
  };
})(typeof window !== 'undefined' ? window : self);
