## Why

1.7.0 在「请求内容 → Preview」中用 `renderRequestReplayView` 完全替代了 `renderBodyContent`，导致 POST JSON 请求体只显示 raw 字符串，无法像 Chrome Network Payload 那样以 JSON 树展示 `columns`、`name` 等字段；GET 的 Query 也从 JsonTree 降级为重发专用键值表。用户调试接口时需要先「看懂参数」，再「编辑重发」，当前实现把两步挤在同一视图里，牺牲了可读性。

## What Changes

- 恢复「请求内容 → Preview」的 Chrome 对齐只读展示：`Query String Parameters`（JsonTree）、`Request Payload`（JsonTree）、Form Data（键值 + View source）
- 将重发编辑能力迁移到独立子 Tab **「重发」**（或等价入口），与 Preview 分离
- Preview 子 Tab 重新启用 JSON 节点搜索工具栏（当内容为 JsonTree 时）
- 保留 1.7.0 已有重发能力：Method / Query / Headers / Body 编辑、XHR、`withCredentials: false`、非法 Header 过滤、重发锁、安全 DOM 同步
- 概要 / 请求头 Tab 的「重新发送」按钮与重发草稿逻辑不变

## Capabilities

### New Capabilities

- `request-payload-preview`: 请求内容 Preview 子 Tab 的只读展示（Query / Payload JSON 树 / Form Data），对齐 Chrome Network Payload
- `request-replay-panel`: 独立重发编辑面板（子 Tab 或分区），承载可编辑 Method/Query/Headers/Body 与「重新发送」

### Modified Capabilities

- （无既有 OpenSpec spec；本次为首次建档）

## Impact

- `panel/panel.js`：`renderDetail` 路由拆分 Preview vs 重发
- `panel/lib/content-renderer.js`：请求 Tab Preview 重新接入
- `panel/lib/replay-ui.js`：重发 UI 从新 Preview 路径解耦
- `panel/panel.html` / `panel.css`：新增「重发」子 Tab 样式
- `README.md`：更新使用说明与版本记录
