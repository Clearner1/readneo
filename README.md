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

readNeo 提供了一组只读的服务端接口，供外部 AI 获取书架、笔记和阅读统计。每个客户端使用独立 Bearer Token，只能读取与该 Token 绑定的微信读书数据。Bearer Token 和邀请只保存 SHA-256 摘要，微信读书 API Key 使用 AES-256-GCM 加密后存入本机 SQLite。

多用户模式需要同时配置：

```bash
READNEO_MASTER_KEY=64位十六进制主密钥
READNEO_DATABASE_PATH=/var/lib/readneo/readneo.db
READNEO_PUBLIC_URL=https://readneo.example.com
```

主密钥可以使用 `openssl rand -hex 32` 生成。生产部署通过 systemd `StateDirectory=readneo` 创建权限为 `0700` 的 `/var/lib/readneo`。完整迁移和邀请命令见 [docs/deployment.md](docs/deployment.md)。

旧的 `READNEO_WEREAD_API_KEY` + `READNEO_API_TOKEN` 单用户配置仍可继续使用；启用空的多用户数据库时会将它们一次性迁移为 owner。只配置主密钥或数据库路径其中之一会 fail closed，不会静默回退。

可用接口：

- `GET /api/v1`：已鉴权的接口说明
- `GET /api/v1/docs`：以 Markdown 返回完整 API 文档，便于 AI 自动发现接口
- `GET /api/v1/books`：书架
- `GET /api/v1/notebooks`：笔记本概览
- `GET /api/v1/notes?bookId=<bookId>`：某本书的划线和个人想法，包含可用的微信读书 deep link
- `GET /api/v1/stats?mode=overall|monthly|weekly&baseTime=<unix-seconds>`：阅读统计

示例：

```bash
export READNEO_ACCESS_TOKEN='替换为你的 readNeo Bearer Token'
curl -H "Authorization: Bearer $READNEO_ACCESS_TOKEN" https://readneo.example.com/api/v1/books
curl -H "Authorization: Bearer $READNEO_ACCESS_TOKEN" \
  'https://readneo.example.com/api/v1/notes?bookId=你的书籍ID'
curl -H "Authorization: Bearer $READNEO_ACCESS_TOKEN" \
  'https://readneo.example.com/api/v1/stats?mode=monthly'
```

网页仍然可以使用浏览器本地保存的微信读书 API Key，通过受限的 `/api/weread` 只读代理工作；`/api/v1/*` 则通过 Bearer Token 找到各自加密保存的微信读书 Key。项目不包含账户密码、OAuth、JWT、公共注册或微信读书写入接口。

## 技术栈

- [Next.js 16](https://nextjs.org) -- React 全栈框架
- [Tailwind CSS v4](https://tailwindcss.com) -- 原子化 CSS
- [shadcn/ui](https://ui.shadcn.com) -- 组件库
- [Recharts](https://recharts.org) -- 数据可视化
- [SWR](https://swr.vercel.app) -- 数据请求
- [Zustand](https://zustand.docs.pmnd.rs) -- 状态管理

## 隐私

网页端的数据配置仍存储在浏览器本地（localStorage），网页请求继续通过服务端代理转发。多用户 AI 接口会在服务器内解密当前客户端的微信读书 Key，并只返回规范化的只读数据。服务器管理员和能够读取主密钥的进程仍属于信任边界；不要将任何真实凭证写入仓库、URL、日志或客户端代码。

## 开发

```bash
pnpm install
pnpm dev
```

打开 [http://localhost:3000](http://localhost:3000) 查看。

## 许可

MIT
