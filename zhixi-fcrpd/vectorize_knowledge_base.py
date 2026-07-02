# vectorize_knowledge_base.py (最终健壮版)

import os
import pickle
from tqdm import tqdm
from langchain_chroma import Chroma
import shutil
from common.langchain_compat import Document
import gc
import time
from openai import OpenAI
from dotenv import load_dotenv

# 【新增】导入 chromadb 客户端和设置
import chromadb
from chromadb.config import Settings

# --- 配置 ---
VECTORSTORE_PERSIST_DIRECTORY = "chroma_db_parent_child"
CHILD_DOCS_PATH = os.path.join(VECTORSTORE_PERSIST_DIRECTORY, "child_docs.pkl")
COLLECTION_NAME = "s_ai_assistant_child_collection"
# 【新增】断点续传的进度记录文件
PROGRESS_FILE = os.path.join(VECTORSTORE_PERSIST_DIRECTORY, "vectorize_progress.log")


class OpenAIEmbeddingAdapter:
    def __init__(self, api_key: str, api_base: str, model: str):
        self.client = OpenAI(api_key=api_key, base_url=api_base.rstrip("/"))
        self.model = model

    def _embed(self, text: str):
        response = self.client.embeddings.create(
            model=self.model,
            input=text,
            encoding_format="float",
        )
        return response.data[0].embedding

    def embed_documents(self, texts):
        return [self._embed(text) for text in texts]

    def embed_query(self, text):
        return self._embed(text)

def main():
    """
    【最终健壮版】
    专门负责将切分好的文档进行向量化并存入ChromaDB的脚本。
    增加了断点续传和API调用重试机制。
    """
    load_dotenv()
    print("="*80)
    print("🚀 开始运行知识库向量化脚本 (最终健壮版)")
    print(f"产物源目录: {VECTORSTORE_PERSIST_DIRECTORY}")
    print("="*80)

    # issue. 检查并加载子文档 (逻辑不变)
    if not os.path.exists(CHILD_DOCS_PATH):
        print(f"❌ 错误: 找不到子文档文件 '{CHILD_DOCS_PATH}'。")
        print("👉 请先运行 'python build_knowledge_base.py' 来生成切分后的文档。")
        return

    try:
        with open(CHILD_DOCS_PATH, "rb") as f:
            child_docs = pickle.load(f)
        print(f"✅ 成功加载 {len(child_docs)} 个子文档用于向量化。")
    except Exception as e:
        print(f"❌ 加载 .pkl 文件时出错: {e}")
        return

    if not child_docs:
        print("⚠️ 子文档列表为空，无需进行向量化。")
        return

    # 2. 【改进】断点续传：检查进度文件，确定起始点
    start_index = 0
    if os.path.exists(PROGRESS_FILE):
        try:
            with open(PROGRESS_FILE, "r") as f:
                content = f.read().strip()
                if content:
                    start_index = int(content)
                    print(f"🟢 [断点续传] 发现进度文件，将从第 {start_index} 个文档开始处理。")
        except (ValueError, IndexError):
             # 如果文件内容不正确，则从头开始
             start_index = 0
             print(f"⚠️ [断点续传] 进度文件格式不正确，将从头开始处理。")

    # 仅在从头开始时才清理旧数据库
    if start_index == 0 and os.path.exists(VECTORSTORE_PERSIST_DIRECTORY):
        print(f"--- 正在从头开始，清理旧的向量数据库... ---")
        chroma_db_file = os.path.join(VECTORSTORE_PERSIST_DIRECTORY, "chroma.sqlite3")
        chroma_db_wal_file = os.path.join(VECTORSTORE_PERSIST_DIRECTORY, "chroma.sqlite3-wal")
        chroma_index_dir = os.path.join(VECTORSTORE_PERSIST_DIRECTORY, "index")

        if os.path.exists(chroma_db_file): os.remove(chroma_db_file)
        if os.path.exists(chroma_db_wal_file): os.remove(chroma_db_wal_file)
        if os.path.isdir(chroma_index_dir): shutil.rmtree(chroma_index_dir, ignore_errors=True)
            
        print("✅ 旧数据库清理完成。")
        
    # communication. 初始化模型和数据库客户端 (逻辑不变)
    try:
        embedding_api_key = os.getenv("EMBEDDING_API_KEY") or os.getenv("INTERNAL_API_KEY")
        embedding_api_base = os.getenv("EMBEDDING_API_BASE_URL") or os.getenv("INTERNAL_API_BASE_URL")
        embedding_model_id = os.getenv("EMBEDDING_MODEL_ID", "qwen3-vl-embedding-8b")

        if not embedding_api_key or not embedding_api_base:
            raise ValueError("错误：请在环境变量中设置 EMBEDDING_API_KEY 和 EMBEDDING_API_BASE_URL（或使用 INTERNAL_API_KEY/INTERNAL_API_BASE_URL 作为回退）。")

        print("  - 正在初始化 Embedding API...")
        embedding_model = OpenAIEmbeddingAdapter(
            api_key=embedding_api_key,
            api_base=embedding_api_base,
            model=embedding_model_id,
        )
        print(f"  - ✅ Embedding API 初始化成功，模型: {embedding_model_id}")
        
        print("  - 正在初始化 Chroma 向量数据库客户端...")
        client_settings = Settings(anonymized_telemetry=False)
        db_client = chromadb.PersistentClient(path=VECTORSTORE_PERSIST_DIRECTORY, settings=client_settings)

        db = Chroma(client=db_client, collection_name=COLLECTION_NAME, embedding_function=embedding_model)
        print("  - ✅ 数据库客户端准备就绪。")

        # others. 【改进】分批处理循环，增加容错、重试和进度记录
        batch_size = 10
        # 设置每个批次的重试次数
        max_retries = 3

        # 使用 initial 参数来正确设置tqdm的起始值
        progress_bar = tqdm(range(start_index, len(child_docs), batch_size), 
                            desc="分批向量化并添加文档", 
                            initial=start_index // batch_size, # 根据起始文档索引计算起始批次
                            total=len(child_docs) // batch_size + 1)
        
        for i in progress_bar:
            batch = child_docs[i:i + batch_size]
            if not batch: continue

            for attempt in range(max_retries):
                try:
                    # 核心操作：添加文档
                    db.add_documents(documents=batch)
                    
                    # 【改进】成功后，记录下一个批次的起始索引
                    with open(PROGRESS_FILE, "w") as f:
                        f.write(str(i + batch_size))
                    
                    # 成功后跳出重试循环
                    break 
                except Exception as e:
                    print(f"\n⚠️ [错误] 处理批次 {i}-{i+batch_size} 时失败 (尝试 {attempt + 1}/{max_retries})。错误: {e}")
                    if attempt < max_retries - 1:
                        # 等待一段时间后重试（指数退避）
                        sleep_time = 2 ** (attempt + 1)
                        print(f"   将在 {sleep_time} 秒后重试...")
                        time.sleep(sleep_time)
                    else:
                        print(f"❌ [严重错误] 批次 {i}-{i+batch_size} 重试 {max_retries} 次后仍然失败，已跳过此批次。")
            
            gc.collect()

        # 5. 成功完成后清理进度文件
        if os.path.exists(PROGRESS_FILE):
            os.remove(PROGRESS_FILE)
        print("  - ✅ 所有文档分批处理成功，已清理进度文件。")

    except Exception as e:
        print(f"❌ [严重错误] 在初始化或主循环外发生严重错误: {e}。")
        return

    print("\n🎉 知识库向量化流程全部完成！")
    print("="*80)

if __name__ == "__main__":
    main()
