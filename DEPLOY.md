# 部署说明

> **协作交接提示（2026-12-21）**：本文件保留历史服务器拓扑、路径与运维步骤，不代表最新版本已部署到服务器。当前 GitHub `main` 的联调成果只在本地副本验证；上线需单独获得发布授权、先同步 API 迁移审批并备份。实际运行/构建方式与当前状态以 [README.md](README.md) 为准；端口、子路径、环境和本轮验证范围如有差异，先按 README 核对。

线上拓扑与发布步骤。除注明「本机」的步骤外均在服务器 `47.96.10.53` 执行。

## 拓扑

```
浏览器 → nginx 18765（/servicesys/）→ 127.0.0.1:18767（Next）
        → /servicesys/api/* → 127.0.0.1:8011（FastAPI）
        → PostgreSQL 127.0.0.1:55434，库 zhuogong_dev，schema zg
```

| 组件 | 路径 | 端口 | systemd |
| --- | --- | --- | --- |
| 前端 | `/opt/szumiee-service-web` | 18767 | `szumiee-service-web` |
| 后端 | `/opt/szumiee-service-api` | 8011 | `szumiee-service-api` |
| nginx | `/www/server/panel/vhost/nginx/szumiee-zg-18765.conf` | 18765 | 宝塔 nginx |

18765 同时承载 `/adminsys/`，由他人维护。

## 构建与发布（本机执行构建）

```bash
NEXT_BASE_PATH=/servicesys npm ci
NEXT_BASE_PATH=/servicesys npm run build
cp -r .next/static .next/standalone/.next/static
cp -r public      .next/standalone/public
tar czf web.tar.gz -C .next/standalone .
scp web.tar.gz root@47.96.10.53:/tmp/
```

服务器替换并重启：

```bash
cd /opt/szumiee-service-web
rm -rf .next node_modules public server.js package.json
tar xzf /tmp/web.tar.gz
systemctl restart szumiee-service-web
```

systemd 单元：`deploy/szumiee-service-web.service`，`SERVICE_API_URL=http://127.0.0.1:8011`、`PORT=18767`。

## nginx

在 18765 的 server 块中追加，不改动其他 location：

```nginx
location /servicesys/ {
    proxy_cache off;
    proxy_pass http://127.0.0.1:18767;
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Proto https;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 120s;
}
```

```bash
cp szumiee-zg-18765.conf szumiee-zg-18765.conf.bak-$(date +%Y%m%d%H%M%S)
/www/server/nginx/sbin/nginx -t && /www/server/nginx/sbin/nginx -s reload
```

规则：只追加缺失的 location；改前备份；`nginx -t` 通过才 reload。该文件由管理后台的部署脚本整体生成，整份改写会删除本段。

## 验证

```bash
curl -sk -o /dev/null -w '%{http_code}\n' https://127.0.0.1:18765/servicesys/login          # 200
curl -sk -o /dev/null -w '%{http_code}\n' https://127.0.0.1:18765/servicesys/learning.css   # 200
curl -s  http://127.0.0.1:8011/health                                                       # {"status":"ok"}
```

登录一次，确认进度页能加载数据。

## 故障对照

| 现象 | 原因 |
| --- | --- |
| 打开 `/servicesys/...` 显示管理后台页面 | nginx 的 location 被覆盖 |
| 登录返回 405 | 同上，请求落到静态站 |
| 页面 404 | 前端服务未启动，或产物缺 `public` |
| 样式丢失 | 产物缺 `.next/static` |
| 登录成功但刷新 401 | 后端 `COOKIE_PATH` 不是 `/servicesys/api` |
| 进度接口 500 | 后端未执行 `0002` 迁移 |

## 回滚

```bash
systemctl stop szumiee-service-web szumiee-service-api
systemctl disable szumiee-service-web szumiee-service-api
# 删除 nginx 中的 location /servicesys/，然后 nginx -t && nginx -s reload
```

## 凭据边界

服务器凭据与数据库密码不在仓库中，需向负责人申请。联调账号密码与用户名相同，仅用于预览环境。
