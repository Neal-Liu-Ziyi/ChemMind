# AutoResearch 统一 Python 环境

本项目统一使用现有环境：`/Users/example/miniforge3/envs/autoresearch`，Python 3.11。该环境由原来的 `/Users/Shared/AutoR/conda/envs/paddleocr` 改名，再按用户要求迁移到 Miniforge 的标准 envs 目录；不是新增的并存环境。

- Python 开发、文档解析评测和 OCR 都以此环境为准；不再为 Docling、MinerU 等单独创建 Conda/venv，也不改用个人 `agent_dev` 环境继续本项目评测。
- 2026-09-14 为 MolScribe 开发对照新增 `rdkit==2025.3.6`。预检确认现有 NumPy 2.3.5、Pillow 12.3.0 已满足要求，安装采用 `--no-deps`，没有降级既有包；随后真实 PaddleOCR 流程和 7 项 Worker 契约/传输测试通过。附加依赖见 `services/document-parser/requirements-molscribe-compat.txt`。该开发后端没有替换生产 MolParser。
- `AUTO_R_PYTHON_EXECUTABLE` 和 `AUTO_R_PADDLE_OCR_PYTHON` 指向此环境的 `bin/python`。site-packages 路径从解释器的 `sysconfig.get_paths()['purelib']` 获取，Python 升级后同步更新。
- macOS Python Worker 未显式配置解释器时，也默认使用 Miniforge 的 `autoresearch/bin/python`，不再依赖系统开发工具附带的 Python。实际进程沙箱测试复用同一路径。
- Worker 传输、API 状态检查、实际执行服务和隔离验证脚本共同导入 `DEFAULT_PYTHON_EXECUTABLE`，避免各自的默认路径漂移。2026-09-13 已使用共享环境完成隔离复验；状态为 enabled/ready，验证了文件和网络隔离、取消、超时与输出额度。当前支持的 Worker 操作仍只有 health 和 reaction-input-audit，与下方通用计算容器是不同执行路径。
- 通用计算的主机执行内核仅用于显式开发探针，普通调用仍拒绝执行。macOS 的共享解释器实测不能设置所需的 RLIMIT_AS/RLIMIT_DATA 硬限制；Docker 的内存硬限制已通过一次性容器验证，现已用于下述计算容器。依据：[Docker 资源限制说明](https://docs.docker.com/engine/containers/resource_constraints/)。此次验证未安装额外 Python 环境。
- 后续计算容器内核已实现并单独验证：`node scripts/build-computation-image.mjs` 构建固定基础镜像摘要的 Python 3.11.16 执行镜像。计算用 256 MB 内存（禁止额外交换）、单 CPU、32 个进程、16 MB 临时目录和 1 MB 共享内存；无网络、无主机挂载、根文件系统只读、非 root 运行且禁用容器日志。执行前检查真实配置，按镜像 ID 启动，结果保留镜像和程序摘要。默认计算内核现在使用该容器；原主机内核仅作为显式开发探针。任务队列与前端审阅已接通，数值与科学正确性仍需另行核验。现有 Miniforge 开发/OCR环境未变。
- 计算任务队列、前端程序审阅和派生结果回接已接通；Migration 167/168 分别保存计算行动与程序草稿。准备镜像后运行 `npm run test:computation-integration`，以隔离数据库和一次性容器验证真实数值结果、任务恢复、取消、来源版本变化和输出校验；默认 `npm test` 会跳过这类依赖外部运行环境的检查。
- `npm run test:runtime-recovery` 验证服务关闭和计算恢复。关闭时先取消在执行的计算并等待容器清理，再关闭数据库；有期限的任务重试不会恢复用户明确取消的任务。容器带有本工作区标签和截止时间，服务启动及运行中会清理过期容器。此清理依赖服务恢复运行，不能代替服务完全离线时的独立监控。
- 2026-09-14 起，计算镜像另有独立 PID 1 监督进程：输入等待最多 5 秒，程序子进程按请求的 100–30,000 毫秒限制执行。超时退出容器并终止其后代，不依赖主服务的计时器。镜像检查同时绑定执行器和监督器文件摘要。控制客户端被强制结束、程序忽略自己的计时信号后仍会超时退出的真实容器测试已通过；停止后容器记录仍由主服务清理。此容器更新未改动共享 Miniforge/OCR 环境。
- 监督进程同时合计子进程标准输出与错误输出的字节数；超过请求额度（1,024–100,000 字节）退出，服务显示输出超限。监督计时器覆盖输入写入、输出转发和子进程等待。失联客户端下的双流合计超限测试已通过；这项额度针对标准输出／错误输出，不代替容器内存、文件及进程限制。
- OCR 模型继续保存在 `/Users/Shared/AutoR/paddleocr/models`。该目录是模型资产目录，不是另一个 Python 环境，无需随环境改名。
- 安装脚本优先复用已有 `autoresearch`，不通过旧 Conda 配方强制降级或清理新增依赖。旧 Conda `paddleocr` 存在时先迁移，避免留下两个环境。
- 环境路径、Python 或模型依赖改变后，重新验证通用 Python Worker 沙箱与 OCR 运行状态；旧的精确运行时部署凭据不能被自动改写为新凭据。

用户已明确要求在同一个环境中升级至 Python 3.11，实际解析版本为 3.11.16。PaddlePaddle 3.2.1、PaddleOCR 3.6.0 及候选解析器的 Python 3.11 依赖在此环境统一安装与验证。OCR 模型资产仍留在原位置。项目不会继续使用原 Shared 环境路径或个人 agent_dev 环境。

Local numeric-table recovery reuses the existing Node PDF.js dependency and
macOS Vision through `services/document-parser/table-cell-ocr.swift`. It does not
install pdfplumber or change the shared Python environment. The PDF/image data
stays local. Scanned and complex tables outside the bounded consensus policy
remain unresolved rather than silently switching parsers.

## Excel result preview

Excel result preview also uses the shared Python 3.11 environment, with its
existing `openpyxl 3.1.5` and `defusedxml 0.7.1`; no dependencies were installed
for this change. `services/document-parser/measurement_workbook.py` reads
bounded local XLSX copies, preserves cell types and never evaluates formulas or
uses their cached results. The worker gets only a local path, sheet choice and
template columns, with a 20-second limit and no provider credentials. Original
files remain hash-bound in managed storage. Test this reader and the isolated
database recording flow with `npm run test:measurement-workbook`.

Experiment-plan Excel downloads use the same shared runtime and `openpyxl` via
`services/document-parser/experiment_workbook.py`. Columns are derived from the
saved reaction inputs, products and applicable conditions, not a fixed uploaded
template. The API passes bounded JSON over stdin and receives XLSX bytes over
stdout; exporting does not run a model or write scientific records. Generated
text is stored as literal strings, not Excel formulas. Deployments must provide
the existing `openpyxl` dependency in `AUTO_R_PYTHON_EXECUTABLE`'s environment.

Parser runtime settings are read from the pure
`apps/api/src/services/document-parser-settings.mjs` module, so importing the
Excel reader does not initialize a database connection. Enabled database test
suites verify a generated test database name and reject a pool captured before
test setup. The XLSX integration fixture also checks `current_database()` before
initializing any records; creating a database alone is not proof of isolation.

Procurement-table import reuses this same interpreter, `openpyxl`, and the
existing `pypdf` package. `procurement_table.py` reads CSV/TSV/XLSX and simple
aligned text tables from PDF, without executing formulas or guessing scanned
tables. No packages or additional Python environments were installed for this
feature. File hashes, original uploads, extracted rows and researcher-reviewed
specifications are stored separately from the runtime.

## Optional local literature reranker

The reranker uses the same Python 3.11 environment with its existing PyTorch
2.14.0, Transformers 4.57.6 and huggingface-hub 0.36.2. No environment or package
changes were required for the 2026-09-11 implementation. The worker selects Apple
MPS when available, otherwise CPU, and reports the actual device. It uses float32
and the official yes/no logit scoring format from the
[Qwen model card](https://huggingface.co/Qwen/Qwen3-Reranker-0.6B).

Prepare the public model separately from inference:

```sh
/Users/example/miniforge3/envs/autoresearch/bin/python scripts/prepare-local-reranker.py
```

The download is pinned to revision `e61197ed45024b0ed8a2d74b80b4d909f1255473`
and stored in ignored `runtime/models/qwen3-reranker-0.6b`, separate from Python.
The preparation script records file SHA-256 values. The worker verifies them at
startup, loads only local files with remote code disabled, and runs in offline
mode. It receives no model-provider credentials. Query/document input is passed
through process pipes; responses contain scores and provenance, not source text.

`AUTO_R_RERANK_MODEL_PATH` can point to that prepared directory;
`AUTO_R_RERANK_DEVICE` accepts `auto`, `mps` or `cpu`. Requests exceeding the
4,096-token scoring limit retain baseline retrieval instead of truncating source
material. Run the local comparison with:

```sh
node --env-file-if-exists=.env scripts/evaluate-local-reranker.mjs PROJECT_ID
```

Results go to ignored `runtime/evaluations`. This compares three development topic
queries at 24/48 candidates; it does not certify held-out accuracy or chemical
outcomes. Default mode remains `disabled` after local parity without measured
top-five evidence improvement. See `chat-workspace.md` for runtime modes.

For additional questions, prepare a local JSON draft with question IDs, family
IDs, fixed English query terms and exact positive source quotations/titles. Use
`scripts/prepare-independent-paper-evaluation.mjs PROJECT_ID DRAFT_JSON` with
Node and the existing `.env` to bind current source pages and freeze the input
before scoring. It rejects earlier development/frozen families. A repeated quote
needs an explicitly verified `page`; `verifiedPages` can specify a per-question
page after checking the original PDF. The snapshot is not a human review seal.

Pass the resulting `frozen-suite.json` as the optional second argument to
`scripts/evaluate-local-reranker.mjs`. The runner rejects changed snapshots,
changed corpus identity and incompatible model/candidate plans. It preserves an
input receipt before inference, produces JSON plus a Chinese Markdown comparison,
and distinguishes candidate-pool misses from final evidence-selection misses.
Question-family aggregates prevent paraphrases from counting as independent
families. Using outcomes for tuning requires a fresh holdout. Raw questions,
quotations and model receipts stay in ignored local evaluation artifacts.
# Chemical image recognition compatibility

The shared environment was inspected before considering MolScribe: Python
3.11.16, NumPy 2.3.5, OpenCV 5.0.0.93 and PyTorch 2.14.0. MolScribe, Python RDKit,
timm and OpenNMT were not installed. The project's existing JavaScript RDKit
continues to handle literal SMILES extraction and matching.

The upstream [MolScribe requirements](https://github.com/thomas0809/MolScribe/blob/main/requirements.txt)
pin OpenCV 4.5.5.64, require NumPy below 2 and include OpenNMT-py 2.2.0 plus pinned
augmentation/backbone revisions. These conflict with the current parser runtime.
No package downgrade, new environment, model download or private-image upload was
performed. Before enabling image recognition, adapt/evaluate a compatible backend
in the shared environment and revalidate OCR/Worker behavior. RDKit parsing is
not evidence that a predicted structure matches an image.

## Prepared MolParser-Mobile and MolDetv2 backend

Local inference now uses [MolParser-Mobile](https://huggingface.co/UniParser/MolParser-Mobile)
revision `10017d84555dedc7e5fe897fe6ad80a448dd3be2` and
[MolDetv2](https://huggingface.co/UniParser/MolDetv2) revision
`88b3836ae4fe692dd2d4c123b4aa0d4a5039eb75`. Both weight distributions are
CC-BY-NC-SA-4.0 / non-commercial-use models. They remain ignored runtime assets,
not bundled or relicensed application code. This backend is for local research
evaluation, with scientific image-identity validation still pending.

Only `timm==1.0.26` was added with `--no-deps` after a dry-run compatibility check;
existing NumPy, OpenCV, Torch, OCR and Worker dependencies were not changed.
The shared Python Worker/database regression and Paddle/PaddleOCR imports passed.

```sh
/Users/example/miniforge3/envs/autoresearch/bin/python scripts/prepare-local-ocsr.py
node scripts/evaluate-local-ocsr.mjs
```

The worker verifies pinned hashes for model/config/code, loads Safetensors with
complete parameter coverage and uses existing Transformers 4.57.6 directly.
Normal model construction avoids the upstream Transformers-5 meta-initialization
override; there is no Transformers upgrade. Audited modules load from verified
local files with pretrained downloads disabled. MolDet uses existing ONNX Runtime
on CPU; MolParser uses float32 CPU with four Torch threads. Child processes receive
no provider credentials and operate on verified local image copies. Five synthetic
RDKit drawings matched canonical SMILES; this smoke test is not independent OCSR
accuracy. Source hashes, detected boxes, raw E-SMILES and unreviewed candidate
states remain in application records.
Set `AUTO_R_ENABLE_MOLECULAR_IMAGES=false` to disable automatic local processing.
Changes to timm/Transformers require runtime revalidation rather than silently
running predictions under an untested configuration.

The consistency-v2 profile decodes each detected crop in its original orientation
and after a 90-degree rotation, within the existing per-region process limit.
Both raw predictions are retained. Unresolved or disagreeing canonical structures
are ineligible for automatic image leads; agreement is not scientific validation.
No additional Python dependencies are required.

Run `node scripts/evaluate-ocsr-quality.mjs` for the fixed-crop development suite.
It freezes 16 known structures in three image variants before inference, saves
image and backend hashes, and compares full identity separately from connectivity
with isotope/charge/fragment preservation. The current baseline is 44/48 parseable
and 40/48 exact, including 16/21 exact on stereo-bearing cases. These correlated
synthetic cases do not measure independent paper accuracy or detector coverage.
Reports and images stay under ignored `runtime/evaluations/ocsr-quality-*`;
`ocsr-quality-current.json` identifies the hash-bound report shown by Evaluations.

## Public molecular-image benchmark

The shared environment additionally contains `pyarrow==23.0.1`, installed with
`--no-deps` after a Python 3.11/macOS ARM64 wheel dry run. NumPy, Torch and OCR
packages were not upgraded; their imports were rechecked. This reader is used
only to decode the public Parquet benchmark, not for model inference.

```sh
node scripts/prepare-public-ocsr-benchmark.mjs
node scripts/evaluate-public-ocsr.mjs runtime/evaluations/ocsr-quality-public-.../frozen-input.json
node scripts/render-ocsr-errors.mjs runtime/evaluations/ocsr-quality-public-...
```

Preparation pins [UOB OCSR Benchmark](https://huggingface.co/datasets/hheiden/UOB_OCSR_benchmark)
revision `912e727a0d2caa5ac86b957b4ed0539fc8424f9d` and the published LFS SHA-256
`22d370e9dd8768684ce315b72f65842e5701e8ee01c1c2981c065d8fdb062a0a`.
The mirror declares MIT licensing and derives labels from catalogue identifiers;
these are not individual manual image annotations. Its physical file is named
`train-...parquet`; that packaging name is retained in provenance. Training
overlap with MolParser-Mobile is unknown, so the local held-out designation does
not establish model-training separation or independent acceptance.

Before inference, all 5,740 labels are checked for supported structures and
MOL/SMILES identity. Fifty-two fail that consistency check; 1,477 duplicate
structures are excluded, leaving 4,211 unique eligible structures. Seeded hash
ordering selects 64 cases: all seven eligible double-bond-stereo cases and 57
without specified stereo. No tetrahedral-stereo case is present. The sample is
stratified and does not estimate the accuracy of the full benchmark.

The frozen run in `runtime/evaluations/ocsr-quality-public-8e6z4T` has 55/64 strict
label matches, 60/64 connectivity matches, and 2/7 stereo matches. A post-hoc
Standard InChI diagnostic gives 59/64; four differences normalize as tautomers.
This follows the identifier convention documented by the
[original OCSR comparison](https://github.com/Kohulan/OCSR_Review), while retaining
strict image-structure comparison as the primary metric. The deployed orientation
filter accepts 58 cases, of which 53 match strict labels. Its five label
differences include three normalized tautomer matches and two stereo differences;
they are not five independently adjudicated image errors.

`--replay` on the evaluation command rescores stored predictions without running
the model again. It checks the frozen suite, image order/hashes, backend and
prediction receipts. Raw predictions, strict labels and input selection remain
unchanged. The error contact sheet and `review-notes.md` retain developer visual
triage; neither supplies independent chemical acceptance. No benchmark image or
label is imported into a research project's scientific records.

Use `--no-publish` to keep an existing report selected in the application while
rescoring another suite. Replay tests reject altered images, definitions and
predictions, and verify that test runs leave the current report marker unchanged.
The shared Python Worker regression and real PaddleOCR deployment/source/replay
workflow passed after the reader installation, as did the API/chemistry unit
regression and four quality-page browser checks.
