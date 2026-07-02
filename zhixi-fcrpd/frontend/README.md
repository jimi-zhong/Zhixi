
  # 法律智能系统UI界面

  This is a code bundle for 法律智能系统UI界面. The original project is available at https://www.figma.com/design/hf9nARhq1Vgk6xzpXjOBCr/%E6%B3%95%E5%BE%8B%E6%99%BA%E8%83%BD%E7%B3%BB%E7%BB%9FUI%E7%95%8C%E9%9D%A2.

  ## 开发运行

  1. 安装依赖：
  
     npm i

  2. 配置环境变量（端口与 API 地址）：

     - 复制示例文件：

       cp .env.example .env.local

     - 按需修改 `.env.local` 中的变量：

      - `FRONTEND_PORT`：开发服务器端口（需与后端 `.env` 中保持一致，默认 `3001`）。
       - `FRONTEND_OPEN_BROWSER`：是否自动打开浏览器窗口，默认 `true`。
      - `VITE_API_BASE_URL`：前端访问的后端地址（本地开发默认 `http://localhost:8503`）。

     说明：前端通过 Vite 在构建期注入 `FRONTEND_*` 与 `VITE_*` 变量，代码会读取 `import.meta.env.VITE_API_BASE_URL` 作为后端地址。后端 FastAPI 需开启相应 CORS 源（默认自动根据 `.env` 推导本地端口）。

  3. 启动开发服务：

     npm run dev

  4. 构建生产包：

     npm run build

  ## 接口说明（约定）

  - 对话接口（SSE）：`POST {VITE_API_BASE_URL}/api/v1/chat`
    - Content-Type: `application/json`
    - Accept: `text/event-stream`
    - 文档对比分析模块（module_name = "文档对比分析"）返回 JSON，其余模块返回 SSE。

  - 上传接口：`POST {VITE_API_BASE_URL}/api/v1/upload`
    - multipart/form-data，字段名 `file`
    - 返回：`{ file_path: string, filename: string }`

  - 下载地址（后端已挂载静态目录）：
    - 文档对比产物：`{VITE_API_BASE_URL}/downloads/{filename}`
    - 合同审核产物：`{VITE_API_BASE_URL}/downloads-reviewed/{filename}`
  
