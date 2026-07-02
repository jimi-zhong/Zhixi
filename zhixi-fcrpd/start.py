##3-20 15-52  bajuyan 

#!/usr/bin/env python
"""
一键启动脚本 - 自动启动前后端并打开浏览器

使用方法：
    python start.py

功能：
    1. 检查依赖（Node.js、Python）
    2. 启动后端（python main_api.py）
    3. 启动前端（npm run dev）
    4. 自动打开浏览器
    5. 监听 Ctrl+C，优雅关闭所有进程
"""

import subprocess
import time
import webbrowser
import os
import sys
import signal
import platform
import socket

# 配置
BACKEND_PORT_START = 8503
FRONTEND_PORT_START = 3001
FRONTEND_DIR = "frontend"

# 动态端口（运行时确定）
BACKEND_PORT = None
FRONTEND_PORT = None
BACKEND_URL = None
FRONTEND_URL = None

# 进程列表（用于清理）
processes = []

def is_port_available(port):
    """检查端口是否可用（通过尝试连接检测）"""
    try:
        # 尝试连接到该端口，如果能连接上说明已被占用
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.settimeout(0.5)  # 设置超时
            result = s.connect_ex(('localhost', port))
            # result == 0 表示连接成功（端口被占用）
            # result != 0 表示连接失败（端口空闲）
            return result != 0
    except Exception:
        # 如果无法连接，认为端口空闲
        return True

def find_available_ports():
    """查找可用的端口对（后端和前端）"""
    global BACKEND_PORT, FRONTEND_PORT, BACKEND_URL, FRONTEND_URL

    backend_port = BACKEND_PORT_START
    frontend_port = FRONTEND_PORT_START

    # 最多尝试 100 次
    for i in range(100):
        # 检查后端和前端端口是否都可用
        backend_available = is_port_available(backend_port)
        frontend_available = is_port_available(frontend_port)

        if backend_available and frontend_available:
            BACKEND_PORT = backend_port
            FRONTEND_PORT = frontend_port
            BACKEND_URL = f"http://localhost:{BACKEND_PORT}"
            FRONTEND_URL = f"http://localhost:{FRONTEND_PORT}"
            return True

        # 递增端口
        backend_port += 1
        frontend_port += 1

    # 如果找不到可用端口，返回 False
    BACKEND_PORT = backend_port - 1
    FRONTEND_PORT = frontend_port - 1
    BACKEND_URL = f"http://localhost:{BACKEND_PORT}"
    FRONTEND_URL = f"http://localhost:{FRONTEND_PORT}"
    return False

def print_banner():
    """打印启动横幅"""
    print("=" * 80)
    print("🚀 止息 AI Agent 系统 - 一键启动")
    print("=" * 80)
    print(f"后端地址: {BACKEND_URL}")
    print(f"前端地址: {FRONTEND_URL}")
    print("=" * 80)
    print()

def check_dependencies():
    """检查依赖"""
    print("📋 检查依赖...")

    # 检查 Python
    try:
        python_version = sys.version.split()[0]
        print(f"  ✅ Python {python_version}")
    except Exception as e:
        print(f"  ❌ Python 检查失败: {e}")
        sys.exit(1)

    # 检查 Node.js
    try:
        result = subprocess.run(["node", "--version"], capture_output=True, text=True, shell=True)
        node_version = result.stdout.strip()
        print(f"  ✅ Node.js {node_version}")
    except FileNotFoundError:
        print("  ❌ Node.js 未安装，请先安装 Node.js")
        sys.exit(1)

    # 检查 npm
    try:
        result = subprocess.run(["npm", "--version"], capture_output=True, text=True, shell=True)
        npm_version = result.stdout.strip()
        print(f"  ✅ npm {npm_version}")
    except FileNotFoundError:
        print("  ❌ npm 未安装")
        sys.exit(1)

    # 检查前端目录
    if not os.path.exists(FRONTEND_DIR):
        print(f"  ❌ 前端目录不存在: {FRONTEND_DIR}")
        sys.exit(1)
    else:
        print(f"  ✅ 前端目录: {FRONTEND_DIR}")

    # 检查 package.json
    package_json = os.path.join(FRONTEND_DIR, "package.json")
    if not os.path.exists(package_json):
        print(f"  ❌ package.json 不存在: {package_json}")
        sys.exit(1)
    else:
        print(f"  ✅ package.json 存在")

    # 检查 node_modules
    node_modules = os.path.join(FRONTEND_DIR, "node_modules")
    if not os.path.exists(node_modules):
        print(f"  ⚠️  node_modules 不存在，正在安装依赖...")
        install_frontend_dependencies()
    else:
        print(f"  ✅ node_modules 存在")

    print()

def install_frontend_dependencies():
    """安装前端依赖"""
    print("📦 安装前端依赖...")
    try:
        subprocess.run(
            ["npm", "install"],
            cwd=FRONTEND_DIR,
            check=True,
            shell=True
        )
        print("  ✅ 前端依赖安装完成")
    except subprocess.CalledProcessError as e:
        print(f"  ❌ 前端依赖安装失败: {e}")
        sys.exit(1)
    print()

def start_backend():
    """启动后端"""
    print("🔧 启动后端...")
    try:
        # 设置环境变量指定端口
        env = os.environ.copy()
        env['BACKEND_PORT'] = str(BACKEND_PORT)

        # Windows 使用 CREATE_NEW_PROCESS_GROUP，Linux/Mac 使用 start_new_session
        if platform.system() == "Windows":
            process = subprocess.Popen(
                [sys.executable, "main_api.py"],
                env=env,
                creationflags=subprocess.CREATE_NEW_PROCESS_GROUP
            )
        else:
            process = subprocess.Popen(
                [sys.executable, "main_api.py"],
                env=env,
                start_new_session=True
            )

        processes.append(("backend", process))
        print(f"  ✅ 后端已启动 (PID: {process.pid})")
        print(f"  📍 后端地址: {BACKEND_URL}")

        # 等待后端启动
        print("  ⏳ 等待后端启动...")
        time.sleep(5)

        return process
    except Exception as e:
        print(f"  ❌ 后端启动失败: {e}")
        sys.exit(1)

def start_frontend():
    """启动前端"""
    print("\n🎨 启动前端...")
    try:
        # Windows 使用 shell=True 来正确执行 npm 命令
        if platform.system() == "Windows":
            process = subprocess.Popen(
                f"npm run dev -- --port {FRONTEND_PORT} --open=false",
                cwd=FRONTEND_DIR,
                shell=True,
                creationflags=subprocess.CREATE_NEW_PROCESS_GROUP
            )
        else:
            process = subprocess.Popen(
                ["npm", "run", "dev", "--", "--port", str(FRONTEND_PORT), "--open=false"],
                cwd=FRONTEND_DIR,
                start_new_session=True
            )

        processes.append(("frontend", process))
        print(f"  ✅ 前端已启动 (PID: {process.pid})")
        print(f"  📍 前端地址: {FRONTEND_URL}")

        # 等待前端启动
        print("  ⏳ 等待前端启动...")
        time.sleep(8)

        return process
    except Exception as e:
        print(f"  ❌ 前端启动失败: {e}")
        cleanup()
        sys.exit(1)

def open_browser():
    """打开浏览器"""
    print("\n🌐 打开浏览器...")
    try:
        webbrowser.open(FRONTEND_URL)
        print(f"  ✅ 浏览器已打开: {FRONTEND_URL}")
    except Exception as e:
        print(f"  ⚠️  自动打开浏览器失败: {e}")
        print(f"  请手动打开: {FRONTEND_URL}")

def cleanup():
    """清理所有进程"""
    print("\n🧹 正在关闭所有进程...")

    # 删除临时 .env 文件
    env_file_path = os.path.join(FRONTEND_DIR, ".env")
    if os.path.exists(env_file_path):
        try:
            os.remove(env_file_path)
            print("  ✅ 已删除临时 .env 文件")
        except Exception as e:
            print(f"  ⚠️  删除临时 .env 文件失败：{e}")

    for name, process in processes:
        try:
            if platform.system() == "Windows":
                # Windows 使用 taskkill 强制终止进程树
                subprocess.run(
                    ["taskkill", "/F", "/T", "/PID", str(process.pid)],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL
                )
            else:
                # Linux/Mac 使用 SIGTERM
                os.killpg(os.getpgid(process.pid), signal.SIGTERM)

            print(f"  ✅ {name} 已关闭 (PID: {process.pid})")
        except Exception as e:
            print(f"  ⚠️  关闭 {name} 失败: {e}")

def signal_handler(sig, frame):
    """处理 Ctrl+C 信号"""
    print("\n\n⚠️  收到中断信号 (Ctrl+C)")
    cleanup()
    print("\n👋 再见！")
    sys.exit(0)

def main():
    """主函数"""
    # 注册信号处理器
    signal.signal(signal.SIGINT, signal_handler)

    # 查找可用端口
    print("🔍 查找可用端口...")
    if not find_available_ports():
        print("  ❌ 无法找到可用的端口对（尝试了 100 次）")
        sys.exit(1)

    if BACKEND_PORT != BACKEND_PORT_START or FRONTEND_PORT != FRONTEND_PORT_START:
        print(f"  ⚠️  默认端口已被占用，使用新端口：")
        print(f"     后端: {BACKEND_PORT_START} → {BACKEND_PORT}")
        print(f"     前端: {FRONTEND_PORT_START} → {FRONTEND_PORT}")
    else:
        print(f"  ✅ 使用默认端口：后端 {BACKEND_PORT}，前端 {FRONTEND_PORT}")
    print()

    # 打印横幅
    print_banner()

    # 检查依赖
    check_dependencies()

    # 启动后端
    start_backend()

    # 启动前端
    start_frontend()

    # 打开浏览器（已禁用 - 与手动启动行为保持一致）
    # open_browser()

    # 提示信息
    print("\n" + "=" * 80)
    print("✅ 系统启动完成！")
    print("=" * 80)
    print(f"📍 前端地址: {FRONTEND_URL}")
    print(f"📍 后端地址: {BACKEND_URL}")
    print(f"📍 API 文档: {BACKEND_URL}/docs")
    print("=" * 80)
    print("\n💡 提示：")
    print("  - 按 Ctrl+C 可以关闭所有服务")
    print("  - 前端和后端的日志会在各自的终端窗口显示")
    print("=" * 80)
    print("\n⏳ 服务运行中，按 Ctrl+C 退出...")

    # 保持脚本运行
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        signal_handler(None, None)

if __name__ == "__main__":
    main()
