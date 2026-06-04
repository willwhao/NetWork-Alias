# Network Alias（网络请求别名工具）

Chrome / Edge 开发者工具扩展：在 DevTools 中新增 **Network Alias** 面板，自动捕获 XHR/Fetch 请求；左侧为请求列表，右侧查看响应/请求详情，并可为每个接口设置**持久化别名**。

## 功能概览

| 功能 | 说明 |
|------|------|
| 网络捕获 | 使用 `chrome.devtools.network.onRequestFinished` 自动记录请求 |
| 请求列表 | 接口名 + **Path** + 别名（或「双击设置别名」）；失败请求红色高亮 |
| Path 列 | 表格显示完整路径（如 `/system/user/getInfo`），可排序、可过滤；表头右键可隐藏 |
| 详情面板 | 右侧 Tab：**概要**（General）、响应/请求内容与头、调用链 |
| 概要 General | 请求 URL、方法、状态码、远程地址、Referrer Policy（对齐 Chrome） |
| 调用链 | Request call stack + Request initiator chain（对齐 Network Initiator） |
| 多类型预览 | 响应支持图片/图标/CSS/HTML/JSON 等格式化展示 |
| Preview / Response | 响应/请求可切换格式化预览与原始数据；支持复制内容与 URL |
| GET Query | 无请求体时展示 URL Query String Parameters（JSON 树） |
| JSON 右键复制 | 复制 Key、Value、Key+Value；stringify 字段可复制/弹窗格式化值 |
| JSON 树 | 可折叠树形展示，支持节点搜索与按行高亮 |
| 内嵌 JSON | 自动识别字符串中的 JSON，可弹窗查看 |
| **接口别名** | 双击编辑，按 `方法 + 路径` 保存到 `chrome.storage.local` |
| 名称与别名分离 | 列表主行优先显示别名；无别名时显示 URL 末段名称 |
| 过滤 | 按 URL、名称、别名、方法、状态码过滤；支持**全字匹配**；一键清空 |
| 资源类型筛选 | All、Fetch/XHR、Doc、CSS、JS、Font、Img 等（对齐 Network 面板） |
| 保留记录 | 勾选后页面刷新仍保留列表 |
| 导出/导入 | 导出记录与别名；支持修改 records 后重新导入 |

## 安装（加载已解压的扩展程序）

1. 打开 Chrome 或 Edge，地址栏输入 `chrome://extensions/` 或 `edge://extensions/`
2. 开启右上角 **开发者模式**
3. 点击 **加载已解压的扩展程序**
4. 选择本项目根目录 `netWork_alias`（包含 `manifest.json` 的文件夹）
5. 打开任意网页，按 `F12` 打开开发者工具
6. 在顶部标签栏找到 **Network Alias**（若未显示，点击 `>>` 查看更多面板）

> 修改代码后请在扩展管理页点击 **重新加载**，再在 DevTools 中刷新 Network Alias 面板。

### 基本操作

- **查看详情**：点击左侧列表中的请求
- **切换内容**：在右侧详情区顶部选择 Tab（响应/请求/头/调用链等）
- **编辑别名**：双击列表项（或「双击设置别名」提示行）进入编辑；有别名时第二行显示别名文案

## 别名使用说明

- **存储键**：`GET https://example.com/api/user/info`（方法 + 源 + 路径，不含 query）
- **显示规则**：上行始终为 URL 路径末段（接口名）；下行有别名则显示别名，无别名则显示「双击设置别名」
- 同一接口再次请求时会自动显示已保存的别名
- 清空别名：编辑时删除文字后回车/失焦即可

## 导入别名

支持以下 JSON 格式（可并存，**records 中的 alias 优先**）：

1. 本插件完整导出文件（修改 `records[].alias` 或 `aliases` 后导入）
2. `{ "aliases": { "GET https://host/path": "说明" } }`
3. `{ "GET https://host/path": "说明" }` 纯映射对象

## 列表宽度

- 拖动左侧列表与详情区之间的竖条可调整宽度
- 宽度会保存到本地，下次打开 DevTools 自动恢复

## 搜索与过滤

### 顶部 URL 过滤

- 匹配字段：URL、名称、别名、方法、状态码
- 工具栏 **「全字」**：与详情区全字匹配联动，勾选后仅匹配完整单词（如 `user` 不匹配 `username`）
- 输入框右侧 **×** 一键清空

### 详情 JSON 节点搜索

在响应/请求 JSON、请求头、Query 等树形视图中可用：

| 选项 | 说明 |
|------|------|
| Aa | 区分大小写 |
| 模糊查找 | 子序列模糊匹配（开启时全字匹配不生效） |
| 全字匹配 | 按完整单词边界匹配；键名搜索时跳过内嵌 JSON 字符串的值 |
| 循环 | 上/下切换结果时首尾循环 |

**按行高亮**：仅当**键名**包含关键词时，该行铺浅黄底并横跨详情区整行（如搜 `id` 时高亮 `userId`、`tenantId` 等）；↑/↓ 在命中行之间跳转。

## 调用链（Initiator）

选中请求后打开 **「调用链」** Tab（此 Tab 下不显示 Preview/Request 子栏）：

1. **Request call stack**：触发请求的 JS 函数栈，可点击文件名尝试在 Sources 定位；右键复制 `url:行:列`
2. **Request initiator chain**：从页面脚本到当前请求的 URL 层级链；链上已捕获的请求可点击切换选中

数据来自 Chrome HAR `_initiator`；发起链依赖当前会话已捕获的请求向上追溯。

## 技术说明

- Manifest V3，仅依赖 `storage` 权限
- 纯原生 HTML/CSS/JS，无需构建，可直接打包上传商店（需自行准备商店截图与说明）

## 目录结构

```
netWork_alias/
├── manifest.json
├── devtools.html / devtools.js
├── icons/
└── panel/
    ├── panel.html / panel.css / panel.js
    └── lib/
        ├── storage.js           # 别名与设置持久化
        ├── table-columns.js     # 列配置（历史兼容）
        ├── utils.js             # 工具、资源分类、搜索匹配
        ├── initiator.js         # 调用链解析与展示
        ├── general-info.js      # 概要 General
        ├── content-renderer.js  # 多类型内容预览
        ├── body-actions.js      # Preview/Response 复制操作
        ├── import-aliases.js    # 别名导入解析
        ├── json-context-menu.js # JSON 右键菜单
        └── json-tree.js         # JSON 树、搜索按行高亮
```

## 版本

| 项目 | 值 |
|------|-----|
| 当前版本 | **1.6.2** |
| 插件显示名（manifest） | Network Alias |
| DevTools 面板标题 | Network Alias |
| 面板内显示版本 | 1.6.2（`panel.html` 工具栏） |

### 更新记录（1.5.x）

| 版本 | 变更摘要 |
|------|----------|
| **1.6.2** | 修复 Path 列无法通过表头菜单隐藏的问题 |
| **1.6.1** | 详情 Tab「概要」：General 五项（URL/方法/状态/远程地址/Referrer Policy） |
| **1.6.0** | 新增 Path 列；修复分栏双击设别名被第二次 click 打断 |
| **1.5.9** | 侧栏列表：接口名置顶加大；别名与提示二选一；修复分栏双击设别名 |
| **1.5.8** | 修复搜索黄底误铺满 Object/Array 区域，仅叶子行高亮 |
| **1.5.7** | JSON 搜索按行高亮：仅键名命中、黄底横跨整行 |
| **1.5.3** | URL 过滤与 JSON 搜索支持全字匹配（持久化） |
| **1.5.2** | 调用链：Request call stack + initiator chain |
| **1.5.1** | GET Query 展示；Preview/Response 复制 |
| **1.5.0** | Preview/Response 子 Tab；JSON 右键复制；导入别名修复 |
