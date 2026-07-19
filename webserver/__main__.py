# -*- coding: utf-8 -*-
"""webserver 命令行入口：

    python -m webserver --host 0.0.0.0 --port 8000

也可用环境变量 PORT / HOST 指定（命令行参数优先）。
"""
from __future__ import annotations

import argparse
import os
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except (AttributeError, ValueError, OSError):
    pass

from .server import WebServer, lan_ip


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m webserver",
        description="jubensha Web 房间服务器：手机浏览器联机玩剧本杀",
    )
    parser.add_argument("--host", default=os.environ.get("HOST", "0.0.0.0"),
                        help="监听地址（默认 0.0.0.0，可用环境变量 HOST）")
    parser.add_argument("--port", type=int,
                        default=int(os.environ.get("PORT", "8000")),
                        help="监听端口（默认 8000，可用环境变量 PORT）")
    parser.add_argument("--data-dir", default=None,
                        help="数据目录（默认 ./data）")
    parser.add_argument("--seed", type=int, default=None,
                        help="随机种子（测试/演示可复现用）")
    args = parser.parse_args(argv)

    server = WebServer(args.host, args.port, data_dir=args.data_dir,
                       seed=args.seed)
    ip = lan_ip()
    print("=" * 56)
    print("  jubensha Web 房间服务器已启动")
    print("=" * 56)
    print(f"  本机访问：  http://127.0.0.1:{server.port}")
    print(f"  局域网访问：http://{ip}:{server.port}   ← 手机连同一 Wi-Fi 打开")
    print("  按 Ctrl+C 停止服务器")
    print("=" * 56)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n服务器已停止。")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
