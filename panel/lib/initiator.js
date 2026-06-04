/**
 * 调用链（Initiator）：对齐 Chrome Network 的 Request call stack + Request initiator chain
 * 数据来自 HAR _initiator，通过已捕获请求列表向上追溯父级资源（非写死）
 */
(function (global) {
  /**
   * 规范化 URL 用于匹配（去 query、hash）
   */
  function normalizeUrlKey(url) {
    if (!url) return '';
    try {
      const u = new URL(url);
      return `${u.origin}${u.pathname}`;
    } catch {
      return String(url).split('?')[0].split('#')[0];
    }
  }

  function urlsMatch(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    return normalizeUrlKey(a) === normalizeUrlKey(b);
  }

  function normalizeFrame(f) {
    const url = f.url || '';
    let fileName = url;
    try {
      if (url) fileName = decodeURIComponent(url.split('/').pop() || url);
    } catch {
      fileName = url.split('/').pop() || url;
    }
    return {
      functionName: f.functionName || '(anonymous)',
      url,
      fileName,
      lineNumber: f.lineNumber != null ? f.lineNumber : 0,
      columnNumber: f.columnNumber != null ? f.columnNumber : 0,
      scriptId: f.scriptId || ''
    };
  }

  /**
   * 从 _initiator 提取直接发起方脚本/文档 URL
   */
  function getDirectInitiatorUrl(init) {
    if (!init) return null;
    if (init.url) return init.url;
    if (init.stack && init.stack.callFrames && init.stack.callFrames.length) {
      return init.stack.callFrames[0].url || null;
    }
    return null;
  }

  /**
   * 解析调用栈（Request call stack）
   * Chrome：顶部为触发请求的位置（callFrames 顺序）
   */
  function parseCallStack(init) {
    const frames = [];
    if (!init) return frames;

    if (init.stack && Array.isArray(init.stack.callFrames)) {
      init.stack.callFrames.forEach((f) => frames.push(normalizeFrame(f)));
    } else if (init.url) {
      frames.push(
        normalizeFrame({
          functionName: init.type || 'other',
          url: init.url,
          lineNumber: init.lineNumber,
          columnNumber: init.columnNumber
        })
      );
    }
    return frames;
  }

  /**
   * 根据已捕获请求向上追溯，构建 Request initiator chain（URL 树）
   * @param {object} record 当前请求记录
   * @param {Array<object>} allRecords 会话内全部请求
   */
  function buildInitiatorChain(record, allRecords) {
    const chain = [];
    const seenRecordIds = new Set();
    let cur = record;
    let depth = 0;
    const maxDepth = 40;

    while (cur && depth < maxDepth) {
      depth++;
      if (seenRecordIds.has(cur.id)) break;
      seenRecordIds.add(cur.id);

      chain.unshift({
        url: cur.url,
        name: cur.name,
        isCurrent: cur.id === record.id,
        recordId: cur.id,
        synthetic: false
      });

      const init = cur.initiatorRaw;
      if (!init) break;

      const scriptUrl = getDirectInitiatorUrl(init);
      if (!scriptUrl) break;

      const parentRecord = allRecords.find(
        (r) => r.id !== cur.id && urlsMatch(r.url, scriptUrl)
      );

      if (parentRecord) {
        cur = parentRecord;
        continue;
      }

      // 父脚本未作为独立请求出现在列表中（如 inline），仍展示 URL 节点
      if (!chain.some((n) => urlsMatch(n.url, scriptUrl))) {
        chain.unshift({
          url: scriptUrl,
          name: extractFileName(scriptUrl),
          isCurrent: false,
          recordId: null,
          synthetic: true
        });
      }
      break;
    }

    return chain;
  }

  function extractFileName(url) {
    try {
      return decodeURIComponent(url.split('/').pop() || url);
    } catch {
      return url.split('/').pop() || url;
    }
  }

  /**
   * 完整解析：调用栈 + 发起链
   * @param {object} harEntry
   * @param {Array<object>} [allRecords]
   * @param {object} [currentRecord]
   */
  function parseInitiator(harEntry, allRecords, currentRecord) {
    const init = harEntry && harEntry._initiator;
    const record = currentRecord || null;
    const frames = parseCallStack(init);
    const type = (init && init.type) || 'unknown';

    let chain = [];
    if (record && allRecords && allRecords.length) {
      chain = buildInitiatorChain(record, allRecords);
    } else if (record) {
      chain = [{ url: record.url, name: record.name, isCurrent: true, recordId: record.id }];
    }

    const summary = buildSummary(type, frames, init, chain);
    return {
      type,
      frames,
      chain,
      summary,
      hasStack: frames.length > 0,
      hasChain: chain.length > 0
    };
  }

  function buildSummary(type, frames, init, chain) {
    if (frames.length) {
      const top = frames[0];
      const loc =
        top.lineNumber != null
          ? `:${top.lineNumber + 1}:${(top.columnNumber || 0) + 1}`
          : '';
      return `${top.functionName} @ ${top.fileName || 'script'}${loc}`;
    }
    if (chain.length > 1) {
      return `发起链 ${chain.length} 级 · ${type}`;
    }
    if (init && init.url) return `${type} → ${init.url}`;
    return type === 'unknown' ? '无调用链信息' : type;
  }

  /**
   * 在 Sources 中定位源码（DevTools 扩展可用方式）
   */
  function openSourceLocation(frame) {
    if (!frame || !frame.url) return false;
    if (
      frame.url.startsWith('chrome-extension:') ||
      frame.url.startsWith('devtools://') ||
      frame.url.startsWith('blob:')
    ) {
      return false;
    }

    const line = frame.lineNumber != null ? frame.lineNumber : 0;
    const column = frame.columnNumber != null ? frame.columnNumber : 0;

    if (!chrome.devtools || !chrome.devtools.inspectedWindow) return false;

    chrome.devtools.inspectedWindow.eval(
      '(()=>{ debugger; })();',
      {
        frameURL: frame.url,
        lineNumber: line,
        columnNumber: column
      }
    );
    return true;
  }

  function copyFrameLocation(frame) {
    const line = (frame.lineNumber != null ? frame.lineNumber : 0) + 1;
    const col = (frame.columnNumber != null ? frame.columnNumber : 0) + 1;
    const text = `${frame.url}:${line}:${col}`;
    if (global.NeUtils && global.NeUtils.copyToClipboard) {
      global.NeUtils.copyToClipboard(text);
    } else {
      navigator.clipboard.writeText(text);
    }
  }

  /**
   * 渲染 Initiator 视图（对齐 Chrome 两个区块）
   */
  function renderInitiatorView(container, data, options) {
    const opts = options || {};
    container.innerHTML = '';

    if (!data.hasStack && !data.hasChain) {
      const empty = document.createElement('div');
      empty.className = 'initiator-empty';
      empty.textContent =
        '当前请求没有 Initiator 数据。请刷新页面后重新捕获；仅支持通过脚本/XHR 发起的请求。';
      container.appendChild(empty);
      return;
    }

    if (data.hasStack) {
      renderCallStackSection(container, data.frames);
    }

    if (data.hasChain) {
      renderChainSection(container, data.chain, opts.onSelectRecord);
    }

    const tip = document.createElement('div');
    tip.className = 'initiator-tip';
    tip.textContent =
      '数据来自 Chrome DevTools _initiator（实时捕获，非写死）。点击调用栈文件名定位 Sources；点击发起链中的请求可切换选中。';
    container.appendChild(tip);
  }

  function renderSectionTitle(text) {
    const h = document.createElement('div');
    h.className = 'initiator-section-title';
    h.textContent = text;
    return h;
  }

  /** Request call stack */
  function renderCallStackSection(container, frames) {
    container.appendChild(renderSectionTitle('Request call stack'));

    const list = document.createElement('div');
    list.className = 'initiator-stack-list';

    frames.forEach((frame) => {
      const row = document.createElement('div');
      row.className = 'initiator-stack-row';

      const fn = document.createElement('span');
      fn.className = 'initiator-fn';
      fn.textContent = frame.functionName;

      const link = document.createElement('button');
      link.type = 'button';
      link.className = 'initiator-link';
      const lineStr = `:${frame.lineNumber + 1}:${frame.columnNumber + 1}`;
      link.textContent = `${frame.fileName}${lineStr}`;
      link.title = `${frame.url}${lineStr}\n点击：在 Sources 面板定位\n右键：复制路径`;
      link.addEventListener('click', (e) => {
        e.stopPropagation();
        const ok = openSourceLocation(frame);
        if (!ok) copyFrameLocation(frame);
      });
      link.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        copyFrameLocation(frame);
      });

      row.appendChild(fn);
      row.appendChild(document.createTextNode(' '));
      row.appendChild(link);
      list.appendChild(row);
    });

    container.appendChild(list);
  }

  /** Request initiator chain */
  function renderChainSection(container, chain, onSelectRecord) {
    container.appendChild(renderSectionTitle('Request initiator chain'));

    const tree = document.createElement('div');
    tree.className = 'initiator-chain-tree';

    chain.forEach((node, index) => {
      const row = document.createElement('div');
      row.className = 'initiator-chain-row';
      if (node.isCurrent) row.classList.add('current');
      if (node.synthetic) row.classList.add('synthetic');

      const indent = document.createElement('span');
      indent.className = 'initiator-chain-indent';
      indent.textContent = index > 0 ? '↳ ' : '';

      const label = document.createElement('button');
      label.type = 'button';
      label.className = 'initiator-chain-url';
      label.textContent = node.url;
      label.title = node.url;

      if (node.recordId && onSelectRecord) {
        label.addEventListener('click', () => onSelectRecord(node.recordId));
      } else {
        label.disabled = true;
        label.classList.add('disabled');
      }

      row.appendChild(indent);
      row.appendChild(label);
      tree.appendChild(row);
    });

    container.appendChild(tree);
  }

  global.NeInitiator = {
    parseInitiator,
    buildInitiatorChain,
    openSourceLocation,
    renderInitiatorView
  };
})(typeof window !== 'undefined' ? window : self);
