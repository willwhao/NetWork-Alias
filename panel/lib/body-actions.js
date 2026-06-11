/**
 * Preview / Response 操作栏：复制 + 重新发送
 */
(function (global) {
  const { copyToClipboard, tryParseJson } = global.NeUtils;

  function getCopyableBodyText(record, tab, bodySubTab, getRawBodyText) {
    const isResponse = tab === 'response';
    if (bodySubTab === 'raw') return getRawBodyText(record, tab);

    if (tab === 'request') {
      const parts = [];
      const qp = record.queryParams || {};
      if (Object.keys(qp).length) {
        parts.push('Query String Parameters:\n' + JSON.stringify(qp, null, 2));
      }
      if (global.NeFormData && global.NeFormData.isFormDataRecord(record)) {
        parts.push('Form Data:\n' + global.NeFormData.getFormDataCopyText(record, 'parsed'));
      } else {
        const raw = record.requestRaw;
        if (raw && raw !== '(无请求体)') {
          const parsed = tryParseJson(raw);
          parts.push('Request Payload:\n' + (parsed !== null ? JSON.stringify(parsed, null, 2) : raw));
        }
      }
      if (parts.length) return parts.join('\n\n');
    }

    const raw = isResponse ? record.responseRaw : record.requestRaw;
    if (isResponse) {
      if (record.responseEncoding === 'base64') return getRawBodyText(record, tab);
      const body = record.responseBody;
      if (body !== null && typeof body === 'object') return JSON.stringify(body, null, 2);
      return raw != null ? String(raw) : '';
    }
    return raw != null ? String(raw) : '';
  }

  function bindBodyActionBar(bar, ctx) {
    if (!bar) return;
    bar.innerHTML = '';
    bar.hidden = false;

    const mkBtn = (label, title, handler) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'body-action-btn';
      btn.textContent = label;
      btn.title = title;
      btn.addEventListener('click', handler);
      return btn;
    };

    const showResend = ctx.showResend === true
      && ctx.getDraft
      && ctx.onResend
      && global.NeReplayUI;

    if (showResend) {
      const resendBtn = global.NeReplayUI.createResendButton({
        getDraft: ctx.getDraft,
        onResend: ctx.onResend,
        isInFlight: ctx.isReplayInFlight
      });
      bar.appendChild(resendBtn);
      if (resendBtn._syncReplayBusy) resendBtn._syncReplayBusy();
    }

    const isBodyTab = ctx.tab === 'response' || ctx.tab === 'request';
    if (!isBodyTab) return;

    bar.appendChild(mkBtn('复制', '复制当前 Preview/Response 全部内容', async () => {
      const text = getCopyableBodyText(ctx.record, ctx.tab, ctx.bodySubTab, ctx.getRawBodyText);
      await copyToClipboard(text);
      if (ctx.onCopyDone) ctx.onCopyDone('已复制内容');
    }));

    if (ctx.tab === 'request' && ctx.record.queryParams) {
      const keys = Object.keys(ctx.record.queryParams);
      if (keys.length) {
        bar.appendChild(mkBtn('复制参数', '仅复制 URL Query 参数', async () => {
          await copyToClipboard(JSON.stringify(ctx.record.queryParams, null, 2));
          if (ctx.onCopyDone) ctx.onCopyDone('已复制 Query 参数');
        }));
      }
    }

    bar.appendChild(mkBtn('复制 URL', '复制完整请求 URL', async () => {
      await copyToClipboard(ctx.record.url);
      if (ctx.onCopyDone) ctx.onCopyDone('已复制 URL');
    }));
  }

  function hideBodyActionBar(bar) {
    if (bar) bar.hidden = true;
  }

  global.NeBodyActions = { getCopyableBodyText, bindBodyActionBar, hideBodyActionBar };
})(typeof window !== 'undefined' ? window : self);
