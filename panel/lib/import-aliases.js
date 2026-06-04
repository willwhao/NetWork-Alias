/**
 * 从多种导出 JSON 格式中提取别名映射（修复仅改 records 后导入失败）
 */
(function (global) {
  const HTTP_KEY_RE = /^(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)\s+/i;

  /**
   * @param {object} json 解析后的 JSON
   * @param {function(string, string): string} buildAliasKey
   * @returns {Record<string, string>}
   */
  function extractAliasesFromImport(json, buildAliasKey) {
    const map = {};
    if (!json || typeof json !== 'object' || Array.isArray(json)) {
      return map;
    }

    // 1. 顶层 aliases 对象
    if (json.aliases && typeof json.aliases === 'object' && !Array.isArray(json.aliases)) {
      mergeAliasObject(map, json.aliases);
    }

    // 2. records 数组（导出后改 alias 再导入 — records 覆盖 aliases）
    if (Array.isArray(json.records)) {
      json.records.forEach((r) => {
        if (!r || typeof r !== 'object') return;
        let key = r.aliasKey;
        if (!key && r.url) {
          key = buildAliasKey(r.method || 'GET', r.url);
        }
        const alias = r.alias;
        if (key && typeof alias === 'string' && alias.trim()) {
          map[key] = alias.trim();
        }
      });
    }

    // 3. 纯别名映射文件 { "GET https://.../api": "说明" }
    const metaKeys = new Set([
      'aliases',
      'records',
      'exportedAt',
      'version',
      'name',
      'description'
    ]);
    const rootKeys = Object.keys(json);
    const hasHttpKeys = rootKeys.some((k) => HTTP_KEY_RE.test(k));
    if (hasHttpKeys && !Array.isArray(json.records)) {
      rootKeys.forEach((k) => {
        if (metaKeys.has(k)) return;
        const v = json[k];
        if (HTTP_KEY_RE.test(k) && typeof v === 'string' && v.trim()) {
          map[k] = v.trim();
        }
      });
    }

    return map;
  }

  function mergeAliasObject(target, source) {
    Object.entries(source).forEach(([k, v]) => {
      if (typeof v === 'string' && v.trim()) {
        target[k] = v.trim();
      }
    });
  }

  global.NeImportAliases = {
    extractAliasesFromImport
  };
})(typeof window !== 'undefined' ? window : self);
