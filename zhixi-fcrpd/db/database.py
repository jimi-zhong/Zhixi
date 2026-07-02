import os
from pathlib import Path
from typing import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker, Session
from sqlalchemy.engine import Engine


# Rule.md 要求：数据库文件存储在 /data/storage 目录下
# 使用/data/storage 目录，该目录会在运行时动态挂载
DEFAULT_SQLITE_PATH = Path(os.getenv("DB_SQLITE_PATH", "/data/storage/project.db"))
if DEFAULT_SQLITE_PATH.suffix != ".db":
    # fallback to predictable sqlite file if a directory is provided
    DEFAULT_SQLITE_PATH = DEFAULT_SQLITE_PATH / "project.db"

# Rule.md 要求：运行时检查/创建/data/storage 目录
# /data/storage 目录会在运行时动态挂载，禁止在构建阶段写入
# 应用代码应在运行时检查目录是否存在，如不存在则创建（挂载后目录通常已存在）
if not os.path.exists("/data/storage"):
    os.makedirs("/data/storage", exist_ok=True)

DEFAULT_SQLITE_PATH.parent.mkdir(parents=True, exist_ok=True)

DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    DATABASE_URL = f"sqlite:///{DEFAULT_SQLITE_PATH.resolve()}"

# SQLite 特殊配置
if DATABASE_URL.startswith("sqlite"):
    connect_args = {
        "check_same_thread": False,
        "timeout": 30.0,  # 增加超时到 30 秒
    }

    # 创建引擎
    engine = create_engine(
        DATABASE_URL,
        connect_args=connect_args,
        pool_size=10,  # 连接池大小（支持高并发报告生成）
        max_overflow=20,  # 最大溢出连接数
        pool_pre_ping=True,  # 连接前检查
        future=True
    )

    # 添加 SQLite 优化配置
    @event.listens_for(engine, "connect")
    def set_sqlite_pragma(dbapi_conn, connection_record):
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA journal_mode=WAL")  # 启用 WAL 模式（允许读写并发）
        cursor.execute("PRAGMA synchronous=NORMAL")  # 降低同步级别（提升性能）
        cursor.execute("PRAGMA busy_timeout=30000")  # 30 秒超时
        cursor.execute("PRAGMA cache_size=-64000")  # 64MB 缓存
        cursor.execute("PRAGMA foreign_keys = ON")  # 启用外键约束
        cursor.close()
else:
    connect_args = {}
    engine = create_engine(
        DATABASE_URL,
        connect_args=connect_args,
        pool_size=10,
        max_overflow=20,
        pool_pre_ping=True,
        future=True
    )

SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
Base = declarative_base()


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
