#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
查看 parent_docs.pkl 文件内容
"""

import pickle
import sys
import io

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

def main():
    pkl_path = '../chroma_db_parent_child/parent_docs.pkl'

    print("="*100)
    print("parent_docs.pkl 文件内容查看器")
    print("="*100)

    # 加载文件
    print("\n正在加载文件...")
    with open(pkl_path, 'rb') as f:
        docs = pickle.load(f)

    print(f"✓ 加载完成")
    print(f"\n文件信息:")
    print(f"  - 文档总数: {len(docs)}")
    print(f"  - 数据类型: {type(docs)}")

    if not docs:
        print("\n文件为空")
        return

    # 显示第一个文档的结构
    print(f"\n单个文档结构:")
    doc = docs[0]
    print(f"  - 文档类型: {type(doc)}")

    if hasattr(doc, 'page_content'):
        print(f"  - page_content (文本内容): {len(doc.page_content)} 字符")

    if hasattr(doc, 'metadata'):
        print(f"  - metadata (元数据): {len(doc.metadata)} 个字段")
        print(f"\n  元数据字段:")
        for key in doc.metadata.keys():
            print(f"    * {key}")

    # 统计文档类型
    print(f"\n文档类型统计:")
    doc_types = {}
    for doc in docs:
        if hasattr(doc, 'metadata') and 'document_type' in doc.metadata:
            dt = doc.metadata['document_type']
            doc_types[dt] = doc_types.get(dt, 0) + 1

    for dt, count in sorted(doc_types.items(), key=lambda x: x[1], reverse=True):
        print(f"  - {dt}: {count} 个")

    # 交互式查看
    print(f"\n" + "="*100)
    print("交互式查看")
    print("="*100)
    print("\n命令:")
    print("  show <编号>        - 查看指定编号的文档 (例: show 0)")
    print("  search <关键词>    - 搜索包含关键词的文档 (例: search 财付通)")
    print("  list <起始> <数量> - 列出文档列表 (例: list 0 10)")
    print("  export <文件名>    - 导出所有文档到文本文件")
    print("  quit               - 退出")
    print()

    while True:
        try:
            cmd = input("请输入命令: ").strip()

            if not cmd:
                continue

            parts = cmd.split()
            command = parts[0].lower()

            if command == 'quit' or command == 'exit':
                break

            elif command == 'show' and len(parts) >= 2:
                try:
                    idx = int(parts[1])
                    if 0 <= idx < len(docs):
                        doc = docs[idx]
                        print(f"\n{'='*100}")
                        print(f"文档 #{idx}")
                        print(f"{'='*100}")

                        if hasattr(doc, 'metadata'):
                            print(f"\n元数据:")
                            for key, value in doc.metadata.items():
                                print(f"  {key}: {value}")

                        if hasattr(doc, 'page_content'):
                            print(f"\n内容 ({len(doc.page_content)} 字符):")
                            print("-"*100)
                            print(doc.page_content)
                            print("-"*100)
                    else:
                        print(f"错误: 编号超出范围 (0-{len(docs)-1})")
                except ValueError:
                    print("错误: 编号必须是数字")

            elif command == 'search' and len(parts) >= 2:
                keyword = ' '.join(parts[1:])
                print(f"\n搜索关键词: {keyword}")

                results = []
                for i, doc in enumerate(docs):
                    if hasattr(doc, 'page_content') and keyword in doc.page_content:
                        results.append(i)
                        if len(results) >= 20:  # 最多显示20个
                            break

                print(f"找到 {len(results)} 个结果:")
                for i in results:
                    doc = docs[i]
                    filename = doc.metadata.get('source_filename', 'N/A') if hasattr(doc, 'metadata') else 'N/A'
                    preview = doc.page_content[:100] + '...' if hasattr(doc, 'page_content') else ''
                    print(f"\n  #{i} - {filename}")
                    print(f"  {preview}")

            elif command == 'list' and len(parts) >= 3:
                try:
                    start = int(parts[1])
                    count = int(parts[2])

                    print(f"\n文档列表 ({start} - {start+count-1}):")
                    for i in range(start, min(start+count, len(docs))):
                        doc = docs[i]
                        filename = doc.metadata.get('source_filename', 'N/A') if hasattr(doc, 'metadata') else 'N/A'
                        doc_type = doc.metadata.get('document_type', 'N/A') if hasattr(doc, 'metadata') else 'N/A'
                        length = len(doc.page_content) if hasattr(doc, 'page_content') else 0
                        print(f"  #{i} - {filename} ({doc_type}, {length} 字符)")
                except ValueError:
                    print("错误: 参数必须是数字")

            elif command == 'export' and len(parts) >= 2:
                output_file = parts[1]
                print(f"\n正在导出到 {output_file}...")

                with open(output_file, 'w', encoding='utf-8') as f:
                    for i, doc in enumerate(docs):
                        f.write(f"\n{'='*100}\n")
                        f.write(f"文档 #{i}\n")
                        f.write(f"{'='*100}\n\n")

                        if hasattr(doc, 'metadata'):
                            f.write("元数据:\n")
                            for key, value in doc.metadata.items():
                                f.write(f"  {key}: {value}\n")
                            f.write("\n")

                        if hasattr(doc, 'page_content'):
                            f.write("内容:\n")
                            f.write("-"*100 + "\n")
                            f.write(doc.page_content)
                            f.write("\n" + "-"*100 + "\n")

                print(f"✓ 导出完成: {len(docs)} 个文档")

            else:
                print("无效命令或参数不足")

        except KeyboardInterrupt:
            print("\n\n程序被中断")
            break
        except Exception as e:
            print(f"错误: {e}")

    print("\n再见!")

if __name__ == '__main__':
    main()
