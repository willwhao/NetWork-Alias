# Network Alias（网络请求别名工具）

Chrome / Edge 开发者工具扩展：在 DevTools 中新增 **Network Alias** 面板，自动捕获 XHR/Fetch 请求；左侧为请求列表，右侧查看响应/请求详情，并可为接口设置**持久化别名**。

---

## 快速开始

1. 打开 `chrome://extensions/` 或 `edge://extensions/`，开启 **开发者模式**
2. **加载已解压的扩展程序**，选择本项目根目录（含 `manifest.json`）
3. 任意网页按 `F12` → 顶部标签 **Network Alias**（未显示时点 `>>`）
4. 点击列表中的请求查看详情；**双击**别名区域编辑接口说明

> 修改代码后：扩展管理页 **重新加载** → 再刷新 DevTools 中的 Network Alias 面板。

---

## 功能概览

| 功能 | 说明 |
|------|------|
| 网络捕获 | 自动记录 XHR/Fetch（`chrome.devtools.network.onRequestFinished`） |
| 请求列表 | 接口名 + Path + 别名；失败请求红色高亮；业务码列解析 `code`/`msg` |
| 详情面板 | 概要 General、响应/请求内容与头、调用链 |
| Form Data | multipart / urlencoded 键值对展示，支持 View source / View parsed |
| JSON 树 | 折叠树、节点搜索、按行高亮、右键复制 Key/Value |
| **接口别名** | 按「方法 + 路径」持久化；末尾动态 ID 自动剥离，同资源操作共用别名 |
| 过滤与搜索 | URL/别名/方法等过滤；JSON 节点搜索；全字匹配 |
| 表格列 | 右键显隐列、拖动表头调序、拖边缘调宽、点击排序 |
| 导出/导入 | 导出记录与别名 JSON；支持批量修改后重新导入 |
| **调用链增强** | 解析 parent 异步链；过滤 node_modules；点击跳转 Sources |
| **重新发送** | 可改 Method / Query / 请求头 / Body，页面内 XHR 重发 |

更多细节见下文各节。

---

## 接口别名

### 存储位置

别名保存在 **Chrome/Edge 扩展本地存储**（`chrome.storage.local`），**不是**网页的 localStorage，也**不是**普通浏览缓存。

| 存储键 | 内容 |
|--------|------|
| `networkExplorerAliases` | 接口别名映射（键 → 说明文字） |
| `networkExplorerSettings` | 面板设置（列宽、排序、全字匹配、侧栏宽度等） |

实现见 [`panel/lib/storage.js`](panel/lib/storage.js)；扩展在 `manifest.json` 中声明 `"permissions": ["storage"]`。

### 清缓存后还在吗

**一般情况下会保留。** 日常「清除浏览数据 / 清缓存」（图片缓存、Cookie、网站数据等）通常**不会**删除扩展的 `chrome.storage.local`。

以下情况**会丢失**别名：

- 卸载扩展
- 在扩展详情页 **清除扩展数据 / 存储**
- 清除浏览数据时勾选了扩展相关项（如「托管应用数据」等，各浏览器文案略有差异）
- 换机器 / 重装且未做备份

**建议**：重要别名用面板 **⬇ 导出** 成 JSON 备份，需要时用 **⬆ 导入** 恢复。

### 别名键规则

别名键 = **`HTTP方法 + 空格 + 路径`**，**不含 IP/域名、不含 query**。

| 规则 | 说明 |
|------|------|
| 忽略 host | `192.168.11.120` 与 `192.168.11.21` 同路径共用别名，换环境不丢 |
| 剥离末尾 ID | 路径末段为纯数字、UUID 等动态 ID 时去掉，REST 删改查共用 |
| 保留语义段 | `list`、`file`、`getInfo` 等有意义的路径段保留 |

示例：

| 实际请求 URL | 别名键 |
|--------------|--------|
| `GET http://192.168.11.120:8080/system/user/getInfo` | `GET /system/user/getInfo` |
| `GET http://192.168.11.21:8080/system/user/getInfo` | 同上（换 IP 仍匹配） |
| `DELETE http://host/vsp-metadata/datasets/117` | `DELETE /vsp-metadata/datasets` |
| `DELETE http://host/vsp-metadata/datasets/119` | 同上 |
| `GET http://host/vsp-metadata/datasets/list` | `GET /vsp-metadata/datasets/list` |

**兼容旧数据**：若你曾在旧版用「方法 + 完整 URL（含 IP）」存过别名，仍会自动匹配；再次保存时会迁移为新键格式。

### 列表显示

- **第一行**：URL 路径末段（如 `119`、`list`），便于区分具体请求
- **第二行**：已保存的别名；无别名时显示「双击设置别名」
- 清空别名：编辑时删光文字后回车或失焦即可

### 导出 JSON 文件结构

点 **⬇ 导出** 得到的文件大致如下：

```json
{
  "exportedAt": "2026-06-17T06:42:45.845Z",
  "version": "1.7.2",
  "proxy": "/dev-api",
  "aliases": {
    "GET /system/user/getInfo": "用户信息",
    "GET /system/menu/getRouters": "获取路由菜单信息"
  },
  "records": [
    {
      "name": "getInfo",
      "path": "/system/user/getInfo",
      "alias": "用户信息",
      "aliasKey": "GET /system/user/getInfo",
      "url": "http://192.168.11.18/dev-api/system/user/getInfo",
      "method": "GET",
      "status": 200
    }
  ]
}
```

| 字段 | 作用 | 是否写入 chrome.storage |
|------|------|-------------------------|
| **`aliases`** | 别名主表（键 → 说明），键为 `方法 + 路径`，不含 IP/端口 | ✅ **导入时写入** |
| **`records`** | 当前会话捕获的请求快照（列表展示用） | ❌ 不持久化，仅用于对照 |
| `records[].alias` | 该条请求当时的别名副本 | 见下方导入规则 |
| `records[].aliasKey` | 规范化键，如 `GET /system/user/getInfo` | 辅助匹配 |
| `exportedAt` / `version` | 导出时间与插件版本 | 忽略 |
| **`proxy`** | 开发代理前缀（如 Vite 的 `/dev-api`） | ✅ **导入时写入设置** |

**真正持久化的是 `aliases` 对象**（存于 `chrome.storage.local` 的 `networkExplorerAliases`）。`records` 只是导出时的请求列表快照，换环境后 URL 会变，一般**不必改**。

**别名键与匹配**：键为 `方法 + 路径`（不含 IP/端口/query）。配置了 **`proxy`** 后，匹配时会自动去掉该前缀，例如 `"GET /system/dict/data/list"` 可匹配实际请求 `/dev-api/system/dict/data/list`。工具栏「代理」输入框与 JSON 中的 `proxy` 字段同步；也可在导出文件中手动添加 `"proxy": "/dev-api"` 后导入。

### 导入时改哪里？

| 你想做的事 | 改哪里 |
|------------|--------|
| **批量改别名（推荐）** | 只改顶层 **`aliases`** 里的值 |
| 只改某几条且文件很大 | 改对应 **`records[].alias`**（与 `aliasKey` 一致） |
| 最小备份文件 | 只保留 `{ "aliases": { ... } }`，删掉 `records` |

**导入优先级（当前版本）**：先读 `records` 中有别名的项，再读 **`aliases` — 同键时 `aliases` 覆盖 `records`**。  
因此批量改别名请改 **`aliases`**；若只改 `records` 而 `aliases` 里仍是旧值，导入后以 **`aliases` 为准**。

### 导入格式

支持以下 JSON：

1. 本插件完整导出文件（**推荐只改 `aliases`**）
2. `{ "aliases": { "GET /path": "说明" } }`
3. `{ "GET /path": "说明" }` 纯映射

示例：[`aliases.example.json`](aliases.example.json)

导入时会显示 **加载中** 提示（大文件解析可能需要数秒）。

---

## 数据持久化说明

| 数据 | 是否持久化 | 说明 |
|------|------------|------|
| **接口别名** | ✅ 是 | `chrome.storage.local`，关 DevTools / 重启浏览器仍在 |
| **面板设置** | ✅ 是 | 列宽、排序、侧栏宽度、全字匹配等 |
| **捕获的请求列表** | ❌ 默认否 | 仅在内存中；勾选「保留记录」可在**同一会话**内页面刷新后保留 |
| **请求详情内容** | ❌ 否 | 需重新捕获；可通过 ⬇ 导出记录做快照 |

---

## 搜索与过滤

### 顶部 URL 过滤

匹配 URL、名称、别名、方法、状态码；工具栏 **「全字」** 与详情区联动；输入框 **×** 一键清空。

### 详情 JSON 节点搜索

| 选项 | 说明 |
|------|------|
| Aa | 区分大小写 |
| 模糊查找 | 子序列匹配（开启时全字匹配不生效） |
| 全字匹配 | 完整单词边界；键名搜索时跳过内嵌 JSON 字符串的值 |
| 循环 | ↑/↓ 首尾循环 |

**按行高亮**：键名命中时整行浅黄底；↑/↓ 在命中行间跳转。

---

## 调用链（Initiator）

**调用链** Tab 下不显示 Preview/Response 子栏：

1. **Request call stack**：展开 `stack.parent` 异步链；过滤 `node_modules` / axios；展示 `src/.../Page.vue:1172:1` 格式
2. **点击跳转 Sources**：`chrome.devtools.panels.openResource` + `getResources` 匹配资源
3. **Request initiator chain**：从页面脚本到当前 API；已捕获请求可点击切换

数据来自 HAR `_initiator`；发起链依赖当前会话已捕获请求向上追溯。

---

## 重新发送请求

**请求内容** Tab 分为三个子 Tab：

| 子 Tab | 说明 |
|--------|------|
| **Preview** | 只读 JsonTree（Query / Payload），对齐 Chrome Network；仅复制按钮 |
| **Request** | 原始请求体文本 |
| **重发** | 可编辑 **Request URL**（含路径 id）/ Query / Body +「重新发送」 |

在 **概要**、**请求内容 → 重发**、**请求头** Tab 可编辑后点击 **重新发送**：

| 可编辑项 | 说明 |
|----------|------|
| Method | 概要 Tab →「编辑 Method」 |
| URL / Path | 请求内容 → 重发 →「编辑 URL」（可改路径中的 `191` 等资源 id） |
| Query | 请求内容 → 重发 →「编辑参数」 |
| 请求头 | 请求头 Tab →「编辑请求头」 |
| Body | 请求内容 → 重发 →「编辑请求体」 |

**实现要点**（已规避历史问题）：

- 页面内 **XHR**，`withCredentials: false`（对齐 axios，避免跨域 CORS）
- 自动剔除 `Host`、`Cookie`、`User-Agent` 等非法 Header
- 默认**只读**展示，点编辑按钮后再改
- 重发前仅从**编辑态输入框**同步草稿（只读视图不会清空参数）
- 重发锁防止连续点击；请在**原始请求**上重发，勿选红色 VM 失败条目

**跨域**：页面 `:80` 与 API `:8080` 属不同源；Bearer Token 走 `Authorization` 即可，无需 Cookie。

---

## 目录别名（Folder Alias）

编辑器文件树中文别名，与扩展功能独立：

- [`folder-alias.json`](folder-alias.json) — 可提交仓库
- [`private-folder-alias.json`](private-folder-alias.json) — 本机私有（已 `.gitignore`）

---

## 技术说明

- Manifest V3，仅 `storage` 权限
- 纯 HTML/CSS/JS，无构建步骤

### 目录结构

```
netWork_alias/
├── manifest.json
├── devtools.html / devtools.js
├── icons/
├── panel/
│   ├── panel.html / panel.css / panel.js
│   └── lib/
│       ├── storage.js           # 别名与设置持久化
│       ├── table-columns.js     # 表格列配置
│       ├── utils.js             # 工具、搜索、资源分类
│       ├── initiator.js         # 调用链
│       ├── general-info.js      # 概要 General
│       ├── form-data.js         # Form Data 展示
│       ├── content-renderer.js  # 多类型内容预览
│       ├── body-actions.js      # 复制 + 重新发送
│       ├── replay-draft.js      # 重发草稿与 Header 过滤
│       ├── replay-ui.js           # 可编辑键值表 UI
│       ├── request-replay.js      # 页面内 XHR 重发
│       ├── import-aliases.js    # 别名导入
│       ├── json-context-menu.js # JSON 右键菜单
│       └── json-tree.js         # JSON 树与搜索高亮
├── folder-alias.json
├── private-folder-alias.json
└── aliases.example.json
```

---

## 版本

| 项目 | 值 |
|------|-----|
| 当前版本 | **1.7.2** |
| 面板内显示 | 1.7.2（工具栏） |

<details>
<summary>更新记录（1.5.x – 1.7.x）</summary>

| 版本 | 变更摘要 |
|------|----------|
| **1.7.2** | 重发 Tab 支持编辑完整 Request URL（路径 id、host 等）；与 Query 表双向同步 |
| **1.7.1** | 请求内容 Preview 恢复 JsonTree；重发 UI 独立为「重发」子 Tab；只读 Query 布局修复 |
| **1.7.0** | 调用链增强（parent 链、Sources 跳转）；请求重发（可编辑参数/头/Body，XHR，CORS 安全） |
| **1.6.7** | 别名键去掉 IP/域名，仅「方法 + 路径」；跨 dev/test/prod 环境共用；兼容旧含 origin 的键 |
| **1.6.6** | 别名键去掉末尾动态 ID，DELETE/PUT 等同资源共用别名 |
| **1.6.5** | Form Data：键值对 + View source / View parsed |
| **1.6.4** | 表头拖动调整列顺序（持久化） |
| **1.6.3** | 业务码列：解析 code，失败显示 msg |
| **1.6.2** | 修复 Path 列无法通过表头菜单隐藏 |
| **1.6.1** | 详情 Tab「概要」General 五项 |
| **1.6.0** | Path 列；修复分栏双击设别名 |
| **1.5.9** | 侧栏列表 UI 优化；修复双击设别名 |
| **1.5.8** | 修复 JSON 搜索黄底误铺 Object/Array |
| **1.5.7** | JSON 按行高亮（仅键名命中） |
| **1.5.3** | URL 过滤与 JSON 搜索全字匹配 |
| **1.5.2** | 调用链 call stack + initiator chain |
| **1.5.1** | GET Query；Preview/Response 复制 |
| **1.5.0** | Preview/Response 子 Tab；JSON 右键复制 |

</details>
