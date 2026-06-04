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

    // 1. 顶层 aliases 对象（键规范化为 METHOD + 去 ID 路径）
    if (json.aliases && typeof json.aliases === 'object' && !Array.isArray(json.aliases)) {
      mergeAliasObject(map, json.aliases, buildAliasKey);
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
          const normKey = normalizeImportAliasKey(k, buildAliasKey);
          map[normKey] = v.trim();
        }
      });
    }

    return map;
  }

  /**
   * 将导入键规范化为 buildAliasKey 格式（兼容带末尾 ID 的旧键）
   * @param {string} key 如 "DELETE https://host/vsp-metadata/datasets/117"
   * @param {function(string, string): string} buildAliasKey
   */
  function normalizeImportAliasKey(key, buildAliasKey) {
    const m = HTTP_KEY_RE.exec(String(key).trim());
    if (!m) return key;
    const method = m[1];
    const url = key.slice(m[0].length).trim();
    return buildAliasKey(method, url);
  }

  function mergeAliasObject(target, source, buildAliasKey) {
    Object.entries(source).forEach(([k, v]) => {
      if (typeof v === 'string' && v.trim()) {
        const normKey = buildAliasKey ? normalizeImportAliasKey(k, buildAliasKey) : k;
        target[normKey] = v.trim();
      }
    });
  }

  global.NeImportAliases = {
    extractAliasesFromImport
  };
})(typeof window !== 'undefined' ? window : self);
