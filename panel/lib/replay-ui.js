/**
 * 重发 UI：只读展示 + 编辑切换 + 重新发送按钮
 */
(function (global) {
  const { HTTP_METHODS, buildUrlFromDraft, applyUrlToDraft } = global.NeReplayDraft || {};

  function createResendButton(opts) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'body-action-btn replay-resend-btn';
    btn.textContent = '重新发送';
    btn.title = '使用当前 Method / 参数 / 请求头在页面中重新发送';

    const syncBusy = () => {
      const busy = opts.isInFlight ? opts.isInFlight() : false;
      btn.disabled = busy;
      if (!busy && btn.textContent === '发送中…') btn.textContent = '重新发送';
    };

    btn.addEventListener('click', async () => {
      if (!opts.getDraft || !opts.onResend) return;
      if (opts.isInFlight && opts.isInFlight()) return;
      btn.disabled = true;
      const prev = btn.textContent;
      btn.textContent = '发送中…';
      try {
        await opts.onResend(opts.getDraft());
      } finally {
        if (!(opts.isInFlight && opts.isInFlight())) {
          btn.disabled = false;
          btn.textContent = prev;
        }
      }
    });

    syncBusy();
    btn._syncReplayBusy = syncBusy;
    return btn;
  }

  function collectRows(bodyEl) {
    const out = {};
    bodyEl.querySelectorAll('.replay-kv-row').forEach((row) => {
      const inputs = row.querySelectorAll('.replay-kv-input');
      const name = (inputs[0] && inputs[0].value.trim()) || '';
      const value = inputs[1] ? inputs[1].value : '';
      if (name) out[name] = value;
    });
    return out;
  }

  /**
   * 仅编辑态（存在输入控件）时写回草稿，避免只读视图清空参数
   */
  function flushDraftFromDom(draft, rootEl) {
    if (!draft || !rootEl) return draft;

    rootEl.querySelectorAll('.replay-edit-section[data-replay-field]').forEach((section) => {
      const field = section.dataset.replayField;
      const kvBody = section.querySelector('.replay-kv-body');
      if (kvBody && kvBody.querySelector('.replay-kv-row')) {
        const rows = collectRows(kvBody);
        if (field === 'query') draft.queryParams = rows;
        else if (field === 'headers') draft.headers = rows;
      }
      const ta = section.querySelector('.replay-body-textarea');
      if (ta && field === 'body') draft.body = ta.value;
    });

    const methodSel = rootEl.querySelector('.general-method-select');
    if (methodSel) draft.method = methodSel.value;

    const urlInput = rootEl.querySelector('.replay-url-input');
    if (urlInput && applyUrlToDraft) applyUrlToDraft(draft, urlInput.value);

    return draft;
  }

  function renderReadonlyKeyValues(parent, rows, emptyHint) {
    parent.innerHTML = '';
    const entries = Object.entries(rows || {});
    if (!entries.length) {
      const empty = document.createElement('div');
      empty.className = 'replay-kv-empty';
      empty.textContent = emptyHint || '（无）';
      parent.appendChild(empty);
      return;
    }
    const grid = document.createElement('div');
    grid.className = 'replay-readonly-kv';
    entries.forEach(([key, value]) => {
      const row = document.createElement('div');
      row.className = 'replay-readonly-row';
      const keyEl = document.createElement('span');
      keyEl.className = 'replay-readonly-key';
      keyEl.textContent = key;
      const valEl = document.createElement('span');
      valEl.className = 'replay-readonly-value';
      valEl.textContent = value == null ? '' : String(value);
      row.appendChild(keyEl);
      row.appendChild(valEl);
      grid.appendChild(row);
    });
    parent.appendChild(grid);
  }

  function renderEditableKeyValuesInto(parent, config) {
    const { rows, onChange, emptyHint = '（无字段，可点击下方添加）' } = config;
    parent.innerHTML = '';
    const table = document.createElement('div');
    table.className = 'replay-kv-table';

    const head = document.createElement('div');
    head.className = 'replay-kv-head';
    head.innerHTML = '<span>键</span><span>值</span><span></span>';
    table.appendChild(head);

    const body = document.createElement('div');
    body.className = 'replay-kv-body';

    const notify = () => {
      if (onChange) onChange(collectRows(body));
    };

    const bindInput = (input) => {
      input.addEventListener('input', notify);
      input.addEventListener('change', notify);
      input.addEventListener('blur', notify);
    };

    const addRow = (name = '', value = '') => {
      const row = document.createElement('div');
      row.className = 'replay-kv-row';
      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'replay-kv-input';
      nameInput.placeholder = 'name';
      nameInput.value = name;
      const valInput = document.createElement('input');
      valInput.type = 'text';
      valInput.className = 'replay-kv-input';
      valInput.placeholder = 'value';
      valInput.value = value;
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'replay-kv-del';
      delBtn.textContent = '×';
      delBtn.title = '删除此行';
      bindInput(nameInput);
      bindInput(valInput);
      delBtn.addEventListener('click', () => { row.remove(); notify(); });
      row.appendChild(nameInput);
      row.appendChild(valInput);
      row.appendChild(delBtn);
      body.appendChild(row);
    };

    const entries = Object.entries(rows || {});
    if (entries.length) entries.forEach(([k, v]) => addRow(k, v));
    else {
      const empty = document.createElement('div');
      empty.className = 'replay-kv-empty';
      empty.textContent = emptyHint;
      body.appendChild(empty);
    }

    table.appendChild(body);
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'replay-kv-add';
    addBtn.textContent = '+ 添加字段';
    addBtn.addEventListener('click', () => {
      const emptyEl = body.querySelector('.replay-kv-empty');
      if (emptyEl) emptyEl.remove();
      addRow();
      const inputs = body.querySelectorAll('.replay-kv-row:last-child .replay-kv-input');
      if (inputs[0]) inputs[0].focus();
      notify();
    });
    parent.appendChild(table);
    parent.appendChild(addBtn);
  }

  function renderToggleSection(container, config) {
    const { title, editing, editLabel, doneLabel, onToggleEdit, renderContent, replayField } = config;
    const section = document.createElement('div');
    section.className = 'replay-edit-section';
    if (replayField) section.dataset.replayField = replayField;

    const head = document.createElement('div');
    head.className = 'replay-section-head';
    const titleEl = document.createElement('span');
    titleEl.className = 'replay-edit-title';
    titleEl.textContent = title;
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'replay-edit-toggle-btn';
    editBtn.textContent = editing ? (doneLabel || '完成编辑') : (editLabel || '编辑');
    editBtn.addEventListener('click', () => { if (onToggleEdit) onToggleEdit(!editing); });
    head.appendChild(titleEl);
    head.appendChild(editBtn);
    section.appendChild(head);

    const body = document.createElement('div');
    body.className = 'replay-section-body';
    renderContent(body, editing);
    section.appendChild(body);
    container.appendChild(section);
    return section;
  }

  function renderRequestUrlSection(container, draft, options) {
    const { editing, onToggleEdit, onChange, onUrlApplied } = options;
    return renderToggleSection(container, {
      title: 'Request URL',
      replayField: 'url',
      editing,
      editLabel: '编辑 URL',
      doneLabel: '完成编辑',
      onToggleEdit,
      renderContent: (body, isEdit) => {
        body.innerHTML = '';
        const fullUrl = buildUrlFromDraft ? buildUrlFromDraft(draft) : (draft.baseUrl || '');
        if (isEdit) {
          const input = document.createElement('input');
          input.type = 'text';
          input.className = 'replay-url-input';
          input.spellcheck = false;
          input.value = fullUrl;
          input.placeholder = '完整请求 URL（可修改路径中的 id 等）';
          const apply = () => {
            if (!applyUrlToDraft) return;
            const result = applyUrlToDraft(draft, input.value);
            if (result.ok) {
              input.value = buildUrlFromDraft(draft);
              if (onChange) onChange();
              if (onUrlApplied) onUrlApplied();
            }
          };
          input.addEventListener('blur', apply);
          input.addEventListener('change', apply);
          body.appendChild(input);
        } else {
          const pre = document.createElement('div');
          pre.className = 'replay-url-readonly';
          pre.textContent = fullUrl;
          body.appendChild(pre);
        }
      }
    });
  }

  function renderQueryParamsSection(container, draft, options) {
    const { editing, onToggleEdit, onChange } = options;
    return renderToggleSection(container, {
      title: 'Query String Parameters',
      replayField: 'query',
      editing,
      editLabel: '编辑参数',
      doneLabel: '完成编辑',
      onToggleEdit,
      renderContent: (body, isEdit) => {
        if (isEdit) {
          renderEditableKeyValuesInto(body, {
            rows: draft.queryParams,
            onChange: (obj) => { draft.queryParams = obj; if (onChange) onChange(); },
            emptyHint: '无 Query 参数，可添加字段'
          });
        } else {
          renderReadonlyKeyValues(body, draft.queryParams, '无 Query 参数');
        }
      }
    });
  }

  function renderRequestHeadersSection(container, draft, options) {
    const { editing, onToggleEdit, onChange } = options;
    return renderToggleSection(container, {
      title: 'Request Headers',
      replayField: 'headers',
      editing,
      editLabel: '编辑请求头',
      doneLabel: '完成编辑',
      onToggleEdit,
      renderContent: (body, isEdit) => {
        if (isEdit) {
          renderEditableKeyValuesInto(body, {
            rows: draft.headers,
            onChange: (obj) => { draft.headers = obj; if (onChange) onChange(); },
            emptyHint: '无请求头，可添加字段'
          });
        } else {
          renderReadonlyKeyValues(body, draft.headers, '无请求头');
        }
      }
    });
  }

  function renderRequestBodySection(container, draft, options) {
    const { editing, onToggleEdit, onChange } = options;
    return renderToggleSection(container, {
      title: 'Request Payload / Body',
      replayField: 'body',
      editing,
      editLabel: '编辑请求体',
      doneLabel: '完成编辑',
      onToggleEdit,
      renderContent: (body, isEdit) => {
        body.innerHTML = '';
        if (isEdit) {
          const ta = document.createElement('textarea');
          ta.className = 'replay-body-textarea';
          ta.spellcheck = false;
          ta.value = draft.body || '';
          ta.placeholder = '请求体原文（JSON / form / 文本）';
          const syncBody = () => { draft.body = ta.value; if (onChange) onChange(); };
          ta.addEventListener('input', syncBody);
          ta.addEventListener('change', syncBody);
          ta.addEventListener('blur', syncBody);
          body.appendChild(ta);
        } else {
          const pre = document.createElement('pre');
          pre.className = 'replay-body-readonly';
          pre.textContent = draft.body || '（无请求体）';
          body.appendChild(pre);
        }
      }
    });
  }

  function createMethodSelect(currentMethod, onChange) {
    const sel = document.createElement('select');
    sel.className = 'general-method-select';
    (HTTP_METHODS || ['GET', 'POST', 'PUT', 'DELETE', 'PATCH']).forEach((m) => {
      const opt = document.createElement('option');
      opt.value = m;
      opt.textContent = m;
      if (m === (currentMethod || 'GET').toUpperCase()) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.addEventListener('change', () => { if (onChange) onChange(sel.value); });
    return sel;
  }

  global.NeReplayUI = {
    createResendButton,
    flushDraftFromDom,
    collectRows,
    renderRequestUrlSection,
    renderQueryParamsSection,
    renderRequestHeadersSection,
    renderRequestBodySection,
    createMethodSelect
  };
})(typeof window !== 'undefined' ? window : self);
