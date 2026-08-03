/**
 * JSON 树节点右键菜单：复制 Key / Value / Key+Value、格式化复制、弹窗查看
 */
(function (global) {
  const { tryParseJson, looksLikeJsonString } = global.NeUtils;

  let menuEl = null;

  function getPopupStackLevel() {
    return document.querySelectorAll('.jt-popup-overlay').length;
  }

  function menuZIndex() {
    return 10001 + getPopupStackLevel() * 10;
  }

  function ensureMenu() {
    if (menuEl) return menuEl;
    menuEl = document.createElement('div');
    menuEl.className = 'json-ctx-menu';
    menuEl.hidden = true;
    document.body.appendChild(menuEl);
    document.addEventListener('click', hideMenu);
    document.addEventListener('contextmenu', (e) => {
      if (menuEl.contains(e.target)) return;
      if (e.target.closest('.jt-leaf, .jt-summary, .jt-data-table td')) return;
      hideMenu();
    });
    return menuEl;
  }

  function hideMenu() {
    if (menuEl) menuEl.hidden = true;
  }

  function copyText(text) {
    navigator.clipboard.writeText(text == null ? '' : String(text));
  }

  function valueToCopyString(value) {
    if (value === null) return 'null';
    if (value === undefined) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  }

  function valueToDisplayPair(key, value) {
    if (typeof value === 'string') return `${key}: "${value}"`;
    return `${key}: ${valueToCopyString(value)}`;
  }

  function isComplexValue(value) {
    if (value !== null && typeof value === 'object') return true;
    if (typeof value === 'string' && looksLikeJsonString(value)) {
      return tryParseJson(value) !== null;
    }
    return false;
  }

  function resolvePopupData(value) {
    if (value !== null && typeof value === 'object') return value;
    if (typeof value === 'string' && looksLikeJsonString(value)) {
      return tryParseJson(value);
    }
    return null;
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {string} key
   * @param {*} value
   */
  function showJsonNodeContextMenu(x, y, key, value) {
    const menu = ensureMenu();
    menu.innerHTML = '';

    const addItem = (label, onClick) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'json-ctx-item';
      btn.textContent = label;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        hideMenu();
        onClick();
      });
      menu.appendChild(btn);
    };

    addItem('复制 Key', () => copyText(key));
    addItem('复制 Value', () => copyText(valueToCopyString(value)));
    addItem('复制 Key 和 Value', () => copyText(valueToDisplayPair(key, value)));

    const popupData = resolvePopupData(value);
    if (popupData !== null) {
      addItem('复制格式化后的值', () =>
        copyText(JSON.stringify(popupData, null, 2))
      );
      addItem('查看格式化后的值', () => {
        if (global.showJsonPopup) global.showJsonPopup(key || 'data', popupData);
      });
    }

    menu.hidden = false;
    menu.style.zIndex = String(menuZIndex());
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;

    const rect = menu.getBoundingClientRect();
    if (rect.right > window.innerWidth) {
      menu.style.left = `${Math.max(0, x - rect.width)}px`;
    }
    if (rect.bottom > window.innerHeight) {
      menu.style.top = `${Math.max(0, y - rect.height)}px`;
    }
  }

  /**
   * 为 JSON 树行绑定右键菜单（叶子行与 Object/Array 行）
   */
  function bindJsonRowContextMenu(rowEl, key, value) {
    rowEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      showJsonNodeContextMenu(e.clientX, e.clientY, key, value);
    });
  }

  /** @deprecated 使用 bindJsonRowContextMenu */
  function bindJsonLeafContextMenu(lineEl, key, value) {
    bindJsonRowContextMenu(lineEl, key, value);
  }

  global.NeJsonContextMenu = {
    showJsonNodeContextMenu,
    bindJsonRowContextMenu,
    bindJsonLeafContextMenu,
    hideMenu,
    isComplexValue,
    resolvePopupData,
    valueToCopyString
  };
})(typeof window !== 'undefined' ? window : self);
