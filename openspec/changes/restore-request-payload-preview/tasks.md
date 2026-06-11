## 1. UI 子 Tab 与路由

- [x] 1.1 在 `panel.html` 增加第三子 Tab「重发」(`data-subtab="replay"`)
- [x] 1.2 扩展 `bodySubTab` 枚举与 `loadSettings`/`saveSettings` 校验（preview | raw | replay）
- [x] 1.3 修改 `renderDetail`：`request+preview` → `renderBodyContent`；`request+replay` → `renderRequestReplayView`
- [x] 1.4 调整 `updateDetailChrome` / `bindBodyActionBar`：Preview 仅复制按钮，重发 Tab 显示「重新发送」

## 2. Preview 展示恢复

- [x] 2.1 恢复 Preview 路径的 `jsonViewer` 与 `updateDetailToolbarVisibility`（节点搜索）
- [ ] 2.2 验证 POST JSON（dw）显示 JsonTree Payload
- [ ] 2.3 验证 GET（list）显示 Query JsonTree
- [ ] 2.4 验证 Form Data 请求仍走 `form-data.js` 渲染

## 3. 重发面板与草稿安全

- [x] 3.1 将 `renderRequestReplayView` 仅绑定到 replay 子 Tab
- [x] 3.2 `renderDetail` 离开 replay Tab 时：仅当当前为 replay 且存在编辑控件才 `syncReplayDraftFromDom`
- [x] 3.3 确认概要/请求头 Tab 重发按钮与 replay 草稿共享（`getReplayDraftKey`）

## 4. 样式与文档

- [x] 4.1 `panel.css`：重发子 Tab 与三 Tab 布局微调
- [x] 4.2 更新 `README.md`：Preview vs 重发 Tab 说明
- [x] 4.3 版本号升至 1.7.1（manifest / panel.html / export）

## 5. 回归验证

- [ ] 5.1 重发 CORS：跨域 POST/GET 连续两次成功
- [ ] 5.2 重发参数：replay Tab 改 Query 后 URL 正确
- [ ] 5.3 切换 Tab 不丢失草稿、不清空 queryParams
