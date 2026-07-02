# main_api.py（最终版，按你的原始文件最小修改：加入CORS + SSE 包装器 + 正确的流式响应头）
import json
import time
import asyncio
import re
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from uuid import uuid4
from pathlib import Path

from fastapi import (
    APIRouter,
    Depends,
    FastAPI,
    File,
    Header,
    HTTPException,
    Query,
    Request,
    UploadFile,
)
from fastapi.responses import StreamingResponse
from fastapi import status
from pydantic import BaseModel, ConfigDict
from typing import Dict, List, Optional, Any
import inspect
from fastapi.staticfiles import StaticFiles
import os
import uvicorn
from dotenv import load_dotenv
# --- 核心修改：步骤1 - 导入 CORSMiddleware（你原文件已包含，保留并上移到固定位置） ---
from fastapi.middleware.cors import CORSMiddleware
from modules.agent_executor import dispatch_task
# --- 解决方案：导入后处理器 ---
from common.components import save_to_temp, post_process_markdown
from sqlalchemy import select, text, inspect as sqlalchemy_inspect
from sqlalchemy.orm import Session

from db.database import Base, engine, get_db
from db.models import Conversation, Message, User
from common.types import ComplaintMaterialCounts, ComplaintMaterials

# 注意：项目使用 RecursiveCharacterTextSplitter，不需要NLTK数据



def _split_env_list(raw_value: str) -> List[str]:
    if not raw_value:
        return []
    return [item.strip() for item in raw_value.split(',') if item.strip()]


def _deduplicate(items: List[str]) -> List[str]:
    seen = set()
    ordered = []
    for entry in items:
        if entry not in seen:
            ordered.append(entry)
            seen.add(entry)
    return ordered


ALLOWED_MODULES = {"知识库问答", "举报报告生成","支付处投诉报告生成"}

# 限制同时生成报告的数量（防止压垮 LLM API）
REPORT_CONCURRENCY_LIMIT = asyncio.Semaphore(20)  # 支持最多 20 个并发报告生成


class ChatRequest(BaseModel):
    module_name: str
    user_query: str
    chat_history: List[Dict[str, str]]
    session_id: str
    web_search_enabled: Optional[bool] = False
    reranking_enabled: Optional[bool] = True
    long_context_enabled: Optional[bool] = False
    active_model_id: str
    complaint_materials: Optional[ComplaintMaterials] = None
    complaint_material_counts: Optional[ComplaintMaterialCounts] = None
    complaint_category_key: Optional[str] = None


class ConversationCreate(BaseModel):
    title: Optional[str] = None
    session_id: Optional[str] = None
    module_name: str


class MessageCreate(BaseModel):
    role: str
    content: str


class MessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    role: str
    content: str
    created_at: datetime


class ConversationSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    title: str
    session_id: str
    module_name: str
    created_at: datetime
    updated_at: datetime


class ConversationDetail(ConversationSummary):
    messages: List[MessageResponse]
    order: Optional[int] = None
    status: Optional[str] = None

progress_line_pattern = re.compile(r"^\s*\d+\.\s*正在.+")


def strip_progress_lines(text: str) -> str:
    if not text:
        return ""
    lines = []
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped:
            lines.append('')
            continue
        core = stripped.strip('`').strip()
        if core and progress_line_pattern.match(core):
            continue
        lines.append(line)
    cleaned = "\n".join(lines)
    return cleaned.strip()


app = FastAPI(
    title="止息 AI API",
    description="为止息前端提供服务的后端 API",
    version="1.0.0"
)

# Rule.md要求：在创建表之前启用外键约束，确保数据完整性
# SQLite需要显式启用外键约束
from sqlalchemy import event
@event.listens_for(engine, "connect")
def set_sqlite_pragma(dbapi_connection, connection_record):
    """启用SQLite外键约束"""
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()

from contextlib import asynccontextmanager

@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    应用生命周期管理器
    替代已废弃的 @app.on_event("startup")
    """
    # 启动时执行
    # Rule.md要求：检查/创建/data/storage目录
    storage_dir = Path("/data/storage")
    storage_dir.mkdir(parents=True, exist_ok=True)

    # 初始化数据库表结构
    Base.metadata.create_all(bind=engine)

    # 执行数据库迁移和更新
    with engine.begin() as conn:
        inspector = sqlalchemy_inspect(conn)
        conversation_columns = {column['name'] for column in inspector.get_columns('conversations')}
        if 'module_name' not in conversation_columns:
            conn.execute(text("ALTER TABLE conversations ADD COLUMN module_name VARCHAR(64)"))
            conn.execute(text("UPDATE conversations SET module_name = '知识库问答' WHERE module_name IS NULL OR module_name = ''"))
        conn.execute(
            text(
                "UPDATE conversations SET module_name = '知识库问答' "
                "WHERE module_name IS NULL OR module_name = '' "
                "OR module_name NOT IN ('知识库问答', '举报报告生成','支付处投诉报告生成')"
            )
        )

    print("[OK] 应用启动初始化完成")

    yield  # 应用运行中

    # 关闭时执行（如需要清理资源，可以在这里添加代码）
    print("[OK] 应用关闭完成")


# 使用 lifespan 参数重新创建 FastAPI 应用
app = FastAPI(
    title="止息 AI API",
    description="为止息前端提供服务的后端 API",
    version="1.0.0",
    lifespan=lifespan
)


# --- 核心修改：步骤2 - 基于环境变量构建 CORS 允许的源 ---
# 默认使用本地开发端口，额外域名可通过环境变量配置
frontend_port = os.getenv("FRONTEND_PORT", "3001")
frontend_extra_ports = _split_env_list(os.getenv("FRONTEND_ADDITIONAL_PORTS", "3000,3001,5173"))

backend_port = os.getenv("BACKEND_PORT", "8503")
backend_extra_ports = _split_env_list(os.getenv("BACKEND_ADDITIONAL_PORTS", ""))
dev_hosts = _split_env_list(os.getenv("DEV_HOSTS", "localhost,127.0.0.1"))

local_origin_ports = _deduplicate([
    *(port for port in [frontend_port, backend_port] if port),
    *frontend_extra_ports,
    *backend_extra_ports,
])

origins = []
for host in dev_hosts or ["localhost"]:
    for port in local_origin_ports:
        origins.append(f"http://{host}:{port}")
# 永久允许常用的本地端口（避免环境变量遗漏）
for host in dev_hosts or ["localhost"]:
    for port in ["3001", "3002", "3003", "3004", "3005", "5173"]:
        origins.append(f"http://{host}:{port}")

# 通过环境变量 CORS_ALLOW_ORIGINS 追加域名，逗号分隔
extra_origins = _split_env_list(os.getenv("CORS_ALLOW_ORIGINS", ""))
origins.extend(extra_origins)
origins = _deduplicate(origins)

# 允许所有 localhost 端口（开发环境）
origin_regex = os.getenv("CORS_ALLOW_ORIGIN_REGEX") or r"http://localhost:\d+"

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,       # 允许访问的源
    allow_credentials=True,      # 支持 cookie
    allow_methods=["*"],         # 允许所有方法 (GET, POST, OPTIONS 等)
    allow_headers=["*"],         # 允许所有请求头
    allow_origin_regex=origin_regex,
)
# --- 核心修改结束 ---

# Rule.md要求：统一登录对接，添加根路径路由
# 注意：根路径由静态文件挂载处理，见第732行的app.mount("/")
# 此处的健康检查使用/health端点


async def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
    # Rule.md要求：平台网关已对接统一登录，应用可从 http header 中的Staffname字段的值作为用户名
    staff_name: Optional[str] = Header(default=None, alias="Staffname", description="员工姓名（通过请求头传递）")
) -> User:
    # Rule.md：优先使用平台网关传递的Staffname
    # 如果Staffname存在，直接使用；否则回退到原有的IP识别方式
    if staff_name:
        external_id = f"staff:{staff_name}"
        display_name = staff_name
    else:
        # 向后兼容：使用原有的IP识别方式
        forwarded_for = request.headers.get("X-Forwarded-For", "")
        candidate = forwarded_for.split(",")[0].strip() if forwarded_for else None
        peer = request.client.host if request.client else None
        external_id = candidate or peer
        display_name = external_id

    if not external_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="无法识别请求来源")

    stmt = select(User).where(User.external_id == external_id)
    user = db.execute(stmt).scalar_one_or_none()
    if user is None:
        user = User(external_id=external_id, display_name=display_name)
        db.add(user)
        db.commit()
        db.refresh(user)
    return user


api_router = APIRouter(prefix="/api")


@api_router.get("/conversations", response_model=List[ConversationSummary])
def list_conversations(
    module: str = Query(..., description="需要过滤的模块名称"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    module_value = module.strip()
    if module_value not in ALLOWED_MODULES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="不支持的模块类型")
    stmt = (
        select(Conversation)
        .where(
            Conversation.user_id == current_user.id,
            Conversation.module_name == module_value,
        )
        .order_by(Conversation.updated_at.desc())
    )
    conversations = db.execute(stmt).scalars().all()
    return [
        ConversationSummary(
            id=conversation.id,
            title=conversation.title,
            session_id=conversation.session_id,
            module_name=conversation.module_name,
            created_at=conversation.created_at,
            updated_at=conversation.updated_at,
        )
        for conversation in conversations
    ]


@api_router.get(
    "/conversations/{conversation_id}", response_model=ConversationDetail
)
def get_conversation(
    conversation_id: int,
    module: Optional[str] = Query(None, description="模块名称"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    module_value = module.strip() if module else None
    if module_value and module_value not in ALLOWED_MODULES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="不支持的模块类型")
    convo_stmt = select(Conversation).where(
        Conversation.id == conversation_id,
        Conversation.user_id == current_user.id,
    )
    conversation = db.execute(convo_stmt).scalar_one_or_none()
    if conversation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="未找到对话")
    if module_value and conversation.module_name != module_value:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="未找到对话")

    messages_stmt = (
        select(Message)
        .where(Message.conversation_id == conversation.id)
        .order_by(Message.created_at.asc())
    )
    messages = db.execute(messages_stmt).scalars().all()
    return ConversationDetail(
        id=conversation.id,
        title=conversation.title,
        session_id=conversation.session_id,
        module_name=conversation.module_name,
        created_at=conversation.created_at,
        updated_at=conversation.updated_at,
        messages=[
            MessageResponse(
                id=message.id,
                role=message.role,
                content=message.content,
                created_at=message.created_at,
            )
            for message in messages
        ],
    )


@api_router.post("/conversations", response_model=ConversationDetail, status_code=status.HTTP_201_CREATED)
def create_conversation(
    payload: ConversationCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    session_identifier = payload.session_id or str(uuid4())
    module_name_value = payload.module_name.strip() if payload.module_name else "知识库问答"
    if module_name_value not in ALLOWED_MODULES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="不支持的模块类型")
    title = payload.title or "新建对话"
    conversation = Conversation(
        user_id=current_user.id,
        title=title,
        session_id=session_identifier,
        module_name=module_name_value,
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow(),
    )
    db.add(conversation)
    db.commit()
    db.refresh(conversation)
    return ConversationDetail(
        id=conversation.id,
        title=conversation.title,
        session_id=conversation.session_id,
        module_name=conversation.module_name,
        created_at=conversation.created_at,
        updated_at=conversation.updated_at,
        messages=[],
    )


@api_router.post(
    "/conversations/{conversation_id}/messages",
    response_model=MessageResponse,
    status_code=status.HTTP_201_CREATED,
)
def append_message(
    conversation_id: int,
    payload: MessageCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    convo_stmt = select(Conversation).where(
        Conversation.id == conversation_id,
        Conversation.user_id == current_user.id,
    )
    conversation = db.execute(convo_stmt).scalar_one_or_none()
    if conversation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="未找到对话")

    message = Message(
        conversation_id=conversation.id,
        role=payload.role,
        content=payload.content,
        created_at=datetime.utcnow(),
    )
    db.add(message)
    conversation.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(message)
    return MessageResponse(
        id=message.id,
        role=message.role,
        content=message.content,
        created_at=message.created_at,
    )


app.include_router(api_router)


def _normalize_stream_chunk(chunk: Any) -> Optional[Dict[str, Any]]:
    if chunk is None:
        return None
    if isinstance(chunk, dict):
        event = chunk.get("event", "assistant")
        data = chunk.get("data", "")
    else:
        event = "assistant"
        data = chunk
    return {"event": event, "data": data}


# --- 新增：SSE 包装器（关键修改） ---
# 作用：把(异步/同步)生成器输出包装成 Server-Sent Events 帧："data: <chunk>\n\n"
async def _wrap_as_sse_async(gen):
    """Wrap an async iterator into proper SSE frames, preserving line integrity."""
    done_sent = False
    try:
        async for chunk in gen:
            normalized = _normalize_stream_chunk(chunk)
            if not normalized:
                continue
            event = normalized.get("event", "assistant")
            data = normalized.get("data", "")
            if isinstance(data, (dict, list)):
                payload = json.dumps(data, ensure_ascii=False)
            elif data is None:
                payload = ""
            else:
                payload = str(data)

            if event == "assistant":
                payload = post_process_markdown(payload)
            elif event == "progress":
                payload = payload.strip()
            elif event == "done":
                done_sent = True

            payload = payload.replace("\r\n", "\n").replace("\r", "\n")
            lines = payload.split("\n") if payload else [""]
            frame_parts = [f"event: {event}"]
            for line in lines:
                frame_parts.append(f"data: {line}")
            yield "\n".join(frame_parts) + "\n\n"
    except Exception as e:
        yield f"event: error\ndata: {str(e)}\n\n"
        done_sent = True
    finally:
        if not done_sent:
            yield "event: done\ndata: {}\n\n"


# --- 核心并发改造：将同步 Generator 放入线程池，转为 AsyncGenerator ---
# 报告生成 workflow 是同步 Generator，直接在事件循环中迭代会阻塞整个服务。
# 此函数将同步 Generator 放到独立线程中执行，通过 asyncio.Queue 将数据传回事件循环，
# 使得多个报告可以真正并行生成，互不干扰。
_REPORT_THREAD_POOL = ThreadPoolExecutor(max_workers=20, thread_name_prefix="report-gen")


async def _run_sync_gen_in_thread(sync_gen):
    """
    将同步 Generator 包装为 AsyncGenerator，在独立线程中运行。

    工作原理：
    1. 同步 Generator 在线程池的独立线程中迭代
    2. 每个 yield 的值通过 asyncio.Queue 传回事件循环
    3. 事件循环侧通过 async for 消费 Queue，不阻塞其他请求
    4. 使用 sentinel 对象标记 Generator 结束
    """
    loop = asyncio.get_running_loop()
    queue = asyncio.Queue(maxsize=64)
    _SENTINEL = object()
    _exception_holder = [None]

    def _worker():
        try:
            for item in sync_gen:
                # 线程安全地将数据放入 asyncio Queue
                future = asyncio.run_coroutine_threadsafe(queue.put(item), loop)
                future.result(timeout=300)  # 最多等 5 分钟
        except Exception as exc:
            _exception_holder[0] = exc
        finally:
            # 确保始终发送结束标记
            future = asyncio.run_coroutine_threadsafe(queue.put(_SENTINEL), loop)
            future.result(timeout=30)

    # 提交到线程池执行
    thread_future = loop.run_in_executor(_REPORT_THREAD_POOL, _worker)

    # 异步消费 Queue
    while True:
        item = await queue.get()
        if item is _SENTINEL:
            break
        yield item

    # 等待线程执行完毕，捕获可能的异常
    await asyncio.wrap_future(thread_future)

    # 如果线程中发生了异常，抛出到事件循环
    if _exception_holder[0] is not None:
        raise _exception_holder[0]


async def _wrap_as_sse_sync(gen):
    """Wrap a sync iterator into proper SSE frames (same semantics as async version)."""
    done_sent = False
    try:
        for chunk in gen:
            normalized = _normalize_stream_chunk(chunk)
            if not normalized:
                continue
            event = normalized.get("event", "assistant")
            data = normalized.get("data", "")
            if isinstance(data, (dict, list)):
                payload = json.dumps(data, ensure_ascii=False)
            elif data is None:
                payload = ""
            else:
                payload = str(data)

            if event == "assistant":
                payload = post_process_markdown(payload)
            elif event == "done":
                done_sent = True

            payload = payload.replace("\r\n", "\n").replace("\r", "\n")
            lines = payload.split("\n") if payload else [""]
            frame_parts = [f"event: {event}"]
            for line in lines:
                frame_parts.append(f"data: {line}")
            result = "\n".join(frame_parts) + "\n\n"
            yield result
            await asyncio.sleep(0)  # 强制让出控制权，允许事件循环处理其他任务
    except Exception as e:
        yield f"event: error\ndata: {str(e)}\n\n"
        done_sent = True
    finally:
        if not done_sent:
            yield "event: done\ndata: {}\n\n"
            
@app.post("/api/v1/chat")
async def handle_chat_request(
    request: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    module_name_value = (request.module_name or "").strip() or "知识库问答"
    if module_name_value not in ALLOWED_MODULES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="不支持的模块类型")
    session_identifier = request.session_id or str(uuid4())                  #获取会话ID，如果没有就生成一个
    snippet = request.user_query.strip() if request.user_query else ""       #获取用户问题的摘要

    convo_stmt = select(Conversation).where(
        Conversation.user_id == current_user.id,
        Conversation.session_id == session_identifier,
        Conversation.module_name == module_name_value,
    )
    conversation = db.execute(convo_stmt).scalar_one_or_none()

    if conversation is None:
        title = snippet[:40] if snippet else "新建对话"
        conversation = Conversation(
            user_id=current_user.id,
            title=title,
            session_id=session_identifier,
            module_name=module_name_value,
            created_at=datetime.utcnow(),
            updated_at=datetime.utcnow(),
        )
        db.add(conversation)
        db.commit()
        db.refresh(conversation)
    else:
        updated = False
        if snippet and conversation.title in (None, "", "新建对话"):
            conversation.title = snippet[:40]
            updated = True
        if updated:
            conversation.updated_at = datetime.utcnow()
            db.commit()
            db.refresh(conversation)

    def persist_message(role: str, content: str) -> Optional[Message]:
        text = strip_progress_lines((content or "").strip())
        if not text:
            return None
        message = Message(
            conversation_id=conversation.id,
            role=role,
            content=text,
            created_at=datetime.utcnow(),
        )
        conversation.updated_at = datetime.utcnow()
        db.add(message)
        db.commit()
        db.refresh(message)
        db.refresh(conversation)
        return message

    persist_message("user", request.user_query)

    # ⭐ 如果是报告生成，使用并发限制 + 线程池实现真并发
    if module_name_value in ["举报报告生成", "支付处投诉报告生成"]:
        async with REPORT_CONCURRENCY_LIMIT:
            active_count = 20 - REPORT_CONCURRENCY_LIMIT._value
            print(f"[并发] 报告生成开始 (当前并发数：{active_count}/20)")
            response = await dispatch_task(
                module_name=module_name_value,
                user_query=request.user_query,
                chat_history=request.chat_history,
                session_id=session_identifier,
                web_search_enabled=request.web_search_enabled,
                reranking_enabled=request.reranking_enabled,
                long_context_enabled=request.long_context_enabled,
                active_model_id=request.active_model_id,
                complaint_materials=(
                    request.complaint_materials.model_dump(exclude_none=True)
                    if request.complaint_materials
                    else None
                ),
                complaint_material_counts=(
                    request.complaint_material_counts.model_dump(exclude_none=True)
                    if request.complaint_material_counts
                    else None
                ),
                complaint_category_key=request.complaint_category_key,
                current_user_id=current_user.id,
            )
            print(f"[并发] 报告生成：dispatch_task 返回完成")
    else:
        # 知识库问答不限制并发
        response = await dispatch_task(
            module_name=module_name_value,
            user_query=request.user_query,
            chat_history=request.chat_history,
            session_id=session_identifier,
            web_search_enabled=request.web_search_enabled,
            reranking_enabled=request.reranking_enabled,
            long_context_enabled=request.long_context_enabled,
            active_model_id=request.active_model_id,
            current_user_id=current_user.id,
        )

    # ① 下游已是异步/同步生成器：直接包成 SSE
    if inspect.isasyncgen(response):
        async def capture_stream(gen):
            assistant_chunks: List[str] = []
            try:
                async for chunk in gen:
                    normalized = _normalize_stream_chunk(chunk)
                    if not normalized:
                        continue
                    if normalized["event"] == "assistant":
                        data = normalized.get("data", "")
                        if isinstance(data, str):
                            assistant_chunks.append(data)
                    yield normalized
            finally:
                final_text = strip_progress_lines("".join(assistant_chunks))
                if final_text:
                    persist_message("assistant", final_text)

        return StreamingResponse(
            _wrap_as_sse_async(capture_stream(response)),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
        )
        
    if inspect.isgenerator(response):
        # ⭐ 核心并发改造：将同步 Generator 放入线程池，转为 AsyncGenerator
        # 同步 Generator 中的 LLM 调用（report_llm.stream/invoke）会阻塞线程，
        # 但不再阻塞事件循环，其他用户的请求可以正常处理。
        async def capture_async_from_thread(sync_gen):
            assistant_chunks: List[str] = []
            try:
                async for chunk in _run_sync_gen_in_thread(sync_gen):
                    normalized = _normalize_stream_chunk(chunk)
                    if not normalized:
                        continue
                    if normalized["event"] == "assistant":
                        data = normalized.get("data", "")
                        if isinstance(data, str):
                            assistant_chunks.append(data)
                    yield normalized
            finally:
                final_text = strip_progress_lines("".join(assistant_chunks))
                if final_text:
                    persist_message("assistant", final_text)

        return StreamingResponse(
            _wrap_as_sse_async(capture_async_from_thread(response)),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
        )

    # ② 文本或其它类型：统一包装为“单段异步流”，再走 SSE
    assistant_payload: Optional[str] = None
    meta_payload: Optional[Dict[str, Any]] = None
    if isinstance(response, tuple) and len(response) in (2, 3) and isinstance(response[0], str):
        text = response[0]
        path = response[1]
        if len(response) == 3 and isinstance(response[2], (dict, list)):
            meta_payload = response[2]  # type: ignore[assignment]
        assistant_payload = strip_progress_lines(text)
        async def _single_response():
            yield {"event": "assistant", "data": assistant_payload}
            if meta_payload is not None:
                yield {"event": "done", "data": meta_payload}
        wrapped = _single_response()
    elif isinstance(response, str):
        assistant_payload = strip_progress_lines(response)
        async def _single_text():
            yield {"event": "assistant", "data": assistant_payload}
        wrapped = _single_text()
    else:
        assistant_payload = strip_progress_lines(str(response))
        async def _single_fallback():
            yield {"event": "assistant", "data": assistant_payload}
        wrapped = _single_fallback()

    persist_message("assistant", assistant_payload)

    return StreamingResponse(
        _wrap_as_sse_async(wrapped),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
    )


# 健康检查端点 - 用于部署平台监控
@app.get("/health")
async def health_check():
    """
    健康检查端点，返回应用健康状态
    部署平台会定期调用此端点来确认应用是否正常运行
    """
    return {
        "status": "healthy",
        "service": "zhixi-ai",
        "version": "1.0.0",
        "timestamp": datetime.utcnow().isoformat()
    }


# 就绪检查端点 - 用于确认应用是否准备好接收流量
@app.get("/ready")
async def readiness_check():
    """
    就绪检查端点，返回应用就绪状态
    确认应用已完全初始化并准备好处理请求
    """
    # 这里可以添加数据库连接检查、外部服务检查等
    return {
        "status": "ready",
        "service": "zhixi-ai",
        "version": "1.0.0",
        "timestamp": datetime.utcnow().isoformat()
    }


@app.post("/api/v1/upload")
async def upload_file(file: UploadFile = File(...)):
    try:
        temp_path = await save_to_temp(file, "temp_uploaded_contracts")
        return {"file_path": temp_path, "filename": file.filename}
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="文件上传失败，请稍后重试。") from exc

# 投诉举报报告下载端点 - 用于正确设置响应头
@app.get("/api/downloads-complaints/{filename}")
async def download_complaint_report(filename: str):
    """
    下载投诉举报报告，正确设置Content-Disposition头，确保浏览器下载文件
    """
    import os
    from fastapi.responses import FileResponse

    # 使用绝对路径，避免工作目录问题
    script_dir = os.path.dirname(os.path.abspath(__file__))
    file_path = os.path.join(script_dir, "temp_complaint_reports", filename)

    # 调试日志


    # 验证文件是否存在
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail=f"文件不存在或已过期。请求的路径: {file_path}")

    # 验证文件扩展名，只允许下载.docx文件
    if not filename.lower().endswith('.docx'):
        raise HTTPException(status_code=400, detail="不允许的文件类型")

    # 设置正确的响应头，强制浏览器下载
    return FileResponse(
        path=file_path,
        filename=filename,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={
            "Content-Disposition": f"attachment; filename={filename}",
            "Cache-Control": "no-cache"
        }
    )

# --- 配置静态文件目录，用于投诉举报报告下载 ---
# 更新输出目录列表，包括两个报告类型目录
script_dir = os.path.dirname(os.path.abspath(__file__))
output_dirs = [
    os.path.join(script_dir, "temp_complaint_reports"),
    os.path.join(script_dir, "temp_pay_complaint_reports")
]
for directory in output_dirs:
    if not os.path.exists(directory):
        os.makedirs(directory, exist_ok=True)

# 替换原 async def → 改为 sync def
@app.get("/api/downloads-pay-complaints/{filename}")
async def download_pay_complaint_report(filename: str):
    """
    下载支付处投诉报告
    """
    import os
    from fastapi.responses import FileResponse
    from fastapi import HTTPException

    # 获取脚本目录
    script_dir = os.path.dirname(os.path.abspath(__file__))
    file_path = os.path.join(script_dir, "temp_pay_complaint_reports", filename)

    # 调试日志



    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail=f"文件不存在或已过期。请求的路径: {file_path}")

    if not filename.lower().endswith('.docx'):
        raise HTTPException(status_code=400, detail="不允许的文件类型")

    return FileResponse(
        path=file_path,
        filename=filename,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{filename}",
            "Cache-Control": "no-cache"
        }
    )

# 确保投诉举报报告下载目录的静态文件服务始终可用
# 即使目录不存在也挂载服务，Word文档生成器会在运行时创建目录
app.mount("/downloads-complaints", StaticFiles(directory=os.path.join(script_dir, "temp_complaint_reports")), name="downloads-complaints")
app.mount("/downloads-pay-complaints", StaticFiles(directory=os.path.join(script_dir, "temp_pay_complaint_reports")), name="downloads-pay-complaints")
# Rule.md要求：静态资源文件统一放在static目录下
# 挂载前端静态资源（从frontend/build改为static）
if os.path.exists(os.path.join(script_dir, "static")):
    app.mount("/", StaticFiles(directory=os.path.join(script_dir, "static"), html=True), name="static")


# 添加支付投诉报告下载端点


# 测试路由 - 确认API路由是否被正确注册
@app.get("/api/test-pay-download")
async def test_pay_download():
    """
    测试支付处投诉下载路由是否被注册
    """
    return {"status": "success", "message": "支付处投诉下载路由已注册"}




# 保留：极简流式测试端点（已按 SSE 帧输出）
@app.get("/api/v1/test-stream")
async def test_stream():
    """一个极简的流式响应测试端点。它会每秒发送一个数字，持续5秒。"""
    async def number_generator():
        for i in range(1, 6):
            yield f"data: 数字 {i}\n\n"
            print(f"后台已发送: 数字 {i}")
            await asyncio.sleep(1)  # 等待 1 秒

    return StreamingResponse(number_generator(), media_type="text/event-stream")


if __name__ == "__main__":
    try:
        port = int(backend_port)
    except ValueError as exc:
        raise RuntimeError("BACKEND_PORT must be an integer.") from exc

    host = os.getenv("BACKEND_HOST", "0.0.0.0")
    reload_enabled = os.getenv("BACKEND_RELOAD", "false").lower() == "true"

    uvicorn.run(app, host=host, port=port, reload=reload_enabled)
