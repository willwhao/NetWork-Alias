# Network Alias（网络请求别名工具）

Chrome / Edge 开发者工具扩展：在 DevTools 中新增 **Network Alias** 面板，自动捕获 XHR/Fetch 请求；左侧为请求列表，右侧查看响应/请求详情，并可为接口设置**持久化别名**。

截图统一放在 [`docs/images/`](docs/images/)。下文标有 **【配图】** 的位置，把对应文件放进去后，把注释里的 Markdown 图片行打开即可。

---

## 快速开始

1. 打开 `chrome://extensions/` 或 `edge://extensions/`，开启 **开发者模式**
2. **加载已解压的扩展程序**，选择本项目根目录（含 `manifest.json`）
3. 任意网页按 `F12` → 顶部标签 **Network Alias**（未显示时点 `>>`）
4. 点击列表中的请求查看详情；**双击**别名区域编辑接口说明

> 修改代码后：扩展管理页 **重新加载** → 再刷新 DevTools 中的 Network Alias 面板。

---

## 核心功能（配图）

### 1. 面板总览

左侧请求列表 + 右侧详情；支持表格视图与分栏视图。

![面板总览](docs/images/panel-overview.png)


---

### 2. 接口别名

- 双击列表中的别名区域即可编辑；关 DevTools / 重启浏览器后仍保留
- 键为 **`方法 + 路径`**（不含 IP/端口/query），换环境同路径共用
- 路径末尾动态 ID（数字、UUID 等）会自动剥离，REST 删改查共用同一别名

![接口别名](docs/images/alias.png)


---

### 3. 代理路径处理

开发环境常见 Vite 代理前缀（如 `/dev-api`）。工具栏填写 **代理** 后，匹配别名时会自动去掉此前缀，使：

- 实际请求：`/dev-api/system/dict/data/list`
- 别名键：`GET /system/dict/data/list`

仍可命中。导出 JSON 可带 `"proxy": "/dev-api"`，导入时同步写入设置。

![代理路径](docs/images/proxy.png)


---

### 4. 响应表格展示模式

JSON Preview 识别到对象数组时，可在 **树形 | 表格** 间切换：

- 支持根数组及 `rows` / `list` / `data` 等常见包裹
- 序号列、横向滚动、单元格搜索黄底高亮、右键复制

![响应表格](docs/images/response-table.png)


可选补充搜索高亮效果：

![表格搜索高亮](docs/images/response-table-search.png)
![树形搜索高亮](docs/images/tree-search.png)


---

### 5. 请求重发

在 **请求内容 → 重发**（以及概要 / 请求头）可改 URL、Query、请求头、Body 后 **重新发送**：

- 页面内 XHR，兼容跨域 Bearer Token
- 默认只读，点编辑后再改；防连点

![请求重发](docs/images/replay.png)
![请求重发1](docs/images/replay1.png)
![请求重发2](docs/images/replay2.png)


---

### 6. 别名导出 / 导入

- **⬇ 导出**：`aliases`（主表）+ `proxy` + `records`（会话快照）
- **⬆ 导入**：以 `aliases` 为准批量合并；大文件有加载中提示
- 批量改别名请改导出文件里的 **`aliases`**，不必改 `records`

![导出导入](docs/images/import-export.png)
![导出导入](docs/images/import.png)


---

### 7. 调用链

**调用链** Tab：异步 call stack、过滤 node_modules、点击跳转 Sources。
![调用链](docs/images/initiator.png)

---

### 8. JSON 格式化

详情 Tab **JSON格式化**（在「调用链」右侧）：左原文 / 右美化高亮，方便调试时查看任意 JSON。

- 选中请求后默认灌入响应体（无则请求体）；也可点「载入响应 / 载入请求」或手动粘贴
- 支持格式化、压缩、清空、复制、下载；「保留转义」关闭后会尝试展开字符串内嵌套 JSON
- 无选中记录时也可单独粘贴使用

<!-- ![JSON格式化](docs/images/json-formatter.png) -->

---

### 配图文件清单（方便你对照粘贴）

| 文件名 | 对应章节 | 状态 |
|--------|----------|------|
| `docs/images/panel-overview.png` | 面板总览 | 待补充 |
| `docs/images/alias.png` | 接口别名 | 待补充 |
| `docs/images/proxy.png` | 代理路径 | 待补充 |
| `docs/images/response-table.png` | 响应表格 | 待补充 |
| `docs/images/response-table-search.png` | 表格搜索（可选） | 待补充 |
| `docs/images/replay.png` | 请求重发 | 待补充 |
| `docs/images/import-export.png` | 导出导入 | 待补充 |
| `docs/images/initiator.png` | 调用链（可选） | 待补充 |
| `docs/images/json-formatter.png` | JSON 格式化（可选） | 待补充 |

放好文件后：找到对应章节上方的 `<!-- ![…](…) -->`，去掉注释即可显示图片。

---

## 功能一览（简表）

| 功能 | 说明 |
|------|------|
| 网络捕获 | 自动记录 XHR/Fetch |
| 请求列表 | 名称 + Path + 别名；失败红字；业务码列 |
| 详情面板 | 概要、响应/请求内容与头、调用链、JSON格式化 |
| JSON 树 / 表格 | Preview 树形折叠；对象数组可切表格 |
| JSON 格式化 | 左原文右美化高亮；压缩/复制/下载；可载入请求或响应体 |
| 接口别名 | 方法 + 路径持久化；动态 ID 剥离 |
| 代理前缀 | 工具栏 / 导出 JSON 的 `proxy` |
| 过滤与搜索 | URL/别名过滤；JSON/表格单元格搜索 |
| 导出 / 导入 | 别名批量备份与恢复 |
| 重新发送 | 可改 URL / Query / 头 / Body 后 XHR 重发 |

---

## 接口别名（细则）

### 存储位置

别名保存在 **扩展本地存储**（`chrome.storage.local`），不是网页 localStorage。

| 存储键 | 内容 |
|--------|------|
| `networkExplorerAliases` | 接口别名映射 |
| `networkExplorerSettings` | 面板设置（列宽、排序、代理前缀、表格/树偏好等） |

实现见 [`panel/lib/storage.js`](panel/lib/storage.js)。

### 清缓存后还在吗

日常清浏览缓存一般**不会**丢。卸载扩展、清除扩展数据、换机未备份会丢失。重要别名请 **⬇ 导出** 备份。

### 别名键规则

| 规则 | 说明 |
|------|------|
| 忽略 host | 不同 IP 同路径共用别名 |
| 剥离末尾 ID | 纯数字、UUID 等动态段去掉 |
| 保留语义段 | `list`、`getInfo` 等保留 |

| 实际请求 URL | 别名键 |
|--------------|--------|
| `GET http://192.168.11.120:8080/system/user/getInfo` | `GET /system/user/getInfo` |
| `DELETE http://host/vsp-metadata/datasets/117` | `DELETE /vsp-metadata/datasets` |

### 导出 JSON 结构

```json
{
  "exportedAt": "2026-06-17T06:42:45.845Z",
  "version": "1.7.3",
  "proxy": "/dev-api",
  "aliases": {
    "GET /system/user/getInfo": "用户信息"
  },
  "records": []
}
```

| 字段 | 作用 |
|------|------|
| **`aliases`** | 别名主表，导入写入 storage（**批量改这里**） |
| **`proxy`** | 代理前缀，导入写入设置 |
| **`records`** | 会话快照，不持久化 |

**导入优先级**：同键时 **`aliases` 覆盖 `records`**。最小备份可只保留 `{ "aliases": { … } }`。

示例：[`aliases.example.json`](aliases.example.json)

---

## 数据持久化

| 数据 | 持久化 | 说明 |
|------|--------|------|
| 接口别名 | ✅ | `chrome.storage.local` |
| 面板设置 | ✅ | 含代理、jsonPreviewMode 等 |
| 请求列表 | ❌ 默认 | 可勾选「保留记录」 |
| 请求详情体 | ❌ | 需重新捕获或导出快照 |

---

## 搜索与过滤

- **顶部过滤**：URL / 名称 / 别名 / 方法 / 状态码；「全字」与详情联动
- **JSON 树搜索**：Aa / 模糊 / 全字 / 循环；命中行黄底
- **表格搜索**：匹配列名或单元格值；命中格黄底，↑/↓ 跳到对应单元格（不带动外层乱滚）

---

## 调用链（细则）

1. **Request call stack**：展开 `stack.parent`；过滤 `node_modules` / axios
2. **点击跳转 Sources**
3. **Request initiator chain**：可点已捕获请求切换

---

## 重新发送（细则）

| 子 Tab | 说明 |
|--------|------|
| Preview | 只读 JsonTree |
| Request | 原始文本 |
| 重发 | 可编辑 URL / Query / Body + 重新发送 |

- 页面内 XHR，`withCredentials: false`
- 自动剔除非法 Header；重发锁防连点
- 请在**原始请求**上重发，勿选红色失败条目

---

## 目录别名（Folder Alias）

与扩展功能独立，供编辑器文件树显示中文名：

- [`folder-alias.json`](folder-alias.json) — 可提交
- [`private-folder-alias.json`](private-folder-alias.json) — 本机私有（已 gitignore）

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
├── docs/
│   └── images/                 # README 配图（见上表）
├── panel/
│   ├── panel.html / panel.css / panel.js
│   └── lib/                    # storage、json-tree、json-table、json-formatter、replay-… 等
├── folder-alias.json
├── private-folder-alias.json
└── aliases.example.json
```

---

## 版本

| 项目 | 值 |
|------|-----|
| 当前版本 | **1.7.3** |
| 面板内显示 | 1.7.3（工具栏） |

<details>
<summary>更新记录（1.5.x – 1.7.x）</summary>

| 版本 | 变更摘要 |
|------|----------|
| **1.7.3** | 详情新增「JSON格式化」Tab：双栏美化高亮、压缩/复制/下载、载入请求或响应体 |
| **1.7.2** | 重发 Tab 支持编辑完整 Request URL；与 Query 表双向同步 |
| **1.7.1** | Preview 恢复 JsonTree；重发独立子 Tab |
| **1.7.0** | 调用链增强；请求重发 |
| **1.6.7** | 别名键仅「方法 + 路径」，跨环境共用 |
| **1.6.6** | 末尾动态 ID 剥离 |
| **1.6.5** | Form Data 键值对展示 |
| **1.5.0+** | Preview/Response、JSON 右键、全字匹配、业务码列等 |

</details>
