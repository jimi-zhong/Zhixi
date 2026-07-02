# Repository Guidelines

## Project Structure & Module Organization
- `main_api.py` boots the FastAPI service; runtime state lives in `temp_uploaded_contracts/`, `temp_reviewed_contracts/`, and `temp_comparison_outputs/`.
- Multi-agent routing lives in `modules/agent_executor.py`, which delegates to LangGraph workflows under `modules/workflows/` for contract review, knowledge QA, legal assessment, and document comparison.
- Shared prompts, document parsers, embedding utilities, and type definitions reside in `common/`; prefer extending these helpers over duplicating logic inside workflows.
- The React/Vite frontend sits in `frontend/` (key entry: `src/components/ChatInterface.tsx`). Static fixtures and sample data live under `data/` and `db/`.

## Environment Setup
```bash
# Copy environment template and configure API keys
cp .env.example .env
# Populate DASHSCOPE_API_KEY, INTERNAL_API_KEY, TOKENIZERS_PARALLELISM=false, etc.

# Python virtual environment
python -m venv .venv
source .venv/bin/activate  # Linux/Mac
pip install -r requirements.txt
```

## Development Commands

### Backend Development
```bash
# Start backend with hot reload
uvicorn main_api:app --reload --host 0.0.0.0 --port 8503

# Initialize and verify knowledge base assets
python build_knowledge_base.py
python verify_chunks.py
python vectorize_knowledge_base.py
```

### Frontend Development
```bash
# Install dependencies and start dev server
cd frontend
npm install
npm run dev

# Build for production
npm run build
```

### Quick Commands Reference
```bash
# Backend setup and hot reload
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn main_api:app --reload

# Frontend install and dev server
npm --prefix frontend install
npm --prefix frontend run dev

# Production bundle check
npm --prefix frontend run build

# Rebuild contract vector store (optional preview flag if added later)
python build_knowledge_base.py
```

## Coding Style & Naming Conventions
- Python: follow PEP 8 with 4-space indentation, descriptive `snake_case` for functions, and `PascalCase` for Pydantic models. Keep business prompts as constants inside `common/prompts.py`.
- Frontend: TypeScript/JSX files use `camelCase` for functions, `PascalCase` for React components, and colocate component styles. Maintain explicit prop typing.
- Prefer explicit type hints and docstrings for workflow nodes; log messages should stay bilingual (zh/EN) when user-facing, otherwise concise English.

## Architecture Overview

### Core System Design
- **FastAPI backend** (`main_api.py`): central API server handling chat requests, uploads, and SSE streaming.
- **Multi-agent dispatcher** (`modules/agent_executor.py`): routes incoming jobs to specialized workflows.
- **Workflow modules** (`modules/workflows/`): 当前仅保留知识库问答与投诉举报处理。
- **RAG components** (`common/components.py`): shared retrieval, embedding, reranking, and model helpers.
- **React frontend** (`frontend/`): Vite + Radix UI + TailwindCSS interface.

### Module Routing Logic
`dispatch_task()` routes by `module_name`:
- `"知识库问答"` → `knowledge_base_workflow.py`
- `"投诉举报处理"` → `complaint_report_workflow.py`

### Key Components
- **Vector database & retrieval**: Chroma DB stored in `chroma_db_parent_child/`, hybrid search (parent-child vectors + BM25), internal API reranker, parent-child chunking for context preservation.
- **LLM integration**: `build_chat_model()` provides unified model access with friendly-name mapping via `_MODEL_NAME_MAP`, supports streaming outputs in all workflows.
- **File processing pipeline**: Extension/MIME/size/macro validation, loader selection per file type (UnstructuredWordDocumentLoader, PyPDFLoader, etc.), handles legacy `.doc` alongside modern formats.

## Important Implementation Details
- Async FastAPI endpoints coordinate async/sync workflow components; streaming responses rely on async or sync generators depending on underlying LangChain primitives.
- SQLAlchemy 2.0 models: `User → Conversation → Message` relationships manage chat history using `session_id` for continuity.
- Environment-driven configuration: API keys, CORS origins, database DSN, and caching toggles all come from `.env`.
- Component caching leverages threading locks for model/retriever reuse without race conditions.
*** 已移除合同审核 / 法律评估 / 文档对比 / 深度研究相关说明，仅需关注知识库问答与投诉举报处理。 ***

## Testing & Quality Assurance
- Formal automated tests are limited; run targeted `pytest` suites you create under `tests/` and include sample contracts from `data/` for regression checks.
- Before submitting changes, run `npm --prefix frontend run build` plus manual `/api/v1/chat` payload checks.
- Validate knowledge base integrity with `python verify_chunks.py`; rebuild embeddings with `python build_knowledge_base.py` or `python vectorize_knowledge_base.py` when retrieval logic changes. Consider adding a `--preview` flag if you need partial rebuilds.
- Lightweight sanity check: `python -c "import main_api"` to surface import errors early.

## Commit & Pull Request Guidelines
- Use concise, imperative commit subjects (~50 chars). Existing history mixes Chinese summaries and `feat:` prefixes; either style is acceptable (e.g., `feat: 优化合同拆解节点`).
- Group related backend and frontend changes into separate commits where practical. Avoid committing generated artifacts under `temp_*`.
- PR descriptions should cover user-facing changes, validation steps (commands run, sample payloads, UI screenshots), and reference any tracked issues or TODOs. Call out caching or schema changes explicitly so reviewers can rehearse them.

## Security & Compliance Notes
- Never upload raw contracts to version control; rely on the git-ignored temp directories for manual testing, and scrub secrets from logs.
- File uploads enforce extension whitelist (`.docx`, `.pdf`, `.txt`), MIME checks, size limits (~8 MB), and macro detection before processing. Filenames are UUID-based to avoid collisions.
- API security depends on environment variables (LLM credentials, reranker keys, database DSN). Ensure secrets stay in `.env`, not code.
- CORS settings live in `main_api.py`; adjust allowed origins when changing frontend ports or domains.

## Performance & Resource Management
- Model and retriever instances are cached per model ID for reuse; large documents are processed via parent/child chunking to balance memory use.
- HTTP and database clients rely on connection pooling; async operations minimize blocking I/O.
- Monitor cache usage for thread safety; locks in component caches prevent race conditions.

## Common Debugging Checklist
- **Knowledge base empty?** Confirm `chroma_db_parent_child/` contents, rerun `python build_knowledge_base.py`, and verify embedding credentials in `.env`.
- **Model failures?** Recheck `INTERNAL_API_BASE_URL`, `INTERNAL_API_KEY`, and `_MODEL_NAME_MAP` entries; try a direct API ping if failures persist.
- **Frontend ↔ backend issues?** Validate CORS config, ensure backend host/port match `.env`, and confirm the FastAPI server is live.
- **Retrieval latency spikes?** Inspect hybrid search parameters, consider reranker configuration, and rebuild embeddings if source content changed.

## Additional Operational Notes
- Keep bilingual (zh/EN) user-facing logs while internal diagnostics stay concise in English.
- When modifying retrieval or embedding pipelines, document expected latency impacts and refresh steps in PR notes.
- 前端 `SummaryMetrics` 组件只会渲染高/中/低三类风险色块，且使用后端提供的统计保持左右两张饼图对齐；不要向元数据写入其它等级标签或重复累计同一批数字，否则百分比会失真。
