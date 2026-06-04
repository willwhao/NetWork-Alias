/**
 * JSON 树节点右键菜单：复制 Key / Value / Key+Value、格式化复制、弹窗查看
 */
(function (global) {
  const { tryParseJson, looksLikeJsonString } = global.NeUtils;

  let menuEl = null;

  function ensureMenu() {
    if (menuEl) return menuEl;
    menuEl = document.createElement('div');
    menuEl.className = 'json-ctx-menu';
    menuEl.hidden = true;
    document.body.appendChild(menuEl);
    document.addEventListener('click', hideMenu);
    document.addEventListener('contextmenu', (e) => {
      if (!menuEl.contains(e.target)) hideMenu();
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

    if (typeof value === 'string' && looksLikeJsonString(value)) {
      const parsed = tryParseJson(value);
      if (parsed !== null) {
        addItem('复制格式化后的值', () =>
          copyText(JSON.stringify(parsed, null, 2))
        );
        addItem('查看格式化后的值', () => {
          if (global.showJsonPopup) global.showJsonPopup(key, parsed);
        });
      }
    }

    menu.hidden = false;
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
   * 为 JSON 树叶子行绑定右键菜单
   */
  function bindJsonLeafContextMenu(lineEl, key, value) {
    lineEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      showJsonNodeContextMenu(e.clientX, e.clientY, key, value);
    });
  }

  global.NeJsonContextMenu = {
    showJsonNodeContextMenu,
    bindJsonLeafContextMenu,
    hideMenu
  };
})(typeof window !== 'undefined' ? window : self);
