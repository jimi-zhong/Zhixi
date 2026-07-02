# CORS 跨域问题修复记录

## 问题描述
- 前端地址: `http://10.40.219.45:3001`
- 后端地址: `http://localhost:8503`
- 错误信息: `Access to fetch at 'http://localhost:8503/...' from origin 'http://10.40.219.45:3001' has been blocked by CORS policy`
- 后端日志显示: `OPTIONS /api/conversations HTTP/1.1" 400 Bad Request`

## 根本原因
前端运行的 IP 地址 `10.40.219.45` 不在后端 CORS 白名单中，导致浏览器阻止跨域请求。

## 修改内容

### 文件: `.env`

**修改前:**
```
DEV_HOSTS=localhost,127.0.0.1,10.40.219.41,zhixi-test.app.fat.woa.com
```

**修改后:**
```
DEV_HOSTS=localhost,127.0.0.1,10.40.219.41,10.40.219.45,zhixi-test.app.fat.woa.com
```

**变更说明:** 在 `DEV_HOSTS` 中添加了 `10.40.219.45`，允许该 IP 地址的跨域请求。

## 操作步骤
1. 备份原始 `.env` 文件
2. 修改 `.env` 文件，添加 `10.40.219.45` 到 `DEV_HOSTS`
3. 重启后端服务: `python main_api.py`
4. 测试文件上传功能

## 还原方法
如果需要还原，将 `.env` 文件中的 `DEV_HOSTS` 改回：
```
DEV_HOSTS=localhost,127.0.0.1,10.40.219.41,zhixi-test.app.fat.woa.com
```

## 修改时间
2026-03-12

## 修改人
Claude (AI Assistant)
