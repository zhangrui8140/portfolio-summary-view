# 部署说明

这是第一批可在本机运行的程序。不要把它当成生产托管，也不要写入真实密码或真实持仓。

## 首次启动

1. 安装 Node.js 22。
2. 复制 `.env.example` 为 `.env` 只在需要改端口或关闭测试台时。默认值可以直接用。
3. `npm install`
4. `npm test`
5. `npm run dev` 或 `npm run build && npm start`

空的 `DATABASE_PATH` 会自动种入：

- 两枚测试账号
- 四只基金和五只股票的**虚构**份额与成本

持仓数字是整数演示值，例如黄金联接 1000 份、成本净值 1.5。它们不是真实账户。重新种入：停掉进程，删除 sqlite 文件，再启动。

健康检查：`GET /api/health`，无需登录。返回 `ok: true` 和 `db: "up"`。

## 测试账号

只给本地和测试环境使用：

| 账号 | 密码 |
| --- | --- |
| demo | demo-portfolio-2026 |
| reviewer | reviewer-portfolio-2026 |

没有注册入口。以后若放到自己的登录后面，把 `ENABLE_TEST_TRIGGERS=false`。本批没有 Base44 集成。

## 构建产物

`npm run build` 生成：

- `dist/client` 静态页面
- `dist/server/index.js` 单文件接口，只依赖 Node 自带模块

`npm start` 会设置 `SERVE_STATIC=true`，用 47231 端口同时提供页面和接口。

`artifacts/portfolio-monitor.tgz` 打包了 `dist`、`package.json`、说明和 `.env.example`。在解压目录执行 `npm start` 即可，不需要再安装依赖。

## 手动触发

登录后打开「测试台」，或用 curl。把 `COOKIE` 换成登录响应里的 `pm_session`。

```bash
curl -c /tmp/pm.ck -H 'content-type: application/json' \
  -d '{"username":"demo","password":"demo-portfolio-2026"}' \
  http://127.0.0.1:47231/api/auth/login

curl -b /tmp/pm.ck -H 'content-type: application/json' \
  -d '{"slot":"11:20","mode":"live"}' \
  http://127.0.0.1:47231/api/test/jobs/fund-estimate

curl -b /tmp/pm.ck -H 'content-type: application/json' \
  -d '{"slot":"14:30","mode":"live"}' \
  http://127.0.0.1:47231/api/test/jobs/fund-estimate

curl -b /tmp/pm.ck -H 'content-type: application/json' \
  -d '{"mode":"live"}' \
  http://127.0.0.1:47231/api/test/jobs/nav-calibration

curl -b /tmp/pm.ck -H 'content-type: application/json' \
  -d '{"mode":"live"}' \
  http://127.0.0.1:47231/api/test/jobs/stock-preopen

curl -b /tmp/pm.ck -H 'content-type: application/json' \
  -d '{"mode":"live"}' \
  http://127.0.0.1:47231/api/test/jobs/stock-range
```

演示注入把 `mode` 设为 `inject`，并附上 `inject` 对象。服务端会把来源改写成「测试注入」。没有 `http` 或 `https` 链接的新闻不会出现在页面上。`force: true` 可以在非交易日写入，便于测试。

`GET /api/test/jobs` 列出这五个入口。

## 数据从哪里来

公开页面，不需要密钥：

- 基金估值和净值：天天基金
- 股票、沪深300、黄金 ETF：腾讯行情
- 上海金 Au99.99：新浪行情
- 中证指数收盘：中证指数公司
- 公司公告和行业新闻：东方财富
- 政策：中国政府网 https://www.gov.cn

某个来源失败或不是目标交易日时，对应格子是「未查到」。

## 交易日

2026 年休市按上海证券交易所上证公告〔2025〕45号。周六周日始终休市，含调休上班的周末。其他年份只排除周末，节假日表没有覆盖到的日期需要自行补进 `src/shared/time.ts`。
