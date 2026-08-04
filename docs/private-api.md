# readNeo 私有只读 API

这是一组给个人 AI、脚本或自动化工具使用的只读接口。它只返回规范化后的微信读书书架、笔记和阅读统计，不支持写入微信读书。

当前线上地址：

```text
https://readneo.yzr-stack.top
```

## 1. 鉴权

所有 `/api/v1/*` 请求都需要 Bearer Token：

```http
Authorization: Bearer <READNEO_ACCESS_TOKEN>
```

这里的 `READNEO_ACCESS_TOKEN` 是邀请兑换后只显示一次的个人访问令牌。每个 Token 只关联一位用户的微信读书数据。它和微信读书 API Key 不同；后者由用户在邀请页面提交，经过验证后使用 AES-256-GCM 加密保存在服务器，不应发送给 AI 或写入 URL。

示例：

```bash
export READNEO_BASE_URL='https://readneo.yzr-stack.top'
export READNEO_ACCESS_TOKEN='替换为你的 readNeo Bearer Token'

curl --fail \
  -H "Authorization: Bearer ${READNEO_ACCESS_TOKEN}" \
  "${READNEO_BASE_URL}/api/v1/books"
```

不要把真实 Token 提交到 Git、放进前端代码、URL、日志或聊天记录。服务端响应使用
`Cache-Control: no-store`，并按 `Authorization` 区分缓存。

## 2. 接口总览

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/api/v1` | 查看接口说明 |
| GET | `/api/v1/docs` | 获取本 Markdown 文档 |
| GET | `/api/v1/books` | 获取书架 |
| GET | `/api/v1/notebooks` | 获取笔记本概览 |
| GET | `/api/v1/notes?bookId=<bookId>` | 获取一本书的划线和个人想法 |
| GET | `/api/v1/stats?mode=<mode>` | 获取阅读统计 |

## 3. 查看接口说明

```bash
curl --fail \
  -H "Authorization: Bearer ${READNEO_ACCESS_TOKEN}" \
  "${READNEO_BASE_URL}/api/v1"
```

也可以直接读取本 Markdown 文档，便于支持 HTTP 工具的 AI 自动发现接口、参数和示例：

```bash
curl --fail \
  -H "Authorization: Bearer ${READNEO_ACCESS_TOKEN}" \
  "${READNEO_BASE_URL}/api/v1/docs"
```

响应示例：

```json
{
  "name": "readNeo private read API",
  "version": "v1",
  "authentication": "Authorization: Bearer <READNEO_ACCESS_TOKEN>",
  "endpoints": [
    {
      "method": "GET",
      "path": "/api/v1/docs",
      "description": "Read this API documentation as Markdown"
    },
    {
      "method": "GET",
      "path": "/api/v1/books",
      "description": "Read the WeRead shelf"
    }
  ]
}
```

## 4. 获取书架

```bash
curl --fail \
  -H "Authorization: Bearer ${READNEO_ACCESS_TOKEN}" \
  "${READNEO_BASE_URL}/api/v1/books"
```

响应结构：

```json
{
  "books": [
    {
      "bookId": "33091654",
      "title": "精力管理",
      "author": "吉姆·洛尔 托尼·施瓦茨",
      "cover": "https://...",
      "finished": false,
      "progress": 0.42,
      "readingTime": 3600,
      "updateTime": 1735689600,
      "shelfType": "book",
      "deepLink": "weread://reading?bId=33091654"
    }
  ]
}
```

字段说明：

- `bookId`：微信读书书籍 ID。获取笔记时必须使用它。
- `progress`：阅读进度；没有数据时为 `null`。
- `readingTime`：累计阅读时长，单位为秒；没有数据时为 `null`。
- `shelfType`：`book` 或 `album`。
- `deepLink`：可选的微信读书 App 深链接。

按书名查找并获取 ID：

```bash
book_id="$(curl --fail -sS \
  -H "Authorization: Bearer ${READNEO_ACCESS_TOKEN}" \
  "${READNEO_BASE_URL}/api/v1/books" \
  | jq -r '.books[] | select(.title == "精力管理") | .bookId' \
  | head -n 1)"
```

## 5. 获取笔记本概览

```bash
curl --fail \
  -H "Authorization: Bearer ${READNEO_ACCESS_TOKEN}" \
  "${READNEO_BASE_URL}/api/v1/notebooks"
```

响应结构：

```json
{
  "notebooks": [
    {
      "bookId": "33091654",
      "title": "精力管理",
      "author": "吉姆·洛尔 托尼·施瓦茨",
      "cover": "https://...",
      "noteCount": 1,
      "reviewCount": 0,
      "bookmarkCount": 1,
      "readingProgress": 0.42,
      "deepLink": "weread://reading?bId=33091654"
    }
  ],
  "totals": {
    "notes": 1,
    "reviews": 0,
    "bookmarks": 1,
    "items": 2
  }
}
```

## 6. 获取一本书的划线和个人笔记

`bookId` 必须提供，且只能出现一次；允许的字符是字母、数字、下划线和连字符。

```bash
curl --fail \
  -H "Authorization: Bearer ${READNEO_ACCESS_TOKEN}" \
  --get \
  --data-urlencode "bookId=${book_id}" \
  "${READNEO_BASE_URL}/api/v1/notes"
```

响应结构：

```json
{
  "bookId": "33091654",
  "notes": [
    {
      "type": "highlight",
      "text": "精力就是做事情的能力。包括体能、情感、思维、意志四个方面。",
      "abstract": null,
      "chapter": "第一章 什么是精力及如何管理精力",
      "chapterUid": "20",
      "range": "446-475",
      "reviewId": null,
      "userVid": null,
      "bookId": "33091654",
      "deepLink": "weread://bestbookmark?bookId=33091654&chapterUid=20&rangeStart=446&rangeEnd=475"
    },
    {
      "type": "thought",
      "text": "我的个人想法",
      "abstract": null,
      "chapter": "第一章",
      "chapterUid": "20",
      "range": null,
      "reviewId": "review-id",
      "userVid": null,
      "bookId": "33091654",
      "deepLink": "weread://reviewDetail?reviewId=review-id&reviewType=1&style=1&isFromBook=0&isLike=0&s=book_review&promoteId=book_review"
    }
  ]
}
```

`type` 只有两种：

- `highlight`：划线。通常有 `range` 和 `chapterUid`，可生成定位到原文的深链接。
- `thought`：个人想法/评论。通常有 `reviewId`，可生成定位到评论详情的深链接。

如果缺少定位所需字段，`deepLink` 会是 `null`，但文本仍会保留。

## 7. 阅读统计

`mode` 必填，可选值：`overall`、`monthly`、`weekly`。
`baseTime` 可选，是 Unix 秒级时间戳；取值范围为 `0` 到 `4102444800`。

```bash
# 总体统计
curl --fail \
  -H "Authorization: Bearer ${READNEO_ACCESS_TOKEN}" \
  "${READNEO_BASE_URL}/api/v1/stats?mode=overall"

# 月度统计
curl --fail \
  -H "Authorization: Bearer ${READNEO_ACCESS_TOKEN}" \
  "${READNEO_BASE_URL}/api/v1/stats?mode=monthly&baseTime=1735689600"

# 周统计
curl --fail \
  -H "Authorization: Bearer ${READNEO_ACCESS_TOKEN}" \
  "${READNEO_BASE_URL}/api/v1/stats?mode=weekly&baseTime=1735689600"
```

响应字段包括：

- `totalReadTime`：总阅读时长，秒。
- `readDays`：阅读天数。
- `dayAverageReadTime`：日均阅读时长，秒。
- `compare`：与对应比较周期的数值，没有时为 `null`。
- `readTimes`：时间戳到阅读秒数的映射。
- `readLongest`：阅读时长较高的书籍列表。
- `preferCategories`：偏好分类统计。
- `preferTimeWord`：偏好的阅读时间描述。

## 8. JavaScript 示例

```js
const baseUrl = 'https://readneo.yzr-stack.top'
const token = process.env.READNEO_ACCESS_TOKEN

async function readNeo(path) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  })

  const body = await response.json()
  if (!response.ok) {
    throw new Error(`${response.status}: ${body.error?.message ?? 'request failed'}`)
  }
  return body
}

const books = await readNeo('/api/v1/books')
const book = books.books.find((item) => item.title === '精力管理')
if (!book) throw new Error('book not found')

const notes = await readNeo(`/api/v1/notes?bookId=${encodeURIComponent(book.bookId)}`)
console.log(notes.notes)
```

## 9. 错误处理

错误响应统一为：

```json
{
  "error": {
    "code": "unauthorized",
    "message": "Unauthorized"
  }
}
```

常见状态码：

| 状态码 | `error.code` | 含义 |
| --- | --- | --- |
| 400 | `invalid_query` | 查询参数缺失、重复或格式不合法 |
| 401 | `unauthorized` | Token 缺失或错误 |
| 502 | `upstream_unavailable` | 微信读书上游暂时不可用 |
| 503 | `service_unavailable` | 多用户存储、主密钥或微信读书凭证不可用 |
| 429 | — | Nginx 请求频率超过限制 |

API 是只读接口，不接受任意 `apiName` 转发，也不支持 POST、PUT 或 DELETE。邀请兑换使用独立的网页流程，不属于提供给 AI 的 `/api/v1/*` 接口。
