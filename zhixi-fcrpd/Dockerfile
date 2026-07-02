# 使用官方Python基础镜像
FROM python:3.13-slim

# 安装必要的系统依赖（用于Python包编译和文档处理）
RUN apt-get update && apt-get install -y \
    gcc \
    g++ \
    antiword \
    && rm -rf /var/lib/apt/lists/*

# 设置工作目录
WORKDIR /app

# 设置PYTHONPATH环境变量，确保Python能找到项目模块
ENV PYTHONPATH=/app

# ✅ 复制本地已构建的前端静态文件
# 说明：static目录已在本地通过 npm run build 构建
# 构建命令：在frontend目录下执行 npm run build
# 输出位置：项目根目录的static目录（由vite.config.ts的outDir: '../static'配置）
COPY static /app/static
RUN echo "✓ Static files copied successfully from local build"

# 复制Python requirements文件
COPY requirements.txt .

# 先单独安装langchain-core，确保核心依赖优先安装
RUN pip install --no-cache-dir --upgrade langchain-core

# 安装Python依赖
RUN pip install --no-cache-dir -r requirements.txt

# 验证关键依赖是否安装成功
RUN python -c "import langchain_core; print(f'✓ langchain_core version: {langchain_core.__version__}')" || \
    (echo "ERROR: langchain_core installation failed" && exit 1)

# 验证Python路径配置
RUN python -c "import sys; print(f'✓ Python Path: {sys.path}'); import os; print(f'✓ PYTHONPATH: {os.environ.get(\"PYTHONPATH\", \"Not set\")}')"

# 复制项目文件
COPY . .

# 验证项目模块能否被正确导入（关键测试）
RUN python -c "from modules.agent_executor import dispatch_task; print('✓ modules.agent_executor import successful')" || \
    (echo "ERROR: Failed to import modules.agent_executor - PYTHONPATH or module structure issue" && exit 1)

# 删除frontend/src/requirements.txt文件，防止依赖冲突
RUN if [ -f frontend/src/requirements.txt ]; then \
    rm frontend/src/requirements.txt; \
    echo "Removed conflicting frontend/src/requirements.txt"; \
    fi

# 确保使用正确的requirements.txt文件
RUN if [ -f requirements.txt ]; then \
    echo "Using main requirements.txt"; \
    else \
    echo "ERROR: requirements.txt not found"; \
    exit 1; \
    fi

# Rule.md要求：/data/storage 目录会在运行时动态挂载
# 禁止在Dockerfile构建阶段或应用启动前写入数据
# 创建数据存储目录（注意：此操作为空目录创建，不写入数据）
RUN mkdir -p /data/storage

# 暴露端口
EXPOSE 8503

# 添加健康检查，每30秒检查一次，超时10秒，重试3次
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
    CMD python -c "import requests; requests.get('http://localhost:8503/health', timeout=5)" || exit 1

# Rule.md要求：使用Uvicorn + FastAPI的方案
# 使用FastAPI来统一处理静态资源文件请求和后端API请求
# 优化启动参数：增加worker数量、设置超时、启用日志
CMD ["uvicorn", "main_api:app", "--host", "0.0.0.0", "--port", "8503", "--workers", "1", "--timeout-keep-alive", "120", "--log-level", "info"]
