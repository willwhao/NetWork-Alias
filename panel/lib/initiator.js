/**
 * 调用链（Initiator）：对齐 Chrome Network call stack + initiator chain
 */
(function (global) {
  const SKIP_URL_PREFIXES = ['chrome-extension:', 'devtools://', 'blob:', 'data:'];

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

  function isSkippableScriptUrl(url) {
    if (!url) return true;
    return SKIP_URL_PREFIXES.some((p) => url.startsWith(p));
  }

  function extractFileName(url) {
    try {
      return decodeURIComponent(url.split('/').pop() || url);
    } catch {
      return url.split('/').pop() || url;
    }
  }

  function formatDisplayPath(url) {
    if (!url) return 'script';
    try {
      const u = new URL(url);
      const path = decodeURIComponent(u.pathname || '');
      const srcIdx = path.indexOf('/src/');
      if (srcIdx >= 0) return path.slice(srcIdx + 1);
      const nodeIdx = path.indexOf('/node_modules/');
      if (nodeIdx >= 0) return path.slice(nodeIdx + 1);
      return extractFileName(url);
    } catch {
      const noQuery = String(url).split('?')[0];
      const srcIdx = noQuery.indexOf('/src/');
      if (srcIdx >= 0) return noQuery.slice(srcIdx + 1);
      return extractFileName(noQuery);
    }
  }

  function normalizeFrame(f) {
    const url = f.url || '';
    const lineNumber = f.lineNumber != null ? f.lineNumber : 0;
    const columnNumber = f.columnNumber != null ? f.columnNumber : 0;
    return {
      functionName: f.functionName || '(anonymous)',
      url,
      fileName: extractFileName(url),
      displayPath: formatDisplayPath(url),
      lineNumber,
      columnNumber,
      lineDisplay: lineNumber + 1,
      columnDisplay: columnNumber + 1,
      scriptId: f.scriptId || ''
    };
  }

  function formatFrameLocationLabel(frame) {
    const file = frame.displayPath || frame.fileName || 'script';
    return `${file}:${frame.lineDisplay}:${frame.columnDisplay}`;
  }

  function getDirectInitiatorUrl(init) {
    if (!init) return null;
    if (init.url) return init.url;
    if (init.stack && init.stack.callFrames && init.stack.callFrames.length) {
      return init.stack.callFrames[0].url || null;
    }
    return null;
  }

  function isLibraryFrame(f) {
    const url = (f && f.url) || '';
    if (!url) return false;
    return (
      url.includes('node_modules') ||
      url.includes('/.vite/deps/') ||
      /axios|xhr\.js|fetch\.js/i.test(url)
    );
  }

  function dedupeRawFrames(frames) {
    const out = [];
    const seen = new Set();
    (frames || []).forEach((f) => {
      const key = `${f.url}|${f.lineNumber}|${f.columnNumber}|${f.functionName}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push(f);
    });
    return out;
  }

  /** 展开 stack + parent 异步链 */
  function extractCallStackRawFrames(init) {
    const layers = [];
    let cur = init && init.stack;
    let depth = 0;
    while (cur && depth < 30) {
      depth++;
      if (cur.callFrames && cur.callFrames.length) layers.push(cur);
      cur = cur.parent || null;
    }

    const userFrames = [];
    layers.forEach((layer) => {
      layer.callFrames.forEach((f) => {
        if (!isSkippableScriptUrl(f.url) && !isLibraryFrame(f)) {
          userFrames.push(f);
        }
      });
    });

    if (!userFrames.length) {
      layers.forEach((layer) => {
        layer.callFrames.forEach((f) => {
          if (!isSkippableScriptUrl(f.url)) userFrames.push(f);
        });
      });
    }

    return dedupeRawFrames(userFrames);
  }

  function parseCallStack(init) {
    const raw = extractCallStackRawFrames(init);
    if (raw.length) return raw.map(normalizeFrame);
    if (init && init.url && !isSkippableScriptUrl(init.url)) {
      return [normalizeFrame({
        functionName: init.type || 'other',
        url: init.url,
        lineNumber: init.lineNumber,
        columnNumber: init.columnNumber
      })];
    }
    return [];
  }

  function formatChainNodeDisplay(frame) {
    const path = formatDisplayPath(frame.url);
    if (frame.lineDisplay > 0) return `${path}:${frame.lineDisplay}`;
    return path;
  }

  function buildScriptChainFromStack(frames) {
    const nodes = [];
    const seen = new Set();
    (frames || []).forEach((frame) => {
      const key = normalizeUrlKey(frame.url);
      if (!key || seen.has(key) || isLibraryFrame(frame)) return;
      seen.add(key);
      nodes.push({
        url: frame.url,
        display: formatChainNodeDisplay(frame),
        lineNumber: frame.lineNumber,
        columnNumber: frame.columnNumber,
        isScript: true,
        isCurrent: false,
        recordId: null,
        synthetic: true
      });
    });
    return nodes;
  }

  function buildInitiatorChain(record, allRecords, frames) {
    const chain = [];
    const seenKeys = new Set();
    const pushNode = (node) => {
      const key = `${normalizeUrlKey(node.url)}|${node.recordId || ''}`;
      if (!key || seenKeys.has(key)) return;
      seenKeys.add(key);
      chain.push(node);
    };

    const networkNodes = [];
    const seenRecordIds = new Set();
    let cur = record;
    let depth = 0;

    while (cur && depth < 40) {
      depth++;
      if (seenRecordIds.has(cur.id)) break;
      seenRecordIds.add(cur.id);
      networkNodes.unshift({
        url: cur.url,
        display: cur.url.split('?')[0],
        name: cur.name,
        isCurrent: cur.id === record.id,
        recordId: cur.id,
        synthetic: false,
        isScript: false
      });
      const init = cur.initiatorRaw;
      if (!init) break;
      const scriptUrl = getDirectInitiatorUrl(init);
      if (!scriptUrl) break;
      const parentRecord = allRecords.find((r) => r.id !== cur.id && urlsMatch(r.url, scriptUrl));
      if (parentRecord) { cur = parentRecord; continue; }
      if (!networkNodes.some((n) => urlsMatch(n.url, scriptUrl))) {
        networkNodes.unshift({
          url: scriptUrl,
          display: scriptUrl.split('?')[0],
          name: extractFileName(scriptUrl),
          isCurrent: false,
          recordId: null,
          synthetic: true,
          isScript: false
        });
      }
      break;
    }

    const docNode = networkNodes.find((n) => !n.isCurrent && !/\.(ts|js|vue)(\?|$)/i.test(n.url));
    if (docNode) pushNode(docNode);
    networkNodes.forEach((n) => {
      if (n === docNode || n.isCurrent) return;
      if (n.isScript && isLibraryFrame({ url: n.url })) return;
      pushNode(n);
    });
    buildScriptChainFromStack(frames || []).forEach((n) => pushNode(n));
    const currentNode = networkNodes.find((n) => n.isCurrent);
    if (currentNode) pushNode(currentNode);
    return chain;
  }

  function parseInitiator(harEntry, allRecords, currentRecord) {
    const init = harEntry && harEntry._initiator;
    const record = currentRecord || null;
    const frames = parseCallStack(init);
    const type = (init && init.type) || 'unknown';
    let chain = [];
    if (record && allRecords && allRecords.length) {
      chain = buildInitiatorChain(record, allRecords, frames);
    } else if (record) {
      chain = [{ url: record.url, display: record.url, name: record.name, isCurrent: true, recordId: record.id, synthetic: false, isScript: false }];
    }
    return {
      type,
      frames,
      chain,
      summary: buildSummary(type, frames, init, chain),
      hasStack: frames.length > 0,
      hasChain: chain.length > 0
    };
  }

  function buildSummary(type, frames, init, chain) {
    if (frames.length) {
      const top = frames[0];
      return `${top.functionName} @ ${formatFrameLocationLabel(top)}`;
    }
    if (chain.length > 1) return `发起链 ${chain.length} 级 · ${type}`;
    if (init && init.url) return `${type} → ${init.url}`;
    return type === 'unknown' ? '无调用链信息' : type;
  }

  function matchResourceUrl(targetUrl, resources) {
    if (!targetUrl || !resources || !resources.length) return null;
    const exact = resources.find((r) => r.url === targetUrl);
    if (exact) return exact.url;
    const key = normalizeUrlKey(targetUrl);
    const byPath = resources.find((r) => normalizeUrlKey(r.url) === key);
    if (byPath) return byPath.url;
    const file = extractFileName(targetUrl);
    const byName = resources.find((r) => extractFileName(r.url) === file);
    return byName ? byName.url : null;
  }

  function openSourceLocation(frame, done) {
    if (!frame || !frame.url || isSkippableScriptUrl(frame.url)) {
      if (done) done(false);
      return false;
    }
    if (!chrome.devtools || !chrome.devtools.panels || !chrome.devtools.panels.openResource) {
      if (done) done(false);
      return false;
    }

    const line = frame.lineNumber != null ? frame.lineNumber : 0;
    const column = frame.columnNumber != null ? frame.columnNumber : 0;

    const tryOpen = (resourceUrl) => {
      chrome.devtools.panels.openResource(resourceUrl, line, column, () => {
        if (done) done(true);
      });
    };

    if (chrome.devtools.inspectedWindow && chrome.devtools.inspectedWindow.getResources) {
      chrome.devtools.inspectedWindow.getResources((resources) => {
        const matched = matchResourceUrl(frame.url, resources) || frame.url;
        tryOpen(matched);
      });
    } else {
      tryOpen(frame.url);
    }
    return true;
  }

  function copyFrameLocation(frame) {
    const text = `${frame.url}:${frame.lineDisplay}:${frame.columnDisplay}`;
    if (global.NeUtils && global.NeUtils.copyToClipboard) {
      global.NeUtils.copyToClipboard(text);
    } else {
      navigator.clipboard.writeText(text);
    }
  }

  function renderInitiatorView(container, data, options) {
    const opts = options || {};
    container.innerHTML = '';
    if (!data.hasStack && !data.hasChain) {
      const empty = document.createElement('div');
      empty.className = 'initiator-empty';
      empty.textContent = '当前请求没有 Initiator 数据。请刷新页面后重新捕获。';
      container.appendChild(empty);
      return;
    }
    if (data.hasStack) renderCallStackSection(container, data.frames);
    if (data.hasChain) renderChainSection(container, data.chain, opts.onSelectRecord);
    const tip = document.createElement('div');
    tip.className = 'initiator-tip';
    tip.textContent = '点击调用栈定位 Sources；点击发起链中的请求可切换选中。';
    container.appendChild(tip);
  }

  function renderSectionTitle(text) {
    const h = document.createElement('div');
    h.className = 'initiator-section-title';
    h.textContent = text;
    return h;
  }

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
      const label = formatFrameLocationLabel(frame);
      link.textContent = label;
      link.title = `${frame.url}:${frame.lineDisplay}:${frame.columnDisplay}\n点击：Sources 定位\n右键：复制`;
      link.addEventListener('click', (e) => {
        e.stopPropagation();
        openSourceLocation(frame, (ok) => { if (!ok) copyFrameLocation(frame); });
      });
      link.addEventListener('contextmenu', (e) => { e.preventDefault(); copyFrameLocation(frame); });
      row.appendChild(fn);
      row.appendChild(document.createTextNode(' '));
      row.appendChild(link);
      list.appendChild(row);
    });
    container.appendChild(list);
  }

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
      label.textContent = node.display || node.url;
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
