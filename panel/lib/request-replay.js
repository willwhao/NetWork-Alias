/**
 * 在页面上下文中重发请求（XHR，对齐 axios；withCredentials=false 避免 CORS）
 */
(function (global) {
  const { buildReplayPayload } = global.NeReplayDraft || {};

  let replayInFlight = false;

  function isReplayInFlight() {
    return replayInFlight;
  }

  function executeReplay(draft, callback) {
    if (replayInFlight) {
      callback({ error: '上一次重发尚未完成，请稍候' }, false);
      return;
    }
    if (!chrome.devtools || !chrome.devtools.inspectedWindow) {
      callback({ error: 'DevTools inspectedWindow 不可用' }, true);
      return;
    }

    const payload = buildReplayPayload(draft);
    const json = JSON.stringify(payload);

    const expr = `(function() {
      var cfg = ${json};
      return new Promise(function(resolve) {
        try {
          var xhr = new XMLHttpRequest();
          xhr.open(cfg.method, cfg.url, true);
          xhr.withCredentials = !!cfg.withCredentials;
          var headers = cfg.headers || {};
          Object.keys(headers).forEach(function(key) {
            try { xhr.setRequestHeader(key, headers[key]); } catch (e) {}
          });
          xhr.onload = function() {
            var text = xhr.responseText || '';
            resolve({
              ok: xhr.status >= 200 && xhr.status < 300,
              status: xhr.status,
              statusText: xhr.statusText || '',
              url: cfg.url,
              method: cfg.method,
              bodyLength: text.length,
              bodyPreview: text.slice(0, 800)
            });
          };
          xhr.onerror = function() {
            resolve({
              error: 'CORS 或网络错误',
              status: 0,
              url: cfg.url,
              method: cfg.method,
              corsHint: '跨域时保持 withCredentials=false；服务端 ACAO 为 * 时不能带 Cookie'
            });
          };
          xhr.send(cfg.body != null && cfg.body !== '' ? cfg.body : null);
        } catch (err) {
          resolve({
            error: err && err.message ? err.message : String(err),
            status: 0
          });
        }
      });
    })()`;

    replayInFlight = true;
    chrome.devtools.inspectedWindow.eval(expr, (result, isException) => {
      replayInFlight = false;
      if (isException) {
        callback({ error: '页面执行失败（可能被 CSP 拦截）' }, true);
        return;
      }
      if (result && result.error) {
        callback(result, false);
        return;
      }
      if (result && result.status === 0) {
        callback(
          result.error ? result : { error: 'CORS 拦截 status 0', status: 0, url: payload.url },
          false
        );
        return;
      }
      callback(result, false);
    });
  }

  global.NeRequestReplay = { executeReplay, isReplayInFlight };
})(typeof window !== 'undefined' ? window : self);
