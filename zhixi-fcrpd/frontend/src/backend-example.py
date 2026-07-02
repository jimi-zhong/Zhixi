"""
止息后端 API 示例 - Flask 版本

这是一个示例后端实现，展示如何将React前端与Python系统集成。
您可以根据实际需求修改和扩展这些API端点。
"""

from flask import Flask, request, jsonify, send_from_directory, render_template
from flask_cors import CORS
from werkzeug.utils import secure_filename
from werkzeug.exceptions import RequestEntityTooLarge
import os
import uuid
import json
from datetime import datetime
import logging

# 初始化Flask应用
app = Flask(__name__, static_folder='dist', template_folder='dist')
CORS(app)

# 配置
app.config['MAX_CONTENT_LENGTH'] = 200 * 1024 * 1024  # 200MB文件大小限制
app.config['UPLOAD_FOLDER'] = 'uploads'
app.config['SECRET_KEY'] = 'your-secret-key-here'

# 确保上传文件夹存在
os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)

# 设置日志
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# 允许的文件扩展名
ALLOWED_EXTENSIONS = {'txt', 'pdf', 'doc', 'docx'}

def allowed_file(filename):
    return '.' in filename and \
           filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

# 模拟的AI模型处理函数 - 您需要替换为实际的AI逻辑
def process_legal_query(message, model, modes, function):
    """
    处理法律查询的核心函数
    您需要根据实际的AI系统替换这个函数
    """
    # 这里是模拟响应，请替换为您的实际AI处理逻辑
    response_templates = {
        'legal-assessment': f"基于{model}模型对您的法律问题进行评估：{message}。这是一个法律评估的示例回复。",
        'contract-review': f"已使用{model}对合同进行审核。以下是审核结果和建议：{message}",
        'document-analysis': f"文档对比分析完成，使用{model}模型。分析结果如下：{message}",
        'knowledge-qa': f"根据法律知识库，使用{model}模型回答：{message}"
    }
    
    base_response = response_templates.get(function, "通用法律咨询回复")
    
    if modes:
        mode_text = f"\n启用的工作模式：{', '.join(modes)}"
        base_response += mode_text
    
    return base_response

def process_document(file_content, filename):
    """
    处理上传的文档
    您需要根据实际需求实现文档处理逻辑
    """
    # 这里添加您的文档处理逻辑
    # 比如文本提取、分析等
    return {
        "extracted_text": f"从 {filename} 中提取的文本内容...",
        "analysis": "文档分析结果...",
        "key_points": ["要点1", "要点2", "要点3"]
    }

def analyze_documents(base_doc_id, compare_doc_id):
    """
    对比分析两个文档
    您需要根据实际需求实现文档对比逻辑
    """
    # 这里添加您的文档对比逻辑
    return {
        "result": f"文档对比分析完成。基准文档ID: {base_doc_id}，对比文档ID: {compare_doc_id}",
        "differences": [
            {"type": "addition", "content": "新增内容示例"},
            {"type": "deletion", "content": "删除内容示例"},
            {"type": "modification", "content": "修改内容示例"}
        ],
        "summary": "文档主要差异总结：...",
        "similarity_score": 0.85
    }

# 路由：服务React应用
@app.route('/')
def index():
    """服务React应用的主页面"""
    return render_template('index.html')

@app.route('/<path:path>')
def serve_static(path):
    """服务React应用的静态文件"""
    try:
        return send_from_directory(app.static_folder, path)
    except FileNotFoundError:
        return render_template('index.html')  # 对于React Router，返回index.html

# API路由：聊天接口
@app.route('/api/chat', methods=['POST'])
def chat():
    """处理聊天消息的API端点"""
    try:
        data = request.get_json()
        
        # 验证必需字段
        required_fields = ['message', 'model', 'modes', 'function']
        for field in required_fields:
            if field not in data:
                return jsonify({'error': f'Missing required field: {field}'}), 400
        
        message = data['message']
        model = data['model']
        modes = data['modes']
        function = data['function']
        
        logger.info(f"Processing chat request: {function} with model {model}")
        
        # 调用您的AI处理逻辑
        response_content = process_legal_query(message, model, modes, function)
        
        response = {
            'id': str(uuid.uuid4()),
            'type': 'assistant',
            'content': response_content,
            'timestamp': datetime.now().isoformat()
        }
        
        return jsonify(response)
        
    except Exception as e:
        logger.error(f"Error in chat endpoint: {str(e)}")
        return jsonify({'error': 'Internal server error'}), 500

# API路由：文件上传
@app.route('/api/upload', methods=['POST'])
def upload_file():
    """处理文件上传的API端点"""
    try:
        if 'file' not in request.files:
            return jsonify({'error': 'No file provided'}), 400
        
        file = request.files['file']
        
        if file.filename == '':
            return jsonify({'error': 'No file selected'}), 400
        
        if not allowed_file(file.filename):
            return jsonify({'error': 'File type not allowed'}), 400
        
        # 安全处理文件名
        filename = secure_filename(file.filename)
        file_id = str(uuid.uuid4())
        file_extension = filename.rsplit('.', 1)[1].lower()
        safe_filename = f"{file_id}.{file_extension}"
        
        filepath = os.path.join(app.config['UPLOAD_FOLDER'], safe_filename)
        
        # 保存文件
        file.save(filepath)
        
        # 获取文件大小
        file_size = os.path.getsize(filepath)
        
        # 处理文件内容（可选）
        with open(filepath, 'rb') as f:
            file_content = f.read()
            processed_data = process_document(file_content, filename)
        
        logger.info(f"File uploaded successfully: {filename} (ID: {file_id})")
        
        response = {
            'id': file_id,
            'filename': filename,
            'size': file_size,
            'processed': processed_data
        }
        
        return jsonify(response)
        
    except RequestEntityTooLarge:
        return jsonify({'error': 'File too large'}), 413
    except Exception as e:
        logger.error(f"Error in upload endpoint: {str(e)}")
        return jsonify({'error': 'Upload failed'}), 500

# API路由：文档分析
@app.route('/api/analyze', methods=['POST'])
def analyze():
    """处理文档对比分析的API端点"""
    try:
        data = request.get_json()
        
        if 'baseDocument' not in data or 'compareDocument' not in data:
            return jsonify({'error': 'Missing required document IDs'}), 400
        
        base_doc_id = data['baseDocument']
        compare_doc_id = data['compareDocument']
        
        logger.info(f"Processing document analysis: {base_doc_id} vs {compare_doc_id}")
        
        # 调用您的文档分析逻辑
        analysis_result = analyze_documents(base_doc_id, compare_doc_id)
        
        response = {
            'id': str(uuid.uuid4()),
            **analysis_result
        }
        
        return jsonify(response)
        
    except Exception as e:
        logger.error(f"Error in analyze endpoint: {str(e)}")
        return jsonify({'error': 'Analysis failed'}), 500

# API路由：获取对话历史
@app.route('/api/conversations', methods=['GET'])
def get_conversations():
    """获取用户对话历史"""
    try:
        # 这里应该从数据库获取实际的对话历史
        conversations = [
            {
                'id': '1',
                'title': '合同条款分析',
                'function': 'contract-review',
                'created_at': datetime.now().isoformat(),
                'updated_at': datetime.now().isoformat()
            }
        ]
        return jsonify(conversations)
    except Exception as e:
        logger.error(f"Error getting conversations: {str(e)}")
        return jsonify({'error': 'Failed to get conversations'}), 500

# API路由：创建新对话
@app.route('/api/conversations', methods=['POST'])
def create_conversation():
    """创建新对话"""
    try:
        data = request.get_json()
        title = data.get('title', '新对话')
        function_type = data.get('function_type', 'legal-assessment')
        
        conversation = {
            'id': str(uuid.uuid4()),
            'title': title,
            'function': function_type,
            'created_at': datetime.now().isoformat(),
            'updated_at': datetime.now().isoformat()
        }
        
        return jsonify(conversation), 201
    except Exception as e:
        logger.error(f"Error creating conversation: {str(e)}")
        return jsonify({'error': 'Failed to create conversation'}), 500

# 错误处理
@app.errorhandler(404)
def not_found(error):
    return render_template('index.html')

@app.errorhandler(413)
def too_large(error):
    return jsonify({'error': 'File too large'}), 413

@app.errorhandler(500)
def internal_error(error):
    return jsonify({'error': 'Internal server error'}), 500

# 健康检查端点
@app.route('/api/health', methods=['GET'])
def health_check():
    """健康检查端点"""
    return jsonify({
        'status': 'healthy',
        'timestamp': datetime.now().isoformat(),
        'version': '1.0.0'
    })

if __name__ == '__main__':
    print("Starting 止息 Backend Server...")
    print("Frontend will be served at: http://localhost:5000")
    print("API endpoints available at: http://localhost:5000/api/")
    
    # 开发环境
    app.run(
        host='0.0.0.0',
        port=5000,
        debug=True
    )
