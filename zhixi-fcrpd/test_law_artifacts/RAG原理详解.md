# RAG 原理详解 - 从外到内逐层剖析

## 📋 目录

1. [什么是 RAG](#什么是-rag)
2. [从外到内的6层架构](#从外到内的6层架构)
3. [第1层：HTTP 请求接收](#第1层http-请求接收)
4. [第2层：任务调度](#第2层任务调度)
5. [第3层：RAG 流程入口](#第3层rag-流程入口)
6. [第4层：核心组件加载（最关键）](#第4层核心组件加载最关键)
7. [第5层：向量检索执行](#第5层向量检索执行)
8. [第6层：答案生成](#第6层答案生成)
9. [向量数据库深度解析](#向量数据库深度解析)
10. [常见问题解答](#常见问题解答)

---

## 什么是 RAG

**RAG = Retrieval-Augmented Generation（检索增强生成）**

### 最简单的理解

```
用户提问 → 从知识库检索相关文档 → 将文档作为上下文 → LLM 生成答案
```

### 为什么需要 RAG？

- ✅ 让 AI 基于真实文档回答，减少幻觉
- ✅ 可以使用最新的、私有的知识
- ✅ 答案可追溯来源

### 与普通 LLM 的区别

```
普通 LLM：
用户："财付通违反了哪些法律？"
    ↓
LLM 从训练数据中"猜测"答案
    ↓
可能产生幻觉 ❌

RAG 系统：
用户："财付通违反了哪些法律？"
    ↓
从向量数据库检索相关文档
    ↓
将文档作为上下文提供给 LLM
    ↓
LLM 基于真实文档回答
    ↓
答案有据可查 ✅
```

---

## 从外到内的6层架构

```
┌─────────────────────────────────────────────────────────────┐
│  第1层：HTTP 请求接收 (main_api.py)                          │
│  - 接收前端 POST 请求                                         │
│  - 验证用户身份                                               │
│  - 保存对话历史                                               │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│  第2层：任务调度 (modules/agent_executor.py)                 │
│  - 根据 module_name 路由到不同功能                            │
│  - "知识库问答" → RAG 流程                                    │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│  第3层：RAG 流程入口 (knowledge_base_workflow.py)            │
│  - 加载核心组件                                               │
│  - 构建处理流程图                                             │
│  - 执行 RAG 流程                                              │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│  第4层：核心组件加载 (common/components.py)                  │
│  - 加载 Embedding 模型（文本→向量）                           │
│  - 加载 ChromaDB 向量数据库                                   │
│  - 加载父子文档                                               │
│  - 创建混合检索器                                             │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│  第5层：向量检索执行 (knowledge_base_workflow.py)            │
│  - 将查询转换成向量                                           │
│  - 在 ChromaDB 中搜索相似向量                                 │
│  - 返回最相关的文档                                           │
│  - 重排序、去重                                               │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│  第6层：答案生成 (knowledge_base_workflow.py)                │
│  - 将检索到的文档作为上下文                                   │
│  - 构建 Prompt                                                │
│  - LLM 流式生成答案                                           │
└─────────────────────────────────────────────────────────────┘
```

---

## 第1层：HTTP 请求接收

### 代码位置：`main_api.py` 第 517-599 行

### 用户发送请求

```
前端界面：
用户输入："财付通违反了哪些法律？"
点击发送按钮
    ↓
发送 HTTP POST 请求到：
POST http://localhost:8000/api/v1/chat
```

### FastAPI 接收请求

**代码：第 517-522 行**
```python
@app.post("/api/v1/chat")
async def handle_chat_request(
    request: ChatRequest,  # 前端发来的请求
    current_user: User = Depends(get_current_user),  # 验证用户
    db: Session = Depends(get_db),  # 数据库连接
):
```

### 请求数据结构

```python
# ChatRequest 包含：
{
    "module_name": "知识库问答",
    "user_query": "财付通违反了哪些法律？",
    "chat_history": [
        {"role": "user", "content": "财付通是什么？"},
        {"role": "assistant", "content": "财付通是腾讯旗下的支付平台。"}
    ],
    "session_id": "abc123",
    "active_model_id": "qwen3.5-397b-a17b",
    "web_search_enabled": false,
    "reranking_enabled": true,
    "long_context_enabled": false
}
```

### 保存对话历史

**代码：第 529-557 行**
```python
# 查询或创建对话记录
conversation = db.execute(convo_stmt).scalar_one_or_none()

if conversation is None:
    # 创建新对话
    conversation = Conversation(
        user_id=current_user.id,
        title="财付通违反了哪些法律？",  # 取前40个字符
        session_id=session_identifier,
        module_name="知识库问答",
        created_at=datetime.utcnow(),
    )
    db.add(conversation)
    db.commit()
```

**注意：** 这里的数据库是 **SQLite 对话历史数据库**，不是向量数据库！

### 调用核心处理函数

**代码：第 578-599 行**
```python
response = await dispatch_task(
    module_name="知识库问答",
    user_query="财付通违反了哪些法律？",
    chat_history=request.chat_history,
    session_id=session_identifier,
    active_model_id="qwen3.5-397b-a17b",
    web_search_enabled=False,
    reranking_enabled=True,
    long_context_enabled=False,
    ...
)
```

**这一层的作用：**
- ✅ 接收 HTTP 请求
- ✅ 验证用户身份
- ✅ 保存对话历史到 SQLite
- ✅ 调用下一层处理

---

## 第2层：任务调度

### 代码位置：`modules/agent_executor.py` 第 18-85 行

### 调度器函数

**代码：第 18-29 行**
```python
async def dispatch_task(
    module_name: str,
    user_query: str,
    chat_history: List[Dict[str, str]],
    session_id: str,
    **kwargs
) -> Any:
    """
    总调度器函数，根据模块名称将任务分派给相应的专家工作流。
    """
    print(f"总调度器：接收到任务，正在分派给 -> [{module_name}] 专家团队...")
```

### 路由逻辑

**代码：第 52-82 行**
```python
if module_name == "知识库问答":
    raw_response = process_knowledge_qa_request(
        user_query=user_query,
        chat_history_list_dict=chat_history,
        session_id=session_id,
        deep_research_mode=False,
        web_search_enabled=web_search_enabled,
        reranking_enabled=reranking_enabled,
        long_context_enabled=long_context_enabled,
        active_model_id=active_model_id
    )
elif module_name == "举报报告生成":
    raw_response = process_complaint_report_request(...)
elif module_name == "支付处投诉报告生成":
    raw_response = payment_process_complaint_report_request(...)
else:
    raw_response = f"错误：系统无法处理类型为 '{module_name}' 的任务。"
```

### 支持的模块

| 模块名称 | 功能 | 处理函数 |
|---------|------|---------|
| 知识库问答 | RAG 检索问答 | `process_knowledge_qa_request()` |
| 举报报告生成 | 生成举报报告 | `process_complaint_report_request()` |
| 支付处投诉报告生成 | 生成支付投诉报告 | `payment_process_complaint_report_request()` |

**这一层的作用：**
- ✅ 就像一个路由器
- ✅ 根据 `module_name` 决定调用哪个功能
- ✅ 将请求转发到对应的处理函数

---

## 第3层：RAG 流程入口

### 代码位置：`modules/workflows/knowledge_base_workflow.py` 第 367-456 行

### 流程入口函数

**代码：第 367-376 行**
```python
async def process_knowledge_qa_request(
    user_query: str,
    chat_history_list_dict: List[dict],
    session_id: str,
    active_model_id: str,
    deep_research_mode: bool = False,
    web_search_enabled: bool = False,
    reranking_enabled: bool = True,
    long_context_enabled: bool = False,
) -> AsyncIterator[Dict[str, Any]]:
```

### 第1步：加载核心组件

**代码：第 377-381 行**
```python
core_components = get_core_components(active_model_id=active_model_id)
if not core_components:
    yield {"event": "assistant", "data": "错误：核心组件未能加载，请检查后端日志。"}
    await asyncio.sleep(0)
    return
```

**这是最关键的一步！** 加载：
- Embedding 模型
- ChromaDB 向量数据库
- 父子文档
- 混合检索器
- LLM 模型

### 第2步：构建初始状态

**代码：第 383-395 行**
```python
# 将对话历史转换为 LangChain 消息格式
lc_messages = [
    HumanMessage(content=msg["content"]) if msg["role"] == "user"
    else AIMessage(content=msg["content"])
    for msg in chat_history_list_dict
]
lc_messages.append(HumanMessage(content=user_query))

# 构建初始状态
initial_graph_state = DialogueState(
    messages=lc_messages,
    current_question=user_query,
    deep_research_mode=deep_research_mode,
    web_search_enabled=web_search_enabled,
    reranking_enabled=reranking_enabled,
    long_context_enabled=long_context_enabled,
    active_model_id=active_model_id,
)
```

### 第3步：执行 RAG 流程图

**代码：第 412-418 行**
```python
async for state_update in compiled_qa_graph.astream(
    initial_graph_state,
    config=config,
    stream_mode="values"
):
    final_graph_state.update(state_update)
    # 流式输出进度提示
    for key, text in progress_by_keys:
        if key in state_update and key not in announced:
            announced.add(key)
            yield {"event": "progress", "data": text}
```

### RAG 流程图

**代码：第 293-328 行**
```python
def build_knowledge_qa_graph():
    graph = StateGraph(DialogueState)

    # 添加节点
    graph.add_node("contextualizer", contextualize_question_node)
    graph.add_node("query_expander", query_expansion_node)
    graph.add_node("kb_retrieval", standard_retrieval_node)
    graph.add_node("fuse_and_rerank", fuse_and_rerank_node)
    graph.add_node("answer_generator", answer_generation_node)

    # 定义流程
    graph.set_entry_point("contextualizer")
    graph.add_edge("contextualizer", "query_expander")
    graph.add_edge("query_expander", "kb_retrieval")
    graph.add_edge("kb_retrieval", "fuse_and_rerank")
    graph.add_edge("fuse_and_rerank", "answer_generator")
    graph.add_edge("answer_generator", END)

    return graph.compile()
```

### 流程图可视化

```
contextualizer (问题理解)
    ↓
query_expander (查询扩展)
    ↓
kb_retrieval (知识库检索) ← 这里调用向量数据库！
    ↓
fuse_and_rerank (融合重排序)
    ↓
answer_generator (答案生成)
    ↓
END
```

**这一层的作用：**
- ✅ 加载所有 RAG 组件
- ✅ 构建处理流程图
- ✅ 执行完整的 RAG 流程
- ✅ 流式输出进度和答案

---

## 第4层：核心组件加载（最关键）

### 代码位置：`common/components.py` 第 678-800 行

这一层是理解向量数据库的关键！

### 函数入口

**代码：第 678-688 行**
```python
def get_core_components(active_model_id: str) -> Optional[Dict]:
    """
    一个纯粹的"加载器"函数，根据请求动态加载核心组件。
    它接收一个 active_model_id 参数来决定加载哪个LLM。
    """
    # 检查缓存
    with _CORE_COMPONENTS_LOCK:
        cached = _CORE_COMPONENTS_CACHE.get(active_model_id)
    if cached:
        return cached

    print(f"🚀 核心RAG组件：开始加载 (模型ID: {active_model_id})...")
```

### 组件1：Embedding 模型（最重要！）

**代码：第 710-728 行**
```python
print("配置Embedding模型 (内部接口)...")
try:
    embedding_api_key = os.getenv("EMBEDDING_API_KEY")
    embedding_api_base = os.getenv("EMBEDDING_API_BASE_URL")
    embedding_model_id = os.getenv("EMBEDDING_MODEL_ID", "qwen3-vl-embedding-8b")

    embeddings_model = OpenAIEmbeddingAdapter(
        api_key=embedding_api_key,
        api_base=embedding_api_base,
        model=embedding_model_id,
    )
    print(f"✅ 内部 Embedding API 初始化成功，模型: {embedding_model_id}")
except Exception as e:
    print(f"❌ 初始化 Embedding API 失败: {e}")
    return None
```

**Embedding 模型是什么？**

```python
# Embedding 模型的作用：将文本转换成向量

text = "财付通违反了哪些法律？"
vector = embeddings_model.embed_query(text)

# 结果：
vector = [0.23, -0.45, 0.67, 0.12, -0.89, 0.34, 0.56, -0.23, ...]
#        ↑     ↑     ↑     ↑     ↑     ↑     ↑     ↑
#       维度1  维度2  维度3  维度4  维度5  维度6  维度7  维度8  ... 维度768
```

**为什么需要转换成向量？**
- 计算机无法直接理解文本的语义
- 向量可以表示文本的语义信息
- 向量之间可以计算相似度

### 组件2：ChromaDB 向量数据库

**代码：第 730-749 行**
```python
try:
    print(f"从 '{vectorstore_persist_directory}' 加载现有知识库...")

    # 加载 ChromaDB
    vectorstore = Chroma(
        collection_name="s_ai_assistant_child_collection",
        embedding_function=embeddings_model,
        persist_directory="chroma_db_parent_child"
    )

    # 加载父文档
    with open(parent_docs_path, "rb") as f:
        parent_docs = pickle.load(f)

    # 加载子文档
    with open(child_docs_path, "rb") as f:
        child_docs = pickle.load(f)

    if vectorstore._collection.count() == 0 or not parent_docs or not child_docs:
        print("❌ 知识库文件已加载，但内容为空。")
        return None

    print(f"✅ 成功加载 {len(parent_docs)} 个父文档和 {len(child_docs)} 个子文档。")
except Exception as e:
    print(f"❌ 加载知识库产物失败: {e}")
    return None
```

**ChromaDB 的文件结构：**
```
chroma_db_parent_child/
├── chroma.sqlite3          ← SQLite 文件（存储向量和元数据）
├── parent_docs.pkl         ← 4,330 个完整文档
└── child_docs.pkl          ← 13,790 个文档块
```

**chroma.sqlite3 里存储什么？**
```sql
-- embeddings 表
CREATE TABLE embeddings (
    id TEXT PRIMARY KEY,
    embedding BLOB,      -- 向量数据（768个浮点数）
    document TEXT,       -- 文档内容
    metadata TEXT        -- 元数据（JSON格式）
);

-- 示例数据
id | embedding                              | document
---+----------------------------------------+----------
1  | [0.23, -0.45, 0.67, ...]              | "财付通处理报告..."
2  | [0.12, 0.89, -0.34, ...]              | "举报材料..."
3  | [-0.56, 0.23, 0.78, ...]              | "评估意见..."
```

### 组件3：父子文档策略

**为什么要分父子文档？**

```
原始文档（太长，向量不精确）：
┌────────────────────────────────────────┐
│ 财付通处理报告（5000字）                │
│ 一、举报内容...                         │
│ 二、核查情况...                         │
│ 三、处理意见...                         │
└────────────────────────────────────────┘
        ↓ 切分成小块
┌──────────────┐ ┌──────────────┐ ┌──────────────┐
│ 子文档1       │ │ 子文档2       │ │ 子文档3       │
│ 一、举报内容  │ │ 二、核查情况  │ │ 三、处理意见  │
│ (500字)      │ │ (500字)      │ │ (500字)      │
│ parent_id=1  │ │ parent_id=1  │ │ parent_id=1  │
└──────────────┘ └──────────────┘ └──────────────┘
        ↓ 转换成向量
[0.23, -0.45, ...] [0.12, 0.89, ...] [-0.56, 0.23, ...]
        ↓ 存入 ChromaDB
```

**检索时的流程：**
```
1. 用小块（子文档）的向量做检索 → 更精确
2. 找到相关的子文档后，通过 parent_id 找回完整的父文档 → 完整上下文
```

### 组件4：混合检索器

**代码：第 751-778 行**
```python
print("配置高级混合检索 (Hybrid Search)...")
try:
    # 创建父文档存储
    docstore = InMemoryStore()
    docstore.mset([(doc.metadata["doc_id"], doc) for doc in parent_docs])

    # 创建子文档切分器
    child_splitter = RecursiveCharacterTextSplitter(
        chunk_size=400,
        chunk_overlap=50
    )

    # 创建向量检索器
    parent_retriever = ParentDocumentRetriever(
        vectorstore=vectorstore,      # ChromaDB 向量数据库
        docstore=docstore,             # 父文档存储
        child_splitter=child_splitter, # 子文档切分器
        id_key="parent_id",            # 关联键
        search_kwargs={"k": 120}       # 返回 120 个结果
    )

    # 创建 BM25 关键词检索器
    print("正在基于【父文档】构建 BM25 关键词索引...")
    bm25_retriever = BM25Retriever.from_documents(
        documents=parent_docs,
        k=60  # 返回 60 个结果
    )
    print("✅ BM25 关键词索引构建成功！")

    # 创建混合检索器
    ensemble_retriever = EnsembleRetriever(
        retrievers=[bm25_retriever, parent_retriever],
        weights=[0.4, 0.6]  # BM25: 40%, 向量: 60%
    )
    print("✅ 高级混合检索器 (EnsembleRetriever) 配置成功。")
```

**混合检索的优势：**

| 检索方式 | 优势 | 劣势 |
|---------|------|------|
| 向量检索 | 理解语义，找到相关内容 | 对专有名词不敏感 |
| BM25 检索 | 精确匹配关键词 | 不理解语义 |
| 混合检索 | 兼顾语义和关键词 | - |

**示例：**
```
查询："支付机构需要验证客户身份吗？"

向量检索找到：
- "金融机构应当建立客户身份识别制度" ✅ 语义相关
- "支付机构的风险管理要求" ✅ 语义相关

BM25 检索找到：
- "支付机构应当..." ✅ 包含"支付机构"
- "客户身份验证流程" ✅ 包含"客户身份"

混合后：两种结果都有，更全面！
```

### 组件5：重排序模型

**代码：第 780-790 行**
```python
print("配置重排序模型 (Reranker)...")
try:
    reranker = CrossEncoder(
        "BAAI/bge-reranker-v2-m3",
        max_length=512,
        device="cpu"
    )
    print("✅ 重排序模型加载成功！")
except Exception as e:
    print(f"⚠️ 重排序模型加载失败: {e}")
    reranker = None
```

**重排序的作用：**
```
初步检索结果（可能不够精确）：
文档A: 0.75
文档B: 0.88
文档C: 0.95

    ↓ CrossEncoder 重排序（更精确）

重排序后：
文档C: 0.98 ✅ 最相关
文档A: 0.92 ✅ 第二相关
文档B: 0.65 ❌ 其实不太相关
```

### 组件6：大语言模型 (LLM)

**代码：第 700-708 行**
```python
print(f"配置大模型 (API模型名: {actual_model_name})...")
llm = None
try:
    llm = build_chat_model(
        active_model_id=active_model_id,
        streaming=True
    )
    print("✅ 大模型通过统一API配置成功！")
except Exception as e:
    print(f"❌ 初始化大模型失败: {e}.")
    return None
```

### 返回所有组件

**代码：第 792-800 行**
```python
components = {
    "llm": llm,
    "embeddings": embeddings_model,
    "vectorstore": vectorstore,
    "retriever": ensemble_retriever,
    "reranker": reranker,
    "parent_docs": parent_docs,
    "child_docs": child_docs,
}

# 缓存组件
with _CORE_COMPONENTS_LOCK:
    _CORE_COMPONENTS_CACHE[active_model_id] = components

return components
```

**这一层的作用：**
- ✅ 加载 Embedding 模型（文本→向量）
- ✅ 加载 ChromaDB 向量数据库
- ✅ 加载父子文档
- ✅ 创建混合检索器（向量+BM25）
- ✅ 加载重排序模型
- ✅ 加载 LLM 模型

---

## 第5层：向量检索执行

```
┌─────────────────────────────────────────────────────────────┐
│                     用户提问                                  │
│              "财付通违反了哪些法律？"                          │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│  第1步：问题理解与改写 (contextualize_question_node)          │
│  - 结合对话历史                                               │
│  - 将问题改写为独立的、可检索的问题                            │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│  第2步：查询扩展 (query_expansion_node)                       │
│  - 生成多个相关查询                                           │
│  - 例如："财付通违规"、"支付机构法律责任"                      │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│  第3步：向量检索 (standard_retrieval_node)                    │
│  ┌──────────────────────────────────────────────────────┐   │
│  │  3.1 将查询转换为向量 (Embedding)                      │   │
│  │      "财付通违反了哪些法律？"                           │   │
│  │              ↓                                        │   │
│  │      [0.23, -0.45, 0.67, ...]  (768维向量)           │   │
│  └──────────────────────────────────────────────────────┘   │
│  ┌──────────────────────────────────────────────────────┐   │
│  │  3.2 在 ChromaDB 中搜索相似向量                        │   │
│  │      - 使用 HNSW 算法快速查找                          │   │
│  │      - 返回最相似的 120 个子文档                       │   │
│  └──────────────────────────────────────────────────────┘   │
│  ┌──────────────────────────────────────────────────────┐   │
│  │  3.3 通过 parent_id 找回完整的父文档                   │   │
│  │      子文档 → 父文档ID → 从 parent_docs.pkl 加载       │   │
│  └──────────────────────────────────────────────────────┘   │
│  ┌──────────────────────────────────────────────────────┐   │
│  │  3.4 BM25 关键词检索（混合检索）                       │   │
│  │      - 基于 TF-IDF 的传统检索                          │   │
│  │      - 返回 60 个相关文档                              │   │
│  └──────────────────────────────────────────────────────┘   │
│  ┌──────────────────────────────────────────────────────┐   │
│  │  3.5 混合检索融合                                      │   │
│  │      - 向量检索权重：60%                               │   │
│  │      - BM25 检索权重：40%                              │   │
│  │      - 合并结果                                        │   │
│  └──────────────────────────────────────────────────────┘   │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│  第4步：文档融合与重排序 (fuse_and_rerank_node)               │
│  - 去重                                                       │
│  - 使用 CrossEncoder 重排序（更精确）                         │
│  - 截断到 TOP 25 个文档                                       │
│  - 限制总字符数：30,000                                       │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│  第5步：生成答案 (answer_generation_node)                     │
│  ┌──────────────────────────────────────────────────────┐   │
│  │  Prompt 模板：                                        │   │
│  │  ┌────────────────────────────────────────────────┐  │   │
│  │  │ 你是一个专业的AI助手。                          │  │   │
│  │  │                                                 │  │   │
│  │  │ 参考以下文档：                                  │  │   │
│  │  │ [文档1] 财付通处理报告...                       │  │   │
│  │  │ [文档2] 举报材料...                             │  │   │
│  │  │ ...                                             │  │   │
│  │  │                                                 │  │   │
│  │  │ 用户问题：财付通违反了哪些法律？                 │  │   │
│  │  │                                                 │  │   │
│  │  │ 请基于上述文档回答。                             │  │   │
│  │  └────────────────────────────────────────────────┘  │   │
│  └──────────────────────────────────────────────────────┘   │
│  ┌──────────────────────────────────────────────────────┐   │
│  │  LLM 流式生成答案                                     │   │
│  │  "根据文档显示，财付通被举报违反了..."               │   │
│  └──────────────────────────────────────────────────────┘   │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│                   返回答案给用户                              │
│  + 引用的文档来源                                             │
│  + 检索统计信息                                               │
└─────────────────────────────────────────────────────────────┘
```

---

## 代码实现路径

### 入口点

```
main_api.py (FastAPI 应用)
    ↓
    第 578 行: response = await dispatch_task(...)
    ↓
modules/agent_executor.py
    ↓
    第 52-62 行: if module_name == "知识库问答":
                  process_knowledge_qa_request(...)
    ↓
modules/workflows/knowledge_base_workflow.py
    ↓
    第 367-456 行: async def process_knowledge_qa_request(...)
```

### 关键文件

| 文件 | 作用 | 关键函数 |
|------|------|---------|
| `main_api.py` | FastAPI 入口 | `/api/v1/chat` 接口 |
| `modules/agent_executor.py` | 任务调度器 | `dispatch_task()` |
| `modules/workflows/knowledge_base_workflow.py` | RAG 核心流程 | `process_knowledge_qa_request()` |
| `common/components.py` | 组件加载 | `get_core_components()` |

---

## 核心组件加载

### 代码位置：`common/components.py` 第 678-778 行

```python
def get_core_components(active_model_id: str) -> Optional[Dict]:
    """
    加载 RAG 所需的所有核心组件
    """
```

### 加载的组件

#### 1. 向量数据库 (ChromaDB)

**代码：第 732-736 行**
```python
vectorstore = Chroma(
    collection_name="s_ai_assistant_child_collection",
    embedding_function=embeddings_model,
    persist_directory="chroma_db_parent_child"
)
```

**作用：**
- 存储 13,790 个子文档的向量
- 支持相似度搜索

#### 2. 父文档存储 (parent_docs.pkl)

**代码：第 737-738 行**
```python
with open(parent_docs_path, "rb") as f:
    parent_docs = pickle.load(f)
```

**内容：**
- 4,330 个完整文档
- 举报材料、处理报告等

#### 3. 子文档存储 (child_docs.pkl)

**代码：第 739-740 行**
```python
with open(child_docs_path, "rb") as f:
    child_docs = pickle.load(f)
```

**内容：**
- 13,790 个文档块
- 每个块通过 `parent_id` 关联到父文档

#### 4. Embedding 模型

**代码：第 719-724 行**
```python
embeddings_model = OpenAIEmbeddingAdapter(
    api_key=embedding_api_key,
    api_base=embedding_api_base,
    model="qwen3-vl-embedding-8b",
)
```

**作用：**
- 将文本转换为向量
- 用于查询和文档的相似度计算

#### 5. 大语言模型 (LLM)

**代码：第 704 行**
```python
llm = build_chat_model(active_model_id=active_model_id, streaming=True)
```

**支持的模型：**
- DeepSeek V3.1
- DeepSeek R1
- GLM-4.6V
- Hunyuan
- Qwen3.5
- Kimi K2

#### 6. 混合检索器 (Ensemble Retriever)

**代码：第 756-777 行**
```python
# 向量检索器
parent_retriever = ParentDocumentRetriever(
    vectorstore=vectorstore,
    docstore=docstore,
    child_splitter=child_splitter,
    search_kwargs={"k": 120}  # 返回 120 个结果
)

# BM25 关键词检索器
bm25_retriever = BM25Retriever.from_documents(
    documents=parent_docs,
    k=60  # 返回 60 个结果
)

# 混合检索器
ensemble_retriever = EnsembleRetriever(
    retrievers=[bm25_retriever, parent_retriever],
    weights=[0.4, 0.6]  # BM25: 40%, 向量: 60%
)
```

#### 7. 重排序模型 (Reranker)

**代码：第 780-785 行**
```python
reranker = CrossEncoder(
    "BAAI/bge-reranker-v2-m3",
    max_length=512,
    device="cpu"
)
```

**作用：**
- 对检索结果进行精确重排序
- 提高最终文档的相关性

---

## 查询处理流程

### 代码位置：`modules/workflows/knowledge_base_workflow.py`

### 流程图构建

**代码：第 293-328 行**
```python
def build_knowledge_qa_graph():
    graph = StateGraph(DialogueState)

    # 添加节点
    graph.add_node("contextualizer", contextualize_question_node)
    graph.add_node("query_expander", query_expansion_node)
    graph.add_node("kb_retrieval", standard_retrieval_node)
    graph.add_node("fuse_and_rerank", fuse_and_rerank_node)
    graph.add_node("answer_generator", answer_generation_node)

    # 定义流程
    graph.set_entry_point("contextualizer")
    graph.add_edge("contextualizer", "query_expander")
    graph.add_edge("query_expander", "kb_retrieval")
    graph.add_edge("kb_retrieval", "fuse_and_rerank")
    graph.add_edge("fuse_and_rerank", "answer_generator")
    graph.add_edge("answer_generator", END)

    return graph.compile()
```

### 节点详解

#### 节点1：问题理解 (contextualize_question_node)

**代码：第 38-55 行**
```python
async def contextualize_question_node(state: DialogueState, config: RunnableConfig):
    # 将对话历史和当前问题结合
    # 生成一个独立的、可直接检索的问题

    if not history_str:
        standalone_question = current_question
    else:
        standalone_question = await contextualize_q_chain.ainvoke(
            {"chat_history": history_str, "question": current_question}
        )

    return {"standalone_question": standalone_question}
```

**示例：**
```
对话历史：
用户：财付通是什么？
AI：财付通是腾讯旗下的支付平台。

当前问题：它违反了哪些法律？

独立问题：财付通违反了哪些法律？
```

#### 节点2：查询扩展 (query_expansion_node)

**代码：第 78-88 行**
```python
async def query_expansion_node(state: DialogueState, config: RunnableConfig):
    # 生成多个相关查询
    expansion_chain = QUERY_EXPANSION_PROMPT | llm | StrOutputParser()
    generated_str = await expansion_chain.ainvoke({"question": state["standalone_question"]})

    # 合并原始问题和扩展问题
    all_queries = [state["standalone_question"]] + [q.strip() for q in generated_str.split('\n') if q.strip()]

    return {"expanded_queries": all_queries}
```

**示例：**
```
原始问题：财付通违反了哪些法律？

扩展查询：
1. 财付通违反了哪些法律？
2. 财付通违规行为
3. 支付机构法律责任
4. 财付通举报材料
5. 非银行支付机构管理办法
```

#### 节点3：知识库检索 (standard_retrieval_node)

**代码：第 91-101 行**
```python
async def standard_retrieval_node(state: DialogueState, config: RunnableConfig):
    retriever = core["retriever"]  # 混合检索器
    queries = state.get("expanded_queries", [state.get("standalone_question")])

    docs = []
    for q in queries:
        docs.extend(await retriever.ainvoke(q))  # 对每个查询检索

    return {"kb_docs": docs}
```

**检索过程：**
```
查询1: "财付通违反了哪些法律？"
    ↓
    向量检索 (120个) + BM25检索 (60个)
    ↓
    合并结果

查询2: "财付通违规行为"
    ↓
    向量检索 (120个) + BM25检索 (60个)
    ↓
    合并结果

...

最终：可能有数百个文档（包含重复）
```

#### 节点4：融合与重排序 (fuse_and_rerank_node)

**代码：第 104-184 行**
```python
async def fuse_and_rerank_node(state: DialogueState, config: RunnableConfig):
    kb_docs = state.get("kb_docs", [])

    # 1. 去重
    unique_docs = deduplicate_documents(kb_docs)

    # 2. 重排序（可选）
    if is_reranking_enabled:
        reranked_docs = await rerank_documents(unique_docs, state["standalone_question"])

    # 3. 截断
    TOP_N = 25  # 标准模式
    context_limit = 30000  # 字符限制

    final_docs = smart_truncate(reranked_docs, context_limit)

    # 4. 格式化
    final_docs_str = format_docs_with_metadata_for_context(final_docs)

    return {"final_docs": final_docs, "final_docs_str": final_docs_str}
```

**处理流程：**
```
输入：300个文档（包含重复）
    ↓
去重：150个文档
    ↓
重排序：按相关性排序
    ↓
截断：TOP 25个文档
    ↓
字符限制：总共不超过 30,000 字符
    ↓
格式化：生成上下文字符串
```

#### 节点5：答案生成 (answer_generation_node)

**代码：第 187-200 行**
```python
async def answer_generation_node(state: DialogueState, config: RunnableConfig):
    context = state.get("final_docs_str")
    question = state.get("standalone_question")

    generation_chain = KNOWLEDGE_BASE_QA_PROMPT | llm | StrOutputParser()
    stream = generation_chain.astream({"question": question, "context": context})

    return {"generation_stream": stream}
```

**Prompt 模板（简化版）：**
```
你是一个专业的AI助手。

参考以下文档：
[文档1] 来源：6-陈光伟-关于2024年4月18日举报事项的处理报告.docx
内容：财付通支付科技有限公司关于2024年4月18日举报事项的处理报告...

[文档2] 来源：举报材料.pdf
内容：举报人认为财付通公司未尽到风险管控职责...

...

用户问题：财付通违反了哪些法律？

请基于上述文档回答，并引用具体来源。
```

---

## 向量检索原理

### 什么是向量？

```
文本 → Embedding 模型 → 向量

"财付通违反了哪些法律？"
    ↓
[0.23, -0.45, 0.67, 0.12, -0.89, ...]  (768维向量)
```

### 相似度计算

```
查询向量：[0.23, -0.45, 0.67, ...]
文档1向量：[0.25, -0.43, 0.65, ...]  → 相似度：0.95 ✅ 很相似
文档2向量：[-0.80, 0.90, -0.20, ...] → 相似度：0.12 ❌ 不相似
```

### ChromaDB 的 HNSW 算法

**HNSW = Hierarchical Navigable Small World（分层可导航小世界图）**

```
层级结构：
第3层：  ●─────●─────●  (粗略搜索)
         │     │     │
第2层：  ●──●──●──●──●  (中等精度)
         │  │  │  │  │
第1层：  ●●●●●●●●●●●●●  (精确搜索)

搜索过程：
1. 从顶层开始，快速定位大致区域
2. 逐层下降，逐步精确
3. 在底层找到最相似的向量
```

**优势：**
- 速度快：O(log N) 复杂度
- 精度高：接近暴力搜索的准确度
- 适合大规模数据：13,790 个向量

### 父子文档检索策略

**为什么要分父子文档？**

```
问题：
- 完整文档太长 → 向量不精确
- 文档块太小 → 缺少上下文

解决方案：
1. 用小块（子文档）做检索 → 精确匹配
2. 返回完整文档（父文档）→ 完整上下文
```

**实现：**
```python
# 第 756-762 行
parent_retriever = ParentDocumentRetriever(
    vectorstore=vectorstore,      # 存储子文档向量
    docstore=docstore,             # 存储父文档
    child_splitter=child_splitter, # 子文档切分器
    id_key="parent_id",            # 关联键
    search_kwargs={"k": 120}       # 返回120个子文档
)
```

**检索流程：**
```
用户查询
    ↓
转换为向量
    ↓
在 ChromaDB 中搜索相似的子文档向量
    ↓
找到 120 个最相似的子文档
    ↓
通过 parent_id 找到对应的父文档
    ↓
从 parent_docs.pkl 加载完整父文档
    ↓
返回完整文档
```

---

## 混合检索策略

### 为什么需要混合检索？

**向量检索的局限：**
- ❌ 对专有名词不敏感（如"财付通"）
- ❌ 对精确匹配不友好

**BM25 的优势：**
- ✅ 基于关键词匹配
- ✅ 对专有名词敏感
- ✅ 传统但有效

### 混合检索实现

**代码：第 774-777 行**
```python
ensemble_retriever = EnsembleRetriever(
    retrievers=[bm25_retriever, parent_retriever],
    weights=[0.4, 0.6]  # BM25: 40%, 向量: 60%
)
```

### 融合算法

```
向量检索结果：
文档A: 0.95
文档B: 0.88
文档C: 0.75

BM25检索结果：
文档A: 0.80
文档D: 0.70
文档B: 0.65

融合（加权平均）：
文档A: 0.95 * 0.6 + 0.80 * 0.4 = 0.89 ✅ 第1名
文档B: 0.88 * 0.6 + 0.65 * 0.4 = 0.79 ✅ 第2名
文档C: 0.75 * 0.6 + 0.00 * 0.4 = 0.45
文档D: 0.00 * 0.6 + 0.70 * 0.4 = 0.28
```

---

## 答案生成

### Prompt 工程

**代码位置：`common/prompts.py`**

```python
KNOWLEDGE_BASE_QA_PROMPT = ChatPromptTemplate.from_messages([
    ("system", """你是一个专业的AI助手。

请基于以下参考文档回答用户的问题：

{context}

要求：
1. 答案必须基于参考文档
2. 引用具体来源
3. 如果文档中没有相关信息，明确说明
4. 保持客观、准确"""),
    ("user", "{question}")
])
```

### 流式生成

**代码：第 199 行**
```python
stream = generation_chain.astream({"question": question, "context": context})
```

**流式输出的好处：**
- ✅ 用户体验好（逐字显示）
- ✅ 降低延迟感
- ✅ 可以提前看到部分答案

### 答案返回

**代码：第 430-442 行**
```python
async for chunk in final_stream:
    text = getattr(chunk, "content", None) or str(chunk)
    yield {"event": "assistant", "data": text}
    await asyncio.sleep(0)
```

**SSE 格式：**
```
event: assistant
data: 根据

event: assistant
data: 文档

event: assistant
data: 显示

...

event: done
data: {"sources": [...], "retrieval_stats": {...}}
```

---

## 总结

### RAG 的核心价值

1. **减少幻觉**
   - AI 基于真实文档回答
   - 不会凭空编造法律条文

2. **可追溯性**
   - 每个答案都有来源
   - 可以验证准确性

3. **知识更新**
   - 无需重新训练模型
   - 只需更新知识库

### 本系统的 RAG 特点

1. **混合检索**
   - 向量检索 + BM25
   - 兼顾语义和关键词

2. **父子文档策略**
   - 小块检索，完整返回
   - 平衡精度和上下文

3. **重排序优化**
   - CrossEncoder 精确排序
   - 提高最终文档质量

4. **流式生成**
   - 逐字输出
   - 更好的用户体验

### 为什么会产生法律幻觉？

**根本原因：**
```
数据库中存储的内容：
✅ 举报材料
✅ 处理报告
✅ 法律条文编号（如"第27条"）
❌ 法律条文的具体内容

AI 生成答案时：
1. 从数据库检索到"第27条"
2. 但数据库中没有第27条的具体内容
3. AI 从训练数据中"补充"内容
4. 导致可能产生幻觉
```

**解决方案：**
1. 建立法律条文知识库
2. 将完整法律条文加入向量数据库
3. 添加法律引用验证机制

---

**文档版本：** 1.0
**创建日期：** 2026-03-16
**作者：** Claude
**重要性：** ⭐⭐⭐⭐⭐
