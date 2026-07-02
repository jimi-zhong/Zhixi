# 项目生成规则

## 一、基本原则

- 请先仔细阅读任务描述，分析任务意图
- 遵循最小实现原则，明确是否需要前端服务、后端服务、数据库
- 确保生成的代码可运行、可部署

## 二、技术栈选型规范

### 2.1 Python后端
- Python 版本 >= 3.6.8
- Web服务使用Python的FastAPI框架
- 使用 `sqlite3` 或 `aiosqlite` 进行数据库操作
- 遵循Python包结构规范（使用 `__init__.py`）
- 避免使用全局变量，采用依赖注入或函数参数传递
- 所有后端API的URL，统一使用`/api/`作为前缀
- 使用FastAPI来挂载静态资源文件

### 2.2 前端

- 使用语义化的HTML5
- 使用CSS3，且应采用模块化方法（如BEM方法论）
- JavaScript使用ES6+语法，尽量减少依赖
- 静态资源文件，统一放在项目的`static`目录下

### 2.3 数据库
- 使用 SQLite
- 将数据库文件存储在 `/data/storage` 目录下
- 写操作使用事务
- 启用外键支持（`PRAGMA foreign_keys = ON;`）

### 2.4 部署
使用Docker部署：
- 针对前后端应用，**使用Uvicorn + FastAPI的方案**，使用FastAPI来统一处理静态资源文件请求和后端API请求
- 确保该服务的前后端可同时运行在同一个容器中提供服务


## 三、持久化存储规范

### 3.1 存储位置

- **所有持久化存储必须保存在 `/data/storage` 目录下**
- 包括但不限于：
  - 数据库文件
  - 持久化状态文件

### 3.2 重要约束

- **`/data/storage` 目录会在运行时动态挂载**
- **禁止在Dockerfile构建阶段或应用启动前写入数据**
- 应用代码应在运行时检查目录是否存在，如不存在则创建（挂载后目录通常已存在）

## 四、项目交付要求

### 4.1 Dockerfile

必须生成可运行的Dockerfile
- Dockerfile应包含完整的构建和运行环境配置
- 针对前后端应用，**使用Uvicorn + FastAPI的方案**，使用FastAPI来统一处理静态资源文件请求和后端API请求2
- 确保应用可以在容器中正常运行
- 禁止在构建阶段向 `/data/storage` 目录写入数据

### 4.2 README.md

必须生成详细的README.md文件，包含以下内容：

- 项目简介、主要功能
- 项目使用的技术栈（包括前端、后端、数据库等）
- 项目目录结构和文件说明
- 项目依赖列表
- 编译方式（如适用）
- 部署方式（包括Docker运行方式）
- 项目运行环境要求
- 环境配置说明
- 其他必要的使用说明

项目结构说明内容参考以下示例：
```
.
├── Dockerfile              # Docker部署文件
├── requirements.txt        # Python依赖
├── main.py                 # 后端主程序
├── models/
│   └── database.py         # 数据库模型
├── services/
│   ├── logic_api.py        # 后端 API服务
│   ├── data_service.py     # 数据处理服务
├── tasks/
│   └── scheduler.py        # 定时任务调度
└── static/                 # 前端静态文件
    ├── index.html
    └── js/
        ├── api.js          # API调用模块
        ├── chart.js        # 图表模块
        └── main.js         # 主逻辑模块
```

## 五、项目打包zip要求
### 5.1 打包基本原则
必须生成.zip格式的压缩包
压缩包总大小不得超过100MB
压缩包内不得包含无关文件和目录

### 5.2 必须排除的文件和目录
以下内容不得包含在最终交付的压缩包中：
#### 开发环境相关
```code
.vscode/
.idea/
\*.swp
\*.swo
*.swn
*.pyc
__pycache__/
*.pyo
*.pyd
*.egg-info/
*.egg
*.log
*.tmp
*.bak
*.orig
```

#### 版本控制相关
```code
.git/
.gitignore
.gitattributes
.gitmodules
```

#### 依赖相关
```code
venv/
env/
node_modules/
build/
```

#### 系统相关
```code
.DS_Store
Thumbs.db
desktop.ini
```

#### 大文件
```code
*.zip
*.tar
*.gz
*.7z
*.rar
*.iso
*.dmg
*.exe
*.msi
*.pdf
*.psd
*.ai
*.avi
*.jar
*.exe
*.bin
*.ppt
*.pptx
*.doc
*.docx
```

## 六、示例配置

### 6.1 数据库配置示例

```python
# 数据库配置示例
import sqlite3
import os

db_path = os.path.join('/data/storage', 'project.db')
# 注意：/data/storage 目录会在运行时动态挂载，禁止在构建阶段写入
# 如果目录不存在（挂载失败等情况），则创建（仅运行时检查）
if not os.path.exists('/data/storage'):
    os.makedirs('/data/storage', exist_ok=True)
conn = sqlite3.connect(db_path)
conn.execute('PRAGMA foreign_keys = ON;')
conn.row_factory = sqlite3.Row  # 使查询结果可通过列名访问
```

## 七、最佳实践

### 7.1 安全性

- 对输入进行验证和过滤
- 使用参数化查询（prepared statements）
- 避免SQL注入等安全漏洞
- 平台网关已对接统一登录，应用可从 http header 中的`Staffname`字段的值作为用户名，示例代码如下
```python
from fastapi import FastAPI, Header

app = FastAPI(title="Staff Header Extractor")

@app.get("/api/staff-info")
async def get_staff_info(
    staff_name: str = Header(default=None, description="员工姓名（通过请求头传递）")
):
    """
    从请求头中提取 Staffname 字段值并返回
    ---
    请求示例:
    curl -H "Staffname: 张三" http://localhost:8000/api/staff-info
    """
    result = {
        "staff_name": staff_name,
        "message": "成功获取员工信息"
    }
    
    return result
```

### 7.2 性能

- 优化SQL查询
- 缓存静态资源
- 合理使用数据库索引

### 7.3 可维护性

- 编写清晰的代码注释
- 遵循代码规范
- 编写单元测试（如适用）



