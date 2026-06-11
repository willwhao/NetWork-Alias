## Context

Network Alias 1.7.0 在 `panel.js` 的 `renderDetail` 中，当 `activeTab === 'request' && bodySubTab === 'preview'` 时直接 `return renderRequestReplayView()`，绕过了 `content-renderer.js` 的 `renderBodyContent()`。

捕获阶段已正确解析数据：`record.requestBody`（JSON 对象）、`record.queryParams`、`formDataParams`。重发草稿 `draft.body` 来自 `requestRaw` 字符串，适合编辑但不适合阅读。

用户期望与 Chrome DevTools Network → Payload 一致：POST JSON 以可折叠树展示；GET 以 Query 树展示；重发作为独立工作流。

## Goals / Non-Goals

**Goals:**

- Preview 子 Tab 恢复 1.6.x 的 Chrome 对齐只读展示（JsonTree、Form Data）
- 重发编辑迁入第三子 Tab「重发」，保留 1.7.0 全部重发修复（CORS、flush、锁）
- 请求内容 Tab 子 Tab 顺序：`Preview` | `Request`（raw）| `重发`
- JsonTree 出现时恢复节点搜索工具栏

**Non-Goals:**

- 不改变 XHR 重发执行逻辑
- 不在 Preview 树内直接 inline 编辑字段（避免树↔textarea 双向同步复杂度）
- 不改动响应内容 Tab 行为

## Decisions

### 1. 三子 Tab 分离（Preview / Request / 重发）

**选择**：在 `bodySubTabs` 增加 `data-subtab="replay"` 按钮「重发」。

**理由**：职责清晰，Preview 100% 复用 `renderBodyContent`；重发 100% 复用 `renderRequestReplayView`。

**备选**：
- 同页上下分层（Chrome 树 + 下方编辑区）→ 页面过长，滚动体验差
- 独立顶层 Tab「重发」→ 与概要/请求头重发按钮重复，入口分散

### 2. Preview 路由恢复 `renderBodyContent`

**选择**：`request + preview` → `renderBodyContent(detailContent, r, 'request')`，与 1.6.x 一致。

**理由**：`getContentViewMode` 已覆盖 `json` / `query` / `request-mixed` / `form-data` 等模式；`record.requestBody` 已解析。

### 3. 重发 Tab 沿用 `renderRequestReplayView`

**选择**：`request + replay` → `renderRequestReplayView` + `updateDetailChrome`（含重新发送按钮）。

**理由**：零改动重发核心；编辑 UI 已验证。

### 4. 操作栏按子 Tab 分化

| 子 Tab | 操作栏 |
|--------|--------|
| Preview | 复制 / 复制参数 / 复制 URL |
| Request (raw) | 复制 / 复制 URL |
| 重发 | **重新发送** + 复制（可选） |

**理由**：避免 Preview 页出现「重新发送」误导（用户未进入编辑态）。

### 5. 概要 / 请求头 Tab 保留「重新发送」

**选择**：`updateDetailChrome` 仍在 `general`、`requestHeaders` 显示重发按钮；草稿与重发 Tab 共享 `replayDrafts`（按源请求 id 归并）。

**理由**：快捷重发不改参数时无需切 Tab。

### 6. `flushDraftFromDom` 仅在重发相关 DOM 存在时执行

**选择**：保持 1.7.5 修复——仅当存在 `.replay-kv-row` / `textarea` 时写回；`renderDetail` 切换离开重发 Tab 前若为重发 Tab 则 sync。

**理由**：避免只读 Preview 误清空草稿。

## Risks / Trade-offs

| 风险 | 缓解 |
|------|------|
| 用户不知道要去「重发」Tab 编辑 | hint-bar / 重发 Tab 旁 tooltip 说明 |
| 子 Tab 从 2 个变 3 个，窄屏拥挤 | CSS 缩小 padding；可后续改图标 |
| Preview 与重发草稿不同步显示 | 重发 Tab 进入时从 record 初始化草稿（已有逻辑）；Preview 只读 record 原值 |
| 设置持久化 `bodySubTab` 新增值 `replay` | `loadSettings` 校验合法枚举 |

## Migration Plan

1. 实现三子 Tab + 路由拆分
2. 验证：POST JSON（dw）、GET query（list）、Form Data、重发 CORS
3. 版本升至 1.7.1
4. 回滚：恢复 `preview` → `renderRequestReplayView` 单行改动即可

## Open Questions

- 概要 Tab 是否需要在 Preview 恢复后也显示 Query 只读区？（当前 scope：否，仅请求内容 Tab）
