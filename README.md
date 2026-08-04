# readNeo

你的微信读书数据面板 -- 连接微信读书 Skill API，可视化书架、阅读统计、笔记划线，一键导出到 Notion 和 Flomo。

## 小程序版本 - NoteMover 🔥

<img width="7200" height="5400" alt="IMG_1180" src="https://github.com/user-attachments/assets/1a04686c-8143-4655-a9e2-b9004b589d38" />
<img width="430" height="430" alt="download" src="https://github.com/user-attachments/assets/600ed168-1997-4a02-a2d4-a24759eba0f4" />


## 功能

- **书架管理** -- 同步微信读书书架，浏览全部藏书与阅读进度
- **阅读统计** -- 可视化阅读时长、天数、趋势图表，洞察阅读习惯
- **笔记与划线** -- 按书分类浏览高亮和笔记，支持复制与跳转原文
- **书城搜索** -- 搜索微信读书书城，按类型筛选电子书、网文、听书
- **个性化推荐** -- 基于阅读偏好获取微信读书的书籍推荐
- **书评点评** -- 查看热门书评与个人想法
- **数据导出** -- 导出为 Markdown ZIP，同步到 Flomo 或 Notion

## 快速开始

1. 打开微信读书 App
2. 进入「我」→「设置」→「微信读书 Skill」
3. 滚到底部复制生成的 API Key
4. 打开 readNeo，粘贴 API Key 即可使用

## 个人私有 AI 数据接口

完整使用说明见：[docs/private-api.md](docs/private-api.md)。

readNeo 提供了一组单用户、只读的服务端接口，供外部 AI 获取书架、笔记和阅读统计。接口不透传任意微信读书 `apiName`，统一使用环境变量中的服务端凭证，并要求独立的 Bearer Token。

复制 [.env.example](.env.example) 为部署环境的 `.env.local`（或由进程管理器注入），填写：

```bash
READNEO_WEREAD_API_KEY=你的微信读书 Skill API Key
READNEO_API_TOKEN=至少32字符的随机访问令牌
```

`READNEO_WEREAD_API_KEY` 只在服务端读取，不会返回给请求方，也不会进入客户端 bundle。`READNEO_API_TOKEN` 必须至少 32 个字符；未配置或过短时接口会 fail closed，缺失或错误的令牌都会返回相同的 `401 Unauthorized`。

可用接口：

- `GET /api/v1`：已鉴权的接口说明
- `GET /api/v1/books`：书架
- `GET /api/v1/notebooks`：笔记本概览
- `GET /api/v1/notes?bookId=<bookId>`：某本书的划线和个人想法，包含可用的微信读书 deep link
- `GET /api/v1/stats?mode=overall|monthly|weekly&baseTime=<unix-seconds>`：阅读统计

示例：

```bash
export READNEO_API_TOKEN='替换为你的 readNeo API Token'
curl -H "Authorization: Bearer $READNEO_API_TOKEN" https://readneo.example.com/api/v1/books
curl -H "Authorization: Bearer $READNEO_API_TOKEN" \
  'https://readneo.example.com/api/v1/notes?bookId=你的书籍ID'
curl -H "Authorization: Bearer $READNEO_API_TOKEN" \
  'https://readneo.example.com/api/v1/stats?mode=monthly'
```

网页仍然可以使用浏览器本地保存的微信读书 API Key，通过原有 `/api/weread` 代理工作；新增 `/api/v1/*` 则使用服务器环境变量，不会读取浏览器提交的 API Key。这个版本是个人单实例设计，不包含数据库、多用户、写入接口或 MCP 服务。

Token 应定期轮换。轮换时先生成新的 `READNEO_API_TOKEN`，更新服务器环境并重启应用，确认新 Token 可用后再停止使用旧 Token；不要把真实 Token 提交到 Git 或写进 `.env.example`。

## 技术栈

- [Next.js 16](https://nextjs.org) -- React 全栈框架
- [Tailwind CSS v4](https://tailwindcss.com) -- 原子化 CSS
- [shadcn/ui](https://ui.shadcn.com) -- 组件库
- [Recharts](https://recharts.org) -- 数据可视化
- [SWR](https://swr.vercel.app) -- 数据请求
- [Zustand](https://zustand.docs.pmnd.rs) -- 状态管理

## 隐私

网页端的数据配置仍存储在浏览器本地（localStorage），原有网页请求继续通过服务端代理转发。启用私有 AI 接口后，服务器会在请求时使用 `READNEO_WEREAD_API_KEY` 从微信读书读取数据，并只返回规范化的只读数据；外部调用方必须提供独立的 `READNEO_API_TOKEN`。不要将任一真实凭证写入仓库、日志或客户端代码。

## 开发

```bash
pnpm install
pnpm dev
```

打开 [http://localhost:3000](http://localhost:3000) 查看。

## 许可

MIT
