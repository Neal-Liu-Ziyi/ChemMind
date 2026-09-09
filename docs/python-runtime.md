# AutoResearch 统一 Python 环境

本项目统一使用现有环境：`/Users/example/miniforge3/envs/autoresearch`，Python 3.11。该环境由原来的 `/Users/Shared/AutoR/conda/envs/paddleocr` 改名，再按用户要求迁移到 Miniforge 的标准 envs 目录；不是新增的并存环境。

- Python 开发、文档解析评测和 OCR 都以此环境为准；不再为 Docling、MinerU 等单独创建 Conda/venv，也不改用个人 `agent_dev` 环境继续本项目评测。
- `AUTO_R_PYTHON_EXECUTABLE` 和 `AUTO_R_PADDLE_OCR_PYTHON` 指向此环境的 `bin/python`。site-packages 路径从解释器的 `sysconfig.get_paths()['purelib']` 获取，Python 升级后同步更新。
- OCR 模型继续保存在 `/Users/Shared/AutoR/paddleocr/models`。该目录是模型资产目录，不是另一个 Python 环境，无需随环境改名。
- 安装脚本优先复用已有 `autoresearch`，不通过旧 Conda 配方强制降级或清理新增依赖。旧 Conda `paddleocr` 存在时先迁移，避免留下两个环境。
- 环境路径、Python 或模型依赖改变后，重新验证通用 Python Worker 沙箱与 OCR 运行状态；旧的精确运行时部署凭据不能被自动改写为新凭据。

用户已明确要求在同一个环境中升级至 Python 3.11，实际解析版本为 3.11.16。PaddlePaddle 3.2.1、PaddleOCR 3.6.0 及候选解析器的 Python 3.11 依赖在此环境统一安装与验证。OCR 模型资产仍留在原位置。项目不会继续使用原 Shared 环境路径或个人 agent_dev 环境。
