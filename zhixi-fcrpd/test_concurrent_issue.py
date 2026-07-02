"""
并发问题测试脚本

用途：复现"一人生成报告，另一人打开项目会进入死机状态"的问题

使用方法：
1. 确保后端服务已启动（python main_api.py）
2. 运行此脚本：python test_concurrent_issue.py
3. 观察输出，查看是否出现死机、超时、阻塞等问题

测试场景：
- 场景1：两个用户同时打开项目（初始化组件）
- 场景2：一个用户生成报告，另一个用户打开项目
- 场景3：两个用户同时生成报告
"""

import requests
import threading
import time
from datetime import datetime
import json

# 配置
BASE_URL = "http://localhost:8503"
TIMEOUT = 120  # 超时时间（秒）

# 颜色输出
class Colors:
    HEADER = '\033[95m'
    OKBLUE = '\033[94m'
    OKCYAN = '\033[96m'
    OKGREEN = '\033[92m'
    WARNING = '\033[93m'
    FAIL = '\033[91m'
    ENDC = '\033[0m'
    BOLD = '\033[1m'

def log(message, color=Colors.OKBLUE):
    """带颜色的日志输出"""
    timestamp = datetime.now().strftime("%H:%M:%S.%f")[:-3]
    print(f"{color}[{timestamp}] {message}{Colors.ENDC}")

def simulate_user_open_project(user_id, delay=0):
    """
    模拟用户打开项目（知识库问答）

    这个操作会触发：
    1. 加载核心组件（get_core_components）
    2. 初始化向量库（ChromaDB）
    3. 加载 Embedding 模型
    4. 加载 LLM 模型

    预期耗时：30-60 秒（首次加载）
    """
    if delay > 0:
        time.sleep(delay)

    log(f"👤 用户{user_id} 开始打开项目...", Colors.OKCYAN)
    start_time = time.time()

    try:
        response = requests.post(
            f"{BASE_URL}/api/v1/chat",
            headers={
                "Content-Type": "application/json",
                "Staffname": f"testuser{user_id}"  # 改成英文，避免编码问题
            },
            json={
                "module_name": "知识库问答",
                "user_query": "你好",
                "chat_history": [],
                "session_id": f"test_session_{user_id}_{int(time.time())}",
                "web_search_enabled": False,
                "reranking_enabled": True,
                "long_context_enabled": False,
                "active_model_id": "qwen3.5-397b-a17b"
            },
            timeout=TIMEOUT,
            stream=True  # 使用流式接收
        )

        elapsed = time.time() - start_time

        if response.status_code == 200:
            # 读取流式响应
            content = ""
            for line in response.iter_lines():
                if line:
                    content += line.decode('utf-8') + "\n"

            log(f"✅ 用户{user_id} 打开项目成功 (耗时: {elapsed:.2f}秒)", Colors.OKGREEN)
            return True
        else:
            log(f"❌ 用户{user_id} 打开项目失败: HTTP {response.status_code} (耗时: {elapsed:.2f}秒)", Colors.FAIL)
            return False

    except requests.exceptions.Timeout:
        elapsed = time.time() - start_time
        log(f"⏱️ 用户{user_id} 打开项目超时 (耗时: {elapsed:.2f}秒)", Colors.WARNING)
        return False
    except Exception as e:
        elapsed = time.time() - start_time
        log(f"💥 用户{user_id} 打开项目异常: {str(e)} (耗时: {elapsed:.2f}秒)", Colors.FAIL)
        return False

def simulate_user_generate_report(user_id, delay=0):
    """
    模拟用户生成报告

    这个操作会触发：
    1. 加载核心组件（get_core_components）
    2. 加载投诉材料
    3. 调用 AI 模型进行摘要（多次）
    4. 调用 AI 模型生成报告
    5. 生成 Word 文档
    6. 频繁的数据库写操作（保存对话、消息）

    预期耗时：2-5 分钟
    """
    if delay > 0:
        time.sleep(delay)

    log(f"📊 用户{user_id} 开始生成报告...", Colors.OKCYAN)
    start_time = time.time()

    try:
        response = requests.post(
            f"{BASE_URL}/api/v1/chat",
            headers={
                "Content-Type": "application/json",
                "Staffname": f"testuser{user_id}"  # 改成英文，避免编码问题
            },
            json={
                "module_name": "举报报告生成",
                "user_query": "请生成举报报告",
                "chat_history": [],
                "session_id": f"report_session_{user_id}_{int(time.time())}",
                "active_model_id": "qwen3.5-397b-a17b",
                "complaint_materials": {
                    "issue": [
                        {
                            "filename": "test_issue.txt",
                            "content": "这是一个测试投诉材料。" * 5000  # 重复5000次，模拟真实大材料
                        }
                    ],
                    "account": [
                        {
                            "filename": "account_info.txt",
                            "content": "账户信息测试数据。" * 2000
                        }
                    ],
                    "communication": [
                        {
                            "filename": "communication.txt",
                            "content": "沟通记录测试数据。" * 3000
                        }
                    ],
                    "others": []
                },
                "complaint_material_counts": {
                    "issue": 1,
                    "account": 1,
                    "communication": 1,
                    "others": 0
                },
                "complaint_category_key": "default"
            },
            timeout=TIMEOUT * 3,  # 报告生成需要更长时间
            stream=True
        )

        elapsed = time.time() - start_time

        if response.status_code == 200:
            # 读取流式响应
            content = ""
            for line in response.iter_lines():
                if line:
                    content += line.decode('utf-8') + "\n"

            log(f"✅ 用户{user_id} 生成报告成功 (耗时: {elapsed:.2f}秒)", Colors.OKGREEN)
            return True
        else:
            log(f"❌ 用户{user_id} 生成报告失败: HTTP {response.status_code} (耗时: {elapsed:.2f}秒)", Colors.FAIL)
            return False

    except requests.exceptions.Timeout:
        elapsed = time.time() - start_time
        log(f"⏱️ 用户{user_id} 生成报告超时 (耗时: {elapsed:.2f}秒)", Colors.WARNING)
        return False
    except Exception as e:
        elapsed = time.time() - start_time
        log(f"💥 用户{user_id} 生成报告异常: {str(e)} (耗时: {elapsed:.2f}秒)", Colors.FAIL)
        return False

def test_scenario_1():
    """
    测试场景1：两个用户同时打开项目

    预期问题：
    - 两个用户都会触发 get_core_components()
    - 由于锁在检查缓存后立即释放，两个用户都会开始初始化
    - 同时加载 ChromaDB → SQLite 数据库锁冲突
    - 同时加载模型 → 内存溢出、CPU 资源竞争
    - 可能导致其中一个或两个用户超时、失败或死机
    """
    log("\n" + "="*80, Colors.HEADER)
    log("测试场景1：两个用户同时打开项目", Colors.HEADER)
    log("="*80, Colors.HEADER)
    log("预期问题：双重初始化、资源竞争、可能超时或死机", Colors.WARNING)
    log("")

    threads = []
    results = []

    def run_and_record(user_id):
        result = simulate_user_open_project(user_id)
        results.append(result)

    # 创建两个线程，同时启动
    for i in range(2):
        t = threading.Thread(target=run_and_record, args=(i+1,))
        threads.append(t)

    # 同时启动
    start_time = time.time()
    for t in threads:
        t.start()

    # 等待完成
    for t in threads:
        t.join()

    total_time = time.time() - start_time

    # 结果分析
    log("\n" + "-"*80, Colors.HEADER)
    log("场景1 结果分析：", Colors.HEADER)
    log(f"总耗时: {total_time:.2f}秒", Colors.OKBLUE)
    log(f"成功数: {sum(results)}/2", Colors.OKGREEN if sum(results) == 2 else Colors.WARNING)

    if sum(results) < 2:
        log("⚠️ 检测到并发问题！部分用户失败或超时", Colors.FAIL)
    elif total_time > 90:
        log("⚠️ 检测到性能问题！总耗时过长（应该只需要一次初始化的时间）", Colors.WARNING)
    else:
        log("✅ 场景1 通过", Colors.OKGREEN)

    return sum(results) == 2 and total_time <= 90

def test_scenario_2():
    """
    测试场景2：一个用户生成报告，另一个用户打开项目

    预期问题：
    - 用户1生成报告 → 频繁写数据库（保存对话、消息）→ 持有 SQLite 写锁
    - 用户2打开项目 → 需要读数据库（查询对话历史）→ 被写锁阻塞
    - 用户2等待超时 → 死机或失败
    """
    log("\n" + "="*80, Colors.HEADER)
    log("测试场景2：一个用户生成报告，另一个用户打开项目", Colors.HEADER)
    log("="*80, Colors.HEADER)
    log("预期问题：SQLite 写锁阻塞读操作，用户2可能超时或死机", Colors.WARNING)
    log("")

    results = []

    def run_report():
        result = simulate_user_generate_report(1)
        results.append(("report", result))

    def run_open():
        result = simulate_user_open_project(2, delay=3)  # 延迟3秒，确保报告生成已开始
        results.append(("open", result))

    # 创建线程
    t1 = threading.Thread(target=run_report)
    t2 = threading.Thread(target=run_open)

    # 启动
    start_time = time.time()
    t1.start()
    t2.start()

    # 等待完成
    t1.join()
    t2.join()

    total_time = time.time() - start_time

    # 结果分析
    log("\n" + "-"*80, Colors.HEADER)
    log("场景2 结果分析：", Colors.HEADER)
    log(f"总耗时: {total_time:.2f}秒", Colors.OKBLUE)

    report_success = next((r[1] for r in results if r[0] == "report"), False)
    open_success = next((r[1] for r in results if r[0] == "open"), False)

    log(f"报告生成: {'✅ 成功' if report_success else '❌ 失败'}",
        Colors.OKGREEN if report_success else Colors.FAIL)
    log(f"打开项目: {'✅ 成功' if open_success else '❌ 失败'}",
        Colors.OKGREEN if open_success else Colors.FAIL)

    if not open_success:
        log("⚠️ 检测到并发问题！用户2打开项目失败（可能被数据库写锁阻塞）", Colors.FAIL)
    else:
        log("✅ 场景2 通过", Colors.OKGREEN)

    return report_success and open_success

def test_scenario_3():
    """
    测试场景3：两个用户同时生成报告

    预期问题：
    - 两个用户同时生成报告 → 大量数据库写操作
    - SQLite 写锁竞争
    - 资源耗尽（CPU、内存、数据库连接）
    - 可能导致超时、失败或系统崩溃
    """
    log("\n" + "="*80, Colors.HEADER)
    log("测试场景3：两个用户同时生成报告", Colors.HEADER)
    log("="*80, Colors.HEADER)
    log("预期问题：资源竞争、数据库锁冲突、可能超时或失败", Colors.WARNING)
    log("")

    threads = []
    results = []

    def run_and_record(user_id):
        result = simulate_user_generate_report(user_id)
        results.append(result)

    # 创建两个线程，同时启动
    for i in range(2):
        t = threading.Thread(target=run_and_record, args=(i+1,))
        threads.append(t)

    # 同时启动
    start_time = time.time()
    for t in threads:
        t.start()

    # 等待完成
    for t in threads:
        t.join()

    total_time = time.time() - start_time

    # 结果分析
    log("\n" + "-"*80, Colors.HEADER)
    log("场景3 结果分析：", Colors.HEADER)
    log(f"总耗时: {total_time:.2f}秒", Colors.OKBLUE)
    log(f"成功数: {sum(results)}/2", Colors.OKGREEN if sum(results) == 2 else Colors.WARNING)

    if sum(results) < 2:
        log("⚠️ 检测到并发问题！部分用户失败或超时", Colors.FAIL)
    else:
        log("✅ 场景3 通过", Colors.OKGREEN)

    return sum(results) == 2

def main():
    """主测试流程"""
    log("\n" + "="*80, Colors.BOLD)
    log("并发问题测试开始", Colors.BOLD)
    log("="*80, Colors.BOLD)
    log(f"目标服务器: {BASE_URL}", Colors.OKBLUE)
    log(f"超时时间: {TIMEOUT}秒", Colors.OKBLUE)
    log("")

    # 检查服务器是否可用
    try:
        response = requests.get(f"{BASE_URL}/docs", timeout=5)
        if response.status_code == 200:
            log("✅ 服务器连接正常", Colors.OKGREEN)
        else:
            log(f"⚠️ 服务器响应异常: HTTP {response.status_code}", Colors.WARNING)
    except Exception as e:
        log(f"❌ 无法连接到服务器: {str(e)}", Colors.FAIL)
        log("请确保后端服务已启动（python main_api.py）", Colors.WARNING)
        return

    # 运行测试场景
    results = []

    # 场景1
    result1 = test_scenario_1()
    results.append(("场景1", result1))
    time.sleep(5)  # 等待5秒，让系统恢复

    # 场景2
    result2 = test_scenario_2()
    results.append(("场景2", result2))
    time.sleep(5)

    # 场景3
    result3 = test_scenario_3()
    results.append(("场景3", result3))

    # 总结
    log("\n" + "="*80, Colors.BOLD)
    log("测试总结", Colors.BOLD)
    log("="*80, Colors.BOLD)

    for name, result in results:
        status = "✅ 通过" if result else "❌ 失败"
        color = Colors.OKGREEN if result else Colors.FAIL
        log(f"{name}: {status}", color)

    passed = sum(r[1] for r in results)
    total = len(results)

    log(f"\n通过率: {passed}/{total}", Colors.OKGREEN if passed == total else Colors.WARNING)

    if passed < total:
        log("\n⚠️ 检测到并发问题！请查看上面的详细日志", Colors.FAIL)
        log("建议：按照 revise_memory/并发问题修复计划.md 进行修复", Colors.WARNING)
    else:
        log("\n✅ 所有测试通过！系统并发性能良好", Colors.OKGREEN)

if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        log("\n\n测试被用户中断", Colors.WARNING)
    except Exception as e:
        log(f"\n\n测试过程中发生异常: {str(e)}", Colors.FAIL)
        import traceback
        traceback.print_exc()
