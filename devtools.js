/**
 * DevTools 入口：在开发者工具中注册「Network Alias」面板
 */
chrome.devtools.panels.create(
  'Network Alias',
  'icons/icon16.png',
  'panel/panel.html',
  function () {
    // 面板创建完成，具体逻辑在 panel.html 内
  }
);
