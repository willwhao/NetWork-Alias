/**
 * 表格列定义：列宽、显示/隐藏、渲染单元格
 */
(function (global) {
  /** @type {Array<{id:string,label:string,defaultWidth:number,minWidth:number,sortType:string,openSplit?:boolean}>} */
  const TABLE_COLUMNS = [
    { id: 'name', label: '名称', defaultWidth: 120, minWidth: 64, sortType: 'string', openSplit: true },
    { id: 'path', label: 'Path', defaultWidth: 240, minWidth: 120, sortType: 'string' },
    { id: 'alias', label: '别名', defaultWidth: 120, minWidth: 64, sortType: 'string' },
    { id: 'status', label: '状态码', defaultWidth: 72, minWidth: 52, sortType: 'number' },
    { id: 'bizCode', label: '业务码', defaultWidth: 160, minWidth: 80, sortType: 'string' },
    { id: 'parser', label: '解析器', defaultWidth: 72, minWidth: 52, sortType: 'string' },
    { id: 'startTime', label: '请求发起时间', defaultWidth: 168, minWidth: 100, sortType: 'time' },
    { id: 'duration', label: '耗时', defaultWidth: 80, minWidth: 56, sortType: 'number' },
    { id: 'mime', label: '响应媒体类型', defaultWidth: 140, minWidth: 80, sortType: 'string' },
    { id: 'size', label: '响应数据大小', defaultWidth: 100, minWidth: 72, sortType: 'number' }
  ];

  const DEFAULT_SORT_COLUMN = null;

  const DEFAULT_VISIBLE_COLUMNS = TABLE_COLUMNS.map((c) => c.id);

  /**
   * 合并默认列宽与用户保存的列宽
   * @param {Record<string, number>} [saved]
   */
  function mergeColumnWidths(saved) {
    const widths = {};
    TABLE_COLUMNS.forEach((col) => {
      const w = saved && saved[col.id];
      widths[col.id] =
        typeof w === 'number' && w >= col.minWidth ? w : col.defaultWidth;
    });
    return widths;
  }

  /**
   * 规范化可见列列表（至少保留一列，默认保证有 name）
   * @param {string[]} [saved]
   */
  function normalizeVisibleColumns(saved) {
    const valid = new Set(TABLE_COLUMNS.map((c) => c.id));
    let list = (saved || []).filter((id) => valid.has(id));
    if (!list.length) list = [...DEFAULT_VISIBLE_COLUMNS];
    // 名称列建议保留；Path 等其余列可通过表头右键自由显隐
    if (!list.includes('name')) list.unshift('name');
    return list;
  }

  function getColumnById(id) {
    return TABLE_COLUMNS.find((c) => c.id === id);
  }

  /**
   * 获取列排序用的值
   * @param {object} record
   * @param {string} colId
   */
  function getSortValue(record, colId) {
    switch (colId) {
      case 'name':
        return (record.name || '').toLowerCase();
      case 'path':
        return (record.path || '').toLowerCase();
      case 'alias':
        return (record.alias || '').toLowerCase();
      case 'status':
        return Number(record.status) || 0;
      case 'bizCode':
        if (record.bizOk === false) {
          return (record.bizMsg || String(record.bizCode ?? '')).toLowerCase();
        }
        return record.bizCode != null ? String(record.bizCode) : '';
      case 'parser':
        return (record.parser || '').toLowerCase();
      case 'startTime':
        return record.startTime || 0;
      case 'duration':
        return record.duration || 0;
      case 'mime':
        return (record.mime || '').toLowerCase();
      case 'size':
        return record.size || 0;
      default:
        return '';
    }
  }

  global.NeTableColumns = {
    TABLE_COLUMNS,
    DEFAULT_VISIBLE_COLUMNS,
    DEFAULT_SORT_COLUMN,
    mergeColumnWidths,
    normalizeVisibleColumns,
    getColumnById,
    getSortValue
  };
})(typeof window !== 'undefined' ? window : self);
