# verify_chunks.py (V2.0 - 增强版)
import pickle
import os
import argparse # 引入参数解析库

# --- 配置 ---
VECTORSTORE_PERSIST_DIRECTORY = "chroma_db_parent_child"
PARENT_DOCS_PATH = os.path.join(VECTORSTORE_PERSIST_DIRECTORY, "parent_docs.pkl")
CHILD_DOCS_PATH = os.path.join(VECTORSTORE_PERSIST_DIRECTORY, "child_docs.pkl")

# --- 函数定义 ---
def print_separator(char="=", length=80):
    print(char * length)

def check_files_exist():
    if not os.path.exists(PARENT_DOCS_PATH) or not os.path.exists(CHILD_DOCS_PATH):
        print(f"❌ 错误: 找不到产物文件。请先运行 'build_knowledge_base.py'。")
        return False
    return True

def display_document_chunks(target_filename, parent_docs, child_docs_map):
    """
    一个专门的函数，用于显示特定文件的父子文档结构。
    """
    found_match = False
    parent_count = 0

    for i, parent in enumerate(parent_docs):
        source_file = parent.metadata.get("source_filename", "未知文件")

        # 【核心逻辑】如果指定了目标文件名，并且当前文档的来源不匹配，则跳过
        if target_filename and source_file != target_filename:
            continue
        
        found_match = True
        parent_count += 1
        parent_id = parent.metadata.get("doc_id")

        print(f"\n📄 父文档 #{parent_count} | 来源: {source_file}")
        print(f"   Parent ID: {parent_id}")
        print_separator('-')
        print(f"   父文档内容预览:\n---\n{parent.page_content[:400]}...\n---")

        children_of_parent = child_docs_map.get(parent_id, [])
        print(f"\n   关联了 {len(children_of_parent)} 个子文档:")

        for j, child in enumerate(children_of_parent):
            print(f"\n     👉 子文档 #{j+1}")
            print(f"        子文档内容预览: \"{child.page_content[:200].replace(chr(10), ' ')}...\"")
        
        print_separator('=')

    return found_match


def main():
    """
    主函数，用于加载并打印父子文档的结构。
    现在可以接受一个可选的文件名参数，用于精确查找。
    """
    # issue. 设置命令行参数解析
    parser = argparse.ArgumentParser(description="验证 build_knowledge_base.py 的切分效果。")
    parser.add_argument("filename", nargs='?', default=None, help="（可选）要专门检查的源文件名。")
    args = parser.parse_args()

    if not check_files_exist():
        return

    print("✅ 找到产物文件，开始加载...")
    try:
        with open(PARENT_DOCS_PATH, "rb") as f: parent_docs = pickle.load(f)
        with open(CHILD_DOCS_PATH, "rb") as f: child_docs = pickle.load(f)
    except Exception as e:
        print(f"❌ 加载 .pkl 文件时出错: {e}"); return

    print(f"✅ 加载成功！共找到 {len(parent_docs)} 个父文档和 {len(child_docs)} 个子文档。")
    print_separator()

    # 创建 parent_id -> children 的映射
    parent_id_to_children = {}
    for child in child_docs:
        pid = child.metadata.get("parent_id")
        if pid not in parent_id_to_children: parent_id_to_children[pid] = []
        parent_id_to_children[pid].append(child)

    # 2. 根据是否有文件名参数，决定执行哪种显示逻辑
    if args.filename:
        print(f"🎯 开始定点查找来源为 '{args.filename}' 的文档...")
        found = display_document_chunks(args.filename, parent_docs, parent_id_to_children)
        if not found:
            print(f"\n⚠️ 未在产物中找到任何来源为 '{args.filename}' 的文档。请检查文件名是否正确。")
    else:
        print("🤔 未指定目标文件名，将随机抽样显示开头的几个文档...")
        display_document_chunks(None, parent_docs[:5], parent_id_to_children) # 默认显示前5个父文档
        print("\n💡 提示: 您可以运行 'python verify_chunks.py \"文件名.pdf\"' 来检查特定文件。")


if __name__ == "__main__":
    main()