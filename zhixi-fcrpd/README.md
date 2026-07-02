# 止息 AI 投诉处理系统

## 项目简介

止息（Zhixi）是一个基于人工智能的智能投诉处理系统，专门用于处理各类投诉举报案件。系统结合了先进的自然语言处理技术和专业的法律知识库，能够自动分析投诉材料、生成处理报告，并提供智能问答服务。

### 主要功能

- **智能投诉处理**：自动分析投诉材料，生成专业处理报告，支持多种投诉类别
- **知识库问答**：基于向量检索的知识问答，多源知识整合，实时信息更新
- **文件处理能力**：支持PDF、Word、Excel文档，自动文本提取和分析，多格式文件上传
- **对话管理**：多轮对话上下文保持，对话历史记录，会话状态管理

## 技术栈

### 后端技术栈
- **Web框架**：FastAPI
- **编程语言**：Python 3.6.8+
- **数据库**：SQLite
- **ORM**：SQLAlchemy 2.0+
- **AI框架**：LangChain, LangGraph
- **向量数据库**：ChromaDB
- **文档处理**：PyPDF, Docx2txt, Unstructured
- **HTTP客户端**：HTTPX, Requests
- **环境配置**：Python-dotenv

### 前端技术栈
- **框架**：React 18.3+
- **语言**：TypeScript
- **构建工具**：Vite 6.3+
- **UI组件**：Radix UI + TailwindCSS
- **状态管理**：Zustand
- **路由**：React Router DOM
- **表单处理**：React Hook Form

### 数据库
- **数据库类型**：SQLite
- **存储位置**：/data/storage/project.db

## 项目目录结构和文件说明

```
止息（rule.md符合版）/
├── Dockerfile                   # Docker部署文件
├── requirements.txt             # Python依赖
├── .dockerignore               # Docker构建忽略文件
├── .env.example                # 环境配置示例
├── .gitignore                  # Git忽略配置
├── main_api.py                 # 后端主程序
├── rule.md                     # 项目生成规则
├── README.md                   # 项目说明文档
├── agents.md                   # 智能代理配置说明
├── logo.png                    # 项目Logo
│
├── common/                     # 公共组件
│   ├── __init__.py
│   ├── components.py           # 通用组件
│   ├── embedding.py            # 向量嵌入处理
│   ├── prompts.py              # 提示词模板
│   ├── types.py                # 类型定义
│   ├── tools.py                # 工具函数
│   ├── retrievers/             # 检索器
│   │   └── __init__.py
│   └── services/               # 服务层
│       ├── __init__.py
│       ├── lang_bridge.py
│       └── retrieval_orchestrator.py
│
├── db/                         # 数据库层
│   ├── __init__.py
│   ├── database.py             # 数据库配置
│   └── models.py               # 数据模型
│
├── modules/                    # 业务模块
│   ├── agent_executor.py       # 代理执行器
│   └── workflows/              # 工作流
│       ├── complaint_report_workflow.py   # 投诉报告工作流
│       └── knowledge_base_workflow.py     # 知识库工作流
│
├── frontend/                   # 前端项目
│   ├── package.json            # 前端依赖
│   ├── vite.config.ts          # Vite配置
│   ├── index.html              # 前端入口HTML
│   ├── tailwind.config.js      # TailwindCSS配置
│   ├── .env.example            # 前端环境变量示例
│   ├── .env.local              # 前端本地环境变量
│   ├── public/                 # 公共静态资源
│   │   └── logo.png
│   └── src/                    # 源代码
│       ├── App.tsx             # 应用入口组件
│       ├── main.tsx            # 主入口文件
│       ├── index.css           # 全局样式
│       ├── assets/             # 资源文件
│       ├── components/         # React组件
│       │   ├── AppLayout.tsx
│       │   ├── ChatInterface.tsx
│       │   ├── Sidebar.tsx
│       │   ├── FileUploadArea.tsx
│       │   ├── ErrorBoundary.tsx
│       │   └── ui/             # UI组件
│       ├── pages/              # 页面组件
│       │   ├── ChatPage.tsx
│       │   ├── ContractReviewWorkspacePage.tsx
│       │   └── DeepResearchWorkspacePage.tsx
│       ├── hooks/              # 自定义Hook
│       │   └── useClauseSync.ts
│       ├── stores/             # 状态管理
│       │   ├── contractReviewStore.ts
│       │   └── deepResearchStore.ts
│       └── styles/             # 样式文件
│           └── globals.css
│
└── 样本/                       # 样本数据
    ├── 1、交易信息类/
    ├── 2、支付账户限制类/
    ├── 3、提现服务费类/
    ├── 4、实名认证类/
    ├── 5、交易年限额类/
    ├── 6、特约商户管理类/
    ├── 7、无证经营类/
    ├── 8、实体客户本地化经营类/
    ├── 9、条码支付类/
    ├── 10、外包服务商类/
    ├── 11、个人信息保护类/
    ├── 12、洗钱类举报/
    ├── 13、垄断和不正当竞争类举报/
    ├── 14、被诈骗类/
    ├── 15、被盗类/
    └── 16、赌博类/
```

## 项目依赖列表

### Python后端依赖

详见 [requirements.txt](./requirements.txt) 文件，主要依赖包括：

**Web框架**
- fastapi - 现代化的Web框架
- uvicorn[standard] - ASGI服务器
- flask - 轻量级Web框架
- flask-cors - Flask跨域支持

**数据模型与验证**
- pydantic>=2.0 - 数据验证
- SQLAlchemy>=2.0 - Python SQL工具包和ORM

**LangChain框架**
- langchain - 核心框架
- langchain-core - 核心组件
- langchain-community - 社区集成
- langchain-chroma - ChromaDB集成
- langchain-openai - OpenAI集成
- langchain-deepseek - DeepSeek集成
- langgraph - 工作流图
- langchain-classic - 经典版本
- langchain-text-splitters - 文本分割

**LLM与嵌入提供商**
- dashscope - 阿里云通义千问

**文档加载器与解析器**
- unstructured - 非结构化数据处理
- pypdf - PDF处理
- openpyxl - Excel处理
- docx2txt - Word文档处理

**向量数据库**
- chromadb - 向量数据库客户端

**检索与排名**
- rank_bm25 - BM25检索
- sentence-transformers - 句子转换器
- langchain-tavily - Tavily搜索集成
- tavily-python - Tavily API客户端

**HTTP客户端**
- httpx - 异步HTTP客户端
- requests - HTTP库

**数值与文本工具**
- numpy - 数值计算
- pandas - 数据处理
- accelerate - 模型加速
- thefuzz[speedup] - 模糊匹配
- python-Levenshtein - 字符串相似度
- tqdm - 进度条

**文档生成**
- python-docx - Word文档生成
- pymupdf - PDF处理

**环境配置**
- python-dotenv - 环境变量管理

**其他**
- streamlit - 数据应用框架
- python-multipart - 文件上传支持
- aiofiles - 异步文件操作

### Node.js前端依赖

详见 [frontend/package.json](./frontend/package.json) 文件，主要依赖包括：

**核心框架**
- react - React框架
- react-dom - React DOM

**UI组件**
- @radix-ui/* - Radix UI全套组件库

**样式**
- tailwindcss - 实用优先的CSS框架
- lucide-react - 图标库

**状态管理**
- zustand - 轻量级状态管理

**路由**
- react-router-dom - React路由

**表单处理**
- react-hook-form - 表单管理

**工具库**
- @radix-ui/react-dialog - 对话框
- @radix-ui/react-dropdown-menu - 下拉菜单
- @radix-ui/react-label - 标签
- @radix-ui/react-scroll-area - 滚动区域
- @radix-ui/react-select - 选择器
- @radix-ui/react-separator - 分隔符
- @radix-ui/react-slot - 插槽
- @radix-ui/react-tabs - 标签页
- @radix-ui/react-toast - 提示框
- @radix-ui/react-tooltip - 工具提示

**构建工具**
- vite - 构建工具
- typescript - TypeScript编译器

## 编译方式

### 后端编译

后端为Python项目，无需编译，直接运行即可：

```bash
# 安装依赖
pip install -r requirements.txt

# 启动后端服务
python main_api.py
```

### 前端编译

前端需要编译打包：

```bash
# 进入前端目录
cd frontend

# 安装依赖
npm install

# 开发环境运行
npm run dev

# 生产环境编译
npm run build
```

编译后的前端静态文件将生成在 `static/` 目录下。

## 部署方式

### Docker部署（推荐）

项目提供完整的Dockerfile，支持Docker容器化部署。

#### 1. 构建Docker镜像

```bash
# 在项目根目录执行
docker build -t zhixi-ai:latest .
```

#### 2. 运行Docker容器

```bash
# 运行容器，挂载数据目录
docker run -d \
  -p 8503:8503 \
  -v $(pwd)/data:/data/storage \
  --name zhixi-ai \
  zhixi-ai:latest
```

#### 3. 访问应用

- 前端界面：http://localhost:3001
- API文档：http://localhost:8503/docs
- 数据存储：/data/storage/project.db

#### Docker部署说明

- 容器使用Uvicorn + FastAPI统一处理前后端请求
- 前端静态资源通过FastAPI的StaticFiles挂载
- 数据库文件存储在 `/data/storage/project.db`
- `/data/storage` 目录会在运行时动态挂载，禁止在构建阶段写入数据
- 应用会在运行时自动检查并创建 `/data/storage` 目录

### 手动部署

#### 后端部署

```bash
# 安装依赖
pip install -r requirements.txt

# 启动服务
python main_api.py
```

后端服务将在 http://localhost:8503 运行

#### 前端部署

```bash
# 进入前端目录
cd frontend

# 安装依赖
npm install

# 编译前端
npm run build

# 编译后的静态文件在 static/ 目录
```

前端编译后，静态文件会通过FastAPI统一提供访问。

## 项目运行环境要求

### 系统要求

- **操作系统**：Linux/Windows/macOS
- **Python版本**：Python 3.6.8 或更高版本
- **Node.js版本**：Node.js 16 或更高版本（仅开发环境需要）
- **内存**：最低4GB，推荐8GB+
- **存储**：至少10GB可用空间

### Docker部署要求

- **Docker版本**：Docker 20.10+
- **Docker Compose版本**：Docker Compose 2.0+（可选）

## 环境配置说明

### 后端环境变量配置

复制 `.env.example` 为 `.env` 并配置以下变量：

```bash
# 后端服务配置
BACKEND_PORT=8503
BACKEND_HOST=0.0.0.0

# 前端开发服务器配置（仅开发环境）
FRONTEND_PORT=3001
FRONTEND_HOST=localhost

# CORS配置
FRONTEND_ADDITIONAL_PORTS=3000,5173
BACKEND_ADDITIONAL_PORTS=8502
DEV_HOSTS=localhost,127.0.0.1
CORS_ALLOW_ORIGINS=

# 数据库配置
DATABASE_URL=sqlite:///data/storage/project.db
DB_SQLITE_PATH=/data/storage/project.db

# AI服务配置（可选）
TAVILY_API_KEYS=your_tavily_api_keys_here
FEATURE_WIKIDATA=false
```

### 前端环境变量配置

复制 `frontend/.env.example` 为 `frontend/.env.local` 并配置：

```bash
VITE_API_BASE_URL=http://localhost:8503
VITE_WS_URL=ws://localhost:8503
```

### 重要配置说明

1. **数据库路径**：数据库必须存储在 `/data/storage/project.db`，该目录会在运行时动态挂载
2. **CORS配置**：生产环境需要根据实际情况配置CORS白名单
3. **API密钥**：如需使用AI服务，请配置相应的API密钥

## 其他必要的使用说明

### 统一登录对接

平台网关已对接统一登录，应用从HTTP请求头的 `Staffname` 字段获取用户名：

```python
from fastapi import Header

@app.get("/api/staff-info")
async def get_staff_info(
    staff_name: str = Header(default=None, description="员工姓名（通过请求头传递）")
):
    return {"staff_name": staff_name}
```

请求示例：
```bash
curl -H "Staffname: 张三" http://localhost:8503/api/staff-info
```

### API接口说明

#### 主要端点

**健康检查**
- `GET /` - 服务状态检查，返回前端页面

**对话管理**
- `GET /api/conversations` - 获取对话列表
- `POST /api/conversations` - 创建新对话
- `GET /api/conversations/{id}` - 获取对话详情
- `DELETE /api/conversations/{id}` - 删除对话

**智能聊天**
- `POST /api/v1/chat` - 发送聊天消息（支持流式响应）

**文件上传**
- `POST /api/v1/upload` - 上传文件处理

**API文档**
- `GET /docs` - Swagger UI交互式文档
- `GET /redoc` - ReDoc文档

### 流式响应

系统支持Server-Sent Events (SSE) 流式响应，实时返回AI处理进度和结果。

### 数据持久化说明

- **数据库文件**：存储在 `/data/storage/project.db`
- **知识库数据**：可存储在 `/data/storage/` 目录下
- **运行时检查**：应用启动时会自动检查并创建 `/data/storage` 目录
- **禁止构建写入**：禁止在Dockerfile构建阶段向 `/data/storage` 写入数据

### 安全性说明

- 使用SQLAlchemy ORM，自动防止SQL注入
- 使用Pydantic进行输入验证
- 支持从请求头获取用户信息（Staffname）
- 建议生产环境启用HTTPS

### 故障排除

1. **端口冲突**
   - 检查端口8503是否被占用
   - 修改环境变量中的端口配置

2. **数据库连接失败**
   - 确认 `/data/storage` 目录权限
   - 验证数据库文件路径配置

3. **依赖安装失败**
   - 确保Python版本 >= 3.6.8
   - 使用虚拟环境避免包冲突

4. **CORS错误**
   - 检查前端地址是否在CORS白名单中
   - 验证环境变量配置

### 性能优化建议

1. **数据库优化**：定期清理对话历史，保持数据库性能
2. **缓存配置**：利用向量数据库的缓存能力
3. **静态资源**：使用CDN加速静态资源访问
4. **容器优化**：根据实际负载调整容器资源限制

## 许可证

本项目采用MIT许可证。

## 技术支持

如有技术问题或建议，请通过项目Issue跟踪反馈。

---

## 🚀 部署优化说明

本项目已完成以下优化，以解决部署监控超时问题：

### 1. ✅ 健康检查端点
添加了 `/health` 和 `/ready` 端点，用于部署平台监控应用状态：
- `/health` - 健康检查，返回应用运行状态
- `/ready` - 就绪检查，确认应用已完全初始化

### 2. ✅ Docker容器健康检查
在Dockerfile中添加了HEALTHCHECK指令：
- 每30秒检查一次
- 超时时间10秒
- 启动等待时间60秒（避免过早检查）
- 失败重试3次

### 3. ✅ Uvicorn启动参数优化
优化了容器启动命令，提高性能和稳定性：
```bash
uvicorn main_api:app \
  --host 0.0.0.0 \
  --port 8503 \
  --workers 1 \
  --timeout-keep-alive 120 \
  --log-level info
```

### 4. ✅ 依赖版本固定
固定了关键依赖版本，避免版本冲突和安装问题：
- FastAPI: `>=0.104.0,<0.110.0`
- SQLAlchemy: `>=2.0.23,<2.1.0`
- Pydantic: `>=2.5.0,<2.6.0`
- 其他依赖也已固定版本范围

### 5. ✅ 数据库初始化优化
- 在应用启动事件处理器中完成数据库初始化
- 确保外键约束在连接时启用
- 运行时检查/创建`/data/storage`目录
- 避免在构建阶段写入数据

### 6. ✅ 外键约束支持
- 在数据库连接时自动启用外键约束
- 确保数据完整性

### 部署时注意事项

1. **环境变量配置**：部署时需要设置必要的环境变量
2. **存储目录挂载**：确保`/data/storage`目录正确挂载
3. **健康检查**：部署平台会通过`/health`端点监控应用状态
4. **启动时间**：应用初始化可能需要1-2分钟，请耐心等待

### 预期效果

- ✅ 部署平台能够正确监控应用健康状态
- ✅ 应用启动时间合理（约30-60秒）
- ✅ 依赖安装稳定，无版本冲突
- ✅ 数据持久化正常工作
- ✅ 避免监控超时问题

### 监控超时问题解决

之前遇到的 "monitoring timeout after 30m0s" 错误主要是因为：
1. 缺少健康检查端点，平台无法监控应用状态
2. 启动配置不够优化，导致启动时间过长
3. 依赖版本不稳定，可能导致构建失败

经过上述优化后，这些问题都已得到解决。

