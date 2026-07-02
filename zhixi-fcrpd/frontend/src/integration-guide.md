# React前端与Python后端集成指南

## 概述

这个React前端需要与您的Python后端系统进行集成。以下是详细的集成步骤和配置。

## 1. 前端构建和部署

### 1.1 安装依赖和构建

```bash
# 安装Node.js依赖
npm install

# 构建生产版本
npm run build
```

### 1.2 构建配置 (package.json)

```json
{
  "name": "zhixi-frontend",
  "version": "1.0.0",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^18.2.0",
    "react-dom": "^18.2.0",
    "motion": "^10.16.0",
    "lucide-react": "^0.263.1",
    "@tailwindcss/typography": "^0.5.9"
  },
  "devDependencies": {
    "@types/react": "^18.2.15",
    "@types/react-dom": "^18.2.7",
    "@vitejs/plugin-react": "^4.0.3",
    "tailwindcss": "^4.0.0",
    "typescript": "^5.0.2",
    "vite": "^4.4.5"
  }
}
```

## 2. Python后端集成方案

### 2.1 使用Flask集成

```python
from flask import Flask, render_template, send_from_directory, request, jsonify
from flask_cors import CORS
import os

app = Flask(__name__, static_folder='dist', template_folder='dist')
CORS(app)

# 服务React构建文件
@app.route('/')
def index():
    return render_template('index.html')

@app.route('/<path:path>')
def serve_static(path):
    return send_from_directory(app.static_folder, path)

# API路由
@app.route('/api/chat', methods=['POST'])
def chat():
    data = request.json
    message = data.get('message', '')
    model = data.get('model', 'deepseek-v3')
    modes = data.get('modes', [])
    function = data.get('function', 'legal-assessment')
    
    # 这里调用您的AI处理逻辑
    response = process_legal_query(message, model, modes, function)
    
    return jsonify({
        'id': str(uuid.uuid4()),
        'type': 'assistant',
        'content': response,
        'timestamp': datetime.now().isoformat()
    })

@app.route('/api/upload', methods=['POST'])
def upload_file():
    if 'file' not in request.files:
        return jsonify({'error': 'No file provided'}), 400
    
    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'No file selected'}), 400
    
    # 保存文件并处理
    filename = secure_filename(file.filename)
    filepath = os.path.join('uploads', filename)
    file.save(filepath)
    
    return jsonify({
        'filename': filename,
        'size': os.path.getsize(filepath),
        'id': str(uuid.uuid4())
    })

if __name__ == '__main__':
    app.run(debug=True)
```

### 2.2 使用FastAPI集成

```python
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
from typing import List, Optional
import uvicorn

app = FastAPI()

# 服务React构建文件
app.mount("/static", StaticFiles(directory="dist"), name="static")

class ChatMessage(BaseModel):
    message: str
    model: str
    modes: List[str]
    function: str

class ChatResponse(BaseModel):
    id: str
    type: str
    content: str
    timestamp: str

@app.get("/")
async def read_index():
    return FileResponse('dist/index.html')

@app.post("/api/chat", response_model=ChatResponse)
async def chat_endpoint(chat_data: ChatMessage):
    # 调用您的AI处理逻辑
    response = await process_legal_query(
        chat_data.message, 
        chat_data.model, 
        chat_data.modes, 
        chat_data.function
    )
    
    return ChatResponse(
        id=str(uuid.uuid4()),
        type="assistant",
        content=response,
        timestamp=datetime.now().isoformat()
    )

@app.post("/api/upload")
async def upload_file(file: UploadFile = File(...)):
    # 保存和处理文件
    contents = await file.read()
    
    # 这里添加您的文件处理逻辑
    processed_data = process_document(contents, file.filename)
    
    return {
        "filename": file.filename,
        "size": len(contents),
        "id": str(uuid.uuid4()),
        "processed": processed_data
    }

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)
```

## 3. 前端API集成

### 3.1 创建API客户端

```typescript
// src/lib/api.ts
const API_BASE_URL = process.env.NODE_ENV === 'production' 
  ? '/api' 
  : 'http://localhost:8000/api';

export interface ChatRequest {
  message: string;
  model: string;
  modes: string[];
  function: string;
}

export interface ChatResponse {
  id: string;
  type: 'assistant';
  content: string;
  timestamp: string;
}

export class APIClient {
  async sendMessage(data: ChatRequest): Promise<ChatResponse> {
    const response = await fetch(`${API_BASE_URL}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });

    if (!response.ok) {
      throw new Error('Failed to send message');
    }

    return response.json();
  }

  async uploadFile(file: File): Promise<any> {
    const formData = new FormData();
    formData.append('file', file);

    const response = await fetch(`${API_BASE_URL}/upload`, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      throw new Error('Failed to upload file');
    }

    return response.json();
  }

  async analyzeDocuments(file1Id: string, file2Id: string): Promise<any> {
    const response = await fetch(`${API_BASE_URL}/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        baseDocument: file1Id,
        compareDocument: file2Id,
      }),
    });

    if (!response.ok) {
      throw new Error('Failed to analyze documents');
    }

    return response.json();
  }
}

export const apiClient = new APIClient();
```

### 3.2 更新ChatInterface组件

```typescript
// 在ChatInterface.tsx中添加API集成
import { apiClient } from '../lib/api';

export function ChatInterface({ ... }) {
  // ... 现有代码 ...

  const handleSendMessage = async () => {
    if (!inputValue.trim()) return;

    const newMessage: Message = {
      id: Date.now().toString(),
      type: 'user',
      content: inputValue,
      timestamp: new Date()
    };

    setMessages(prev => [...prev, newMessage]);
    setInputValue('');

    try {
      // 调用实际的API
      const response = await apiClient.sendMessage({
        message: inputValue,
        model: activeModel,
        modes: activeModes,
        function: activeFunction
      });

      const assistantMessage: Message = {
        id: response.id,
        type: 'assistant',
        content: response.content,
        timestamp: new Date(response.timestamp)
      };
      
      setMessages(prev => [...prev, assistantMessage]);
    } catch (error) {
      console.error('Failed to send message:', error);
      // 添加错误处理
      const errorMessage: Message = {
        id: Date.now().toString(),
        type: 'assistant',
        content: '抱歉，处理您的请求时出现了错误。请稍后重试。',
        timestamp: new Date()
      };
      setMessages(prev => [...prev, errorMessage]);
    }
  };

  const handleFileUpload = async (files: File[]) => {
    try {
      const uploadPromises = files.map(file => apiClient.uploadFile(file));
      const results = await Promise.all(uploadPromises);
      console.log('Files uploaded:', results);
      // 更新UI显示上传结果
    } catch (error) {
      console.error('Failed to upload files:', error);
      // 添加错误处理
    }
  };

  // ... 其余代码保持不变 ...
}
```

## 4. 环境配置

### 4.1 环境变量 (.env)

```bash
# 开发环境
NODE_ENV=development
VITE_API_BASE_URL=http://localhost:8000/api

# 生产环境
NODE_ENV=production
VITE_API_BASE_URL=/api
```

### 4.2 Vite配置 (vite.config.ts)

```typescript
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    assetsDir: 'assets'
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true
      }
    }
  }
})
```

## 5. 部署配置

### 5.1 Docker集成

```dockerfile
# Dockerfile
FROM node:18-alpine AS build-stage

WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

FROM python:3.9-slim

WORKDIR /app

# 安装Python依赖
COPY requirements.txt .
RUN pip install -r requirements.txt

# 复制Python后端代码
COPY . .

# 复制前端构建文件
COPY --from=build-stage /app/dist ./dist

EXPOSE 8000

CMD ["python", "app.py"]
```

### 5.2 Nginx配置 (生产环境)

```nginx
server {
    listen 80;
    server_name your-domain.com;

    # 前端静态文件
    location / {
        root /var/www/zhixi/dist;
        try_files $uri $uri/ /index.html;
    }

    # API代理到Python后端
    location /api/ {
        proxy_pass http://localhost:8000/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # 文件上传大小限制
    client_max_body_size 200M;
}
```

## 6. 开发工作流

### 6.1 开发环境启动

```bash
# 终端1: 启动Python后端
python app.py

# 终端2: 启动前端开发服务器
npm run dev
```

### 6.2 生产构建和部署

```bash
# 构建前端
npm run build

# 启动生产服务器
python app.py
```

## 7. 关键集成点

1. **消息处理**: 将前端的聊天消息通过API发送到Python后端
2. **文件上传**: 处理合同文档和其他文件的上传
3. **模型选择**: 将用户选择的AI模型传递给后端
4. **工作模式**: 传递用户选择的工作模式到后端处理逻辑
5. **功能路由**: 根据不同的法律功能调用相应的后端处理逻辑

## 8. 安全考虑

- 实施CORS策略
- 添加文件上传验证和大小限制
- 实施率限制防止滥用
- 添加用户认证和授权
- 对上传的文件进行安全扫描

这个集成方案可以让您的React前端无缝连接到Python后端系统。
