#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
查看 chroma.sqlite3 文件内容
"""

import sqlite3
import sys
import io

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

def main():
    db_path = '../chroma_db_parent_child/chroma.sqlite3'

    print("="*100)
    print("chroma.sqlite3 文件内容查看器")
    print("="*100)

    # 连接数据库
    print("\n正在连接数据库...")
    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()
    print("✓ 连接成功")

    # 获取所有表
    cursor.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
    tables = [row[0] for row in cursor.fetchall()]

    print(f"\n数据库信息:")
    print(f"  - 表数量: {len(tables)}")

    # 显示主要表的记录数
    print(f"\n主要数据表:")
    important_tables = ['embeddings', 'embedding_metadata', 'embedding_fulltext_search',
                       'collections', 'segments', 'tenants', 'databases']

    for table in important_tables:
        if table in tables:
            cursor.execute(f"SELECT COUNT(*) FROM {table}")
            count = cursor.fetchone()[0]
            print(f"  - {table}: {count:,} 条记录")

    # 交互式查看
    print(f"\n" + "="*100)
    print("交互式查看")
    print("="*100)
    print("\n命令:")
    print("  tables                    - 列出所有表")
    print("  schema <表名>             - 查看表结构 (例: schema embeddings)")
    print("  count <表名>              - 查看表记录数 (例: count embeddings)")
    print("  query <SQL>               - 执行SQL查询 (例: query SELECT * FROM collections LIMIT 5)")
    print("  search <关键词>           - 在全文搜索表中搜索关键词")
    print("  law <法律名称> <条文号>   - 搜索特定法律条文 (例: law 反洗钱法 12)")
    print("  export <表名> <文件名>    - 导出表数据到文本文件")
    print("  quit                      - 退出")
    print()

    while True:
        try:
            cmd = input("请输入命令: ").strip()

            if not cmd:
                continue

            parts = cmd.split(maxsplit=1)
            command = parts[0].lower()

            if command == 'quit' or command == 'exit':
                break

            elif command == 'tables':
                print(f"\n所有表 ({len(tables)} 个):")
                for i, table in enumerate(tables, 1):
                    cursor.execute(f"SELECT COUNT(*) FROM {table}")
                    count = cursor.fetchone()[0]
                    print(f"  {i}. {table} ({count:,} 条记录)")

            elif command == 'schema' and len(parts) >= 2:
                table_name = parts[1].strip()
                if table_name in tables:
                    cursor.execute(f"PRAGMA table_info({table_name})")
                    columns = cursor.fetchall()

                    print(f"\n表 '{table_name}' 的结构:")
                    print(f"  {'列名':<30} {'类型':<20} {'非空':<10} {'默认值'}")
                    print("  " + "-"*80)
                    for col in columns:
                        col_name = col[1]
                        col_type = col[2]
                        not_null = "是" if col[3] else "否"
                        default = col[4] if col[4] else ""
                        print(f"  {col_name:<30} {col_type:<20} {not_null:<10} {default}")
                else:
                    print(f"错误: 表 '{table_name}' 不存在")

            elif command == 'count' and len(parts) >= 2:
                table_name = parts[1].strip()
                if table_name in tables:
                    cursor.execute(f"SELECT COUNT(*) FROM {table_name}")
                    count = cursor.fetchone()[0]
                    print(f"\n表 '{table_name}' 有 {count:,} 条记录")
                else:
                    print(f"错误: 表 '{table_name}' 不存在")

            elif command == 'query' and len(parts) >= 2:
                sql = parts[1].strip()
                try:
                    cursor.execute(sql)
                    results = cursor.fetchall()

                    if results:
                        # 获取列名
                        col_names = [desc[0] for desc in cursor.description]
                        print(f"\n查询结果 ({len(results)} 条):")
                        print("  " + " | ".join(col_names))
                        print("  " + "-"*100)

                        for row in results[:50]:  # 最多显示50条
                            row_str = []
                            for val in row:
                                if isinstance(val, str) and len(val) > 50:
                                    row_str.append(val[:50] + "...")
                                else:
                                    row_str.append(str(val))
                            print("  " + " | ".join(row_str))

                        if len(results) > 50:
                            print(f"\n  ... 还有 {len(results)-50} 条记录未显示")
                    else:
                        print("\n查询结果为空")
                except Exception as e:
                    print(f"SQL 错误: {e}")

            elif command == 'search' and len(parts) >= 2:
                keyword = parts[1].strip()
                print(f"\n在全文搜索表中搜索: {keyword}")

                sql = "SELECT string_value FROM embedding_fulltext_search WHERE string_value LIKE ? LIMIT 20"
                cursor.execute(sql, (f'%{keyword}%',))
                results = cursor.fetchall()

                print(f"找到 {len(results)} 个结果:")
                for i, row in enumerate(results, 1):
                    content = row[0]
                    # 找到关键词位置并显示上下文
                    pos = content.lower().find(keyword.lower())
                    if pos != -1:
                        start = max(0, pos - 100)
                        end = min(len(content), pos + len(keyword) + 200)
                        context = content[start:end]
                        print(f"\n  结果 {i}:")
                        print(f"  ...{context}...")
                    else:
                        print(f"\n  结果 {i}:")
                        print(f"  {content[:300]}...")

            elif command == 'law' and len(parts) >= 2:
                args = parts[1].strip().split()
                if len(args) >= 2:
                    law_name = args[0]
                    article = args[1]

                    print(f"\n搜索: 《{law_name}》第{article}条")

                    # 尝试多种搜索模式
                    patterns = [
                        f'%{law_name}%第{article}条%',
                        f'%{law_name}%第 {article} 条%',
                    ]

                    # 数字转中文
                    num_to_chinese = {
                        '12': '十二', '23': '二十三', '27': '二十七', '36': '三十六',
                        '15': '十五', '20': '二十', '6': '六', '11': '十一',
                        '14': '十四', '17': '十七', '19': '十九'
                    }
                    if article in num_to_chinese:
                        patterns.append(f'%{law_name}%第{num_to_chinese[article]}条%')

                    all_results = []
                    for pattern in patterns:
                        cursor.execute("SELECT string_value FROM embedding_fulltext_search WHERE string_value LIKE ?", (pattern,))
                        results = cursor.fetchall()
                        all_results.extend(results)

                    # 去重
                    unique_results = list(set(all_results))

                    print(f"找到 {len(unique_results)} 个结果:")
                    for i, row in enumerate(unique_results[:10], 1):
                        content = row[0]
                        # 找到条文位置
                        pos = content.find(f'第{article}条')
                        if pos == -1 and article in num_to_chinese:
                            pos = content.find(f'第{num_to_chinese[article]}条')

                        if pos != -1:
                            start = max(0, pos - 150)
                            end = min(len(content), pos + 400)
                            context = content[start:end]
                            print(f"\n  结果 {i}:")
                            print(f"  {context}")
                        else:
                            print(f"\n  结果 {i}:")
                            print(f"  {content[:400]}...")
                else:
                    print("用法: law <法律名称> <条文号>")

            elif command == 'export' and len(parts) >= 2:
                args = parts[1].strip().split(maxsplit=1)
                if len(args) >= 2:
                    table_name = args[0]
                    output_file = args[1]

                    if table_name in tables:
                        print(f"\n正在导出表 '{table_name}' 到 {output_file}...")

                        cursor.execute(f"SELECT * FROM {table_name}")
                        results = cursor.fetchall()
                        col_names = [desc[0] for desc in cursor.description]

                        with open(output_file, 'w', encoding='utf-8') as f:
                            # 写入表头
                            f.write(" | ".join(col_names) + "\n")
                            f.write("-"*100 + "\n")

                            # 写入数据
                            for row in results:
                                row_str = [str(val) if val is not None else "" for val in row]
                                f.write(" | ".join(row_str) + "\n")

                        print(f"✓ 导出完成: {len(results)} 条记录")
                    else:
                        print(f"错误: 表 '{table_name}' 不存在")
                else:
                    print("用法: export <表名> <文件名>")

            else:
                print("无效命令或参数不足")

        except KeyboardInterrupt:
            print("\n\n程序被中断")
            break
        except Exception as e:
            print(f"错误: {e}")
            import traceback
            traceback.print_exc()

    conn.close()
    print("\n再见!")

if __name__ == '__main__':
    main()
