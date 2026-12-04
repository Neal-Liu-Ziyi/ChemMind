# 双向 MCP：使用、部署与扩展

ChemMind 同时提供 MCP Client 和 MCP Server。二者使用同一套项目数据集、分析任务和成果服务；MCP 是工具通信接口，不代表新增了通用化学预测模型。

## 使用入口

打开「设置 → MCP 工具与数据分析」，或访问 `/v2/mcp`。先选择当前项目。

### 直接使用本地分析

每个研究项目独立启用本地分析并授权工具。切换项目不会继承其他项目的连接权限。

新项目在数据分析页点击「一键启用本地 MCP 分析」，即可使用 `check_data`（缺失／重复检查）和 `analyze_yields`（分组描述统计、CSV／JSON／SVG）。默认分析方法会选择真正的 MCP 服务；任务卡显示 `MCP · 工具名`。管理员无需手工配置自带服务的命令、密钥或参数映射。数据在平台服务器处理，网页访问者不需要运行额外终端。

MCP 面板项目与顶部项目保持同步；切换项目会清空上个项目的数据和参数选择。先导入数据并明确列／单位，再运行。结果追问只传入当前对话引用的已完成任务摘要；单纯解释均值与差异不重复计算。仍可选择原有内置统计方法。

部署管理员也可显式执行以下命令，为已有项目配置同样的本地服务。命令幂等；不会在读取项目或模型请求时暗中扩大权限。

```sh
npm run mcp:enable-local -- --all
# 或指定项目 ID
npm run mcp:enable-local -- PRJ-your-project
```

### 接入实验室工具

1. 在「接入外部服务」保存连接：远程 Streamable HTTP，或管理员预先注册的本地 stdio 服务。
2. 测试连接并发现工具。发现本身不会授权调用。
3. 勾选允许的工具，声明操作性质，选择数据行参数（例如 `rows`），保存权限。
4. 需要对话自动调用时勾选对应权限；有外部写入副作用的工具只能明确提交。
5. 在「数据分析」导入 CSV、TSV 或 XLSX，预览并选择工作表、表头；选择分析工具及参数运行。也可直接在项目对话中要求分析。

示例：`使用已接入的 analyze_yields 分析本项目的 mcp-experiments.csv，按“类别”汇总“产率”，数值单位是百分数 0–100，给出统计表和图。`

模型仅收到数据集名、列名、规模和获准工具的精简描述，选择后才加载该工具 schema。完整数据行由服务端传给授权分析服务，不需要模型复述。若数据集或单位不明确，会先询问。已完成任务的有限摘要会进入后续对话上下文；数据表和完整成果仍保存在项目中。

### 平台供其他 MCP 客户端调用

在「平台对外 MCP」为选中项目创建令牌，选择只读或允许数据导入／分析提交。令牌只返回一次；可立即撤销。端点为平台地址加 `/mcp`，使用 Streamable HTTP 和 `Authorization: Bearer <token>`。

```json
{
  "mcpServers": {
    "autoresearch": {
      "url": "http://localhost:4173/mcp",
      "headers": {"Authorization": "Bearer YOUR_PROJECT_TOKEN"}
    }
  }
}
```

不同客户端的配置键可能不同。此配置面向支持自定义 Bearer 请求头的受控客户端；平台不是公共 OAuth 授权服务器。

| 工具 | 用途 |
| --- | --- |
| `list_projects`, `get_project_context` | 授权项目、目标与约束 |
| `search_project_literature` | 当前项目切片检索，包含文献／版本／定位信息 |
| `list_recommendations` | 分页读取保存的结构化推荐及来源，不声称恢复全部历史纯文本建议 |
| `list_datasets`, `import_dataset` | 查看数据集或导入明确提供的数据行 |
| `list_analysis_tools`, `submit_analysis` | 获准方法与持久化分析任务 |
| `get_task_status`, `cancel_task` | 查询、取消本人任务 |
| `list_artifacts`, `get_artifact` | 本人可访问的成果及校验值 |

另提供授权项目 Resource 和 `analyze_experiments` Prompt。它们遵循同一项目权限。

## 数据和科学边界

- CSV/TSV 使用 UTF-8；XLSX 支持工作表和表头选择。一次导入一个工作表，不自动合并多个反应或重复实验。
- 文件最大 10 MB；选中表最多 20,000 行、100 列；解析后数据最大 8 MB。工作簿最多 1,000 个表，先列目录再读取所选表。空白／重复表头明确报错，不静默丢列。
- Excel 公式只读文件内缓存值；不会执行公式，没有缓存时保持缺失。
- 内置及示例方法提供分组 n、均值、中位数、最小／最大值和样本标准差。真实零保留，缺失和超范围值逐行记录，重复行标记但不自动删除。
- `check_data` 按全部字段统计缺失，包含缺少键、null 和空白字符串；零值不算缺失，字段顺序不影响重复行判断。
- 结果包含全部输入行数、纳入／排除记录、单位、方法版本、数据哈希与参数；生成 JSON、CSV 和可编辑 SVG。
- 示例外部服务结果由平台复算比较。一般自定义工具结果保存为待科学核验，不能因为协议调用成功就称为已验证科学结论。
- 不自动做因果推断、条件校正、显著性检验或下一轮优化。需要这些方法时，接入有明确适用前提的实验室工具。
- 支持接收嵌入式文本／图像成果；不执行返回代码或 HTML，不自动下载任意 `resource_link` 地址。

## 持久化任务与恢复

提交立即返回平台任务 ID；计算不占用一次模型请求的等待时间。相同身份、项目和 `requestKey` 配相同输入返回同一任务，改变输入会报冲突。Worker 有租约、心跳和完成写入栅栏。

- 内置确定性任务在 Worker 崩溃后可重新计算。
- 远程 HTTP 服务协商支持 MCP Tasks 时，保存远端 ID并定期查询；服务重连后继续查询，不重新提交计算。默认追踪 24 小时，可配置。
- 同步服务或短生命周期 stdio 进程断开，远端结果可能未知；不自动重放有副作用的调用。
- 取消区分平台停止等待和远端 `tasks/cancel` 确认。对端不支持取消时明确显示未确认。
- MCP sampling/elicitation 未对外开放。需要交互输入的远端任务提示在原服务处理；不会自动批准第三方请求。
- 工具定义变更需要重新授权；任务绑定数据哈希、schema 指纹和连接版本。

## 部署与认证

依赖固定于 `@modelcontextprotocol/sdk` 1.32.2。支持 Streamable HTTP 和受控 stdio；没有实现旧版 HTTP+SSE 兼容传输。SDK 的 Tasks 为实验性能力，已用固定版本进行互操作测试。

启动时自动执行迁移 `183_mcp.sql` 和 `184_mcp_oauth.sql`。配置项见 `.env.example`：

- `AUTO_R_MCP_ALLOWED_ORIGINS`：允许访问的确切外部服务来源；默认空，禁止任意服务器网络访问和跳转。
- `AUTO_R_MCP_OAUTH_ALLOWED_ORIGINS`：额外的授权／token／metadata 来源。OAuth 对端可动态注册，或在 `AUTO_R_MCP_OAUTH_CLIENTS` 配置预注册客户端；使用 PKCE S256、一次性 state 和加密令牌。
- `AUTO_R_MCP_PUBLIC_URL`：浏览器可访问的平台根地址，用于 OAuth 回调；本地默认 `http://localhost:4173`。
- `AUTO_R_MCP_BROWSER_ORIGINS`：可信浏览器访问来源。公网或本地 IP 部署时添加实际来源。
- `AUTO_R_MCP_STDIO_PRESETS`：管理员注册绝对命令路径、参数数组及必要环境变量；不继承模型 API 密钥，不启动 shell。stdio 在平台部署机器运行，不在访问者电脑运行。
- stdio 预注册不等于操作系统沙箱：仅注册可信代码；需要隔离不可信分析方法时，由管理员将服务部署在独立容器／主机并通过 HTTP 接入。
- `AUTO_R_MCP_SECRET_KEY`：可选 32 字节十六进制加密密钥，否则创建忽略的 `runtime/state/mcp-secret.key`，权限 0600。数据库和密钥一起备份。
- `AUTO_R_MCP_CONCURRENCY`：1–4，默认 2。同步调用时限和远端任务追踪时限分别配置。

平台按账号隔离项目与文献，平台管理员管理账号；账号用户在自己的工作空间内配置项目工具。MCP 外部令牌单独绑定项目、读写范围、过期日和撤销状态；任务成果还绑定调用令牌。平台不开放任意 SQL、文件系统路径、真实设备控制或任意命令安装。

## 测试与复现

```sh
npm run test:mcp
npm run test:mcp:integration
npm run build:web
npm run mcp:acceptance
```

集成测试创建并删除独立 `auto_r_mcp_test_*` 数据库，需要本地 PostgreSQL。实际 SDK 客户端和独立 HTTP／stdio 服务覆盖项目权限、只读拒绝、幂等、成果、撤销、OAuth PKCE、原生任务恢复和取消。

验收脚本使用独立临时数据库、上传目录和 4186 端口。运行前为 `mcp-test` 设置仅供本次使用的环境变量 `MCP_ACCEPTANCE_PASSWORD`（16–256 位），不要复用正式密码。脚本正常退出时清理临时库和文件；不要公开此测试实例。真实对话验收使用 `MCP_ACCEPTANCE_MODEL_PROBE=1 npm run mcp:acceptance`，会向已配置的模型服务发送测试请求。

示例数据 `tests/fixtures/mcp-experiments.csv` 有 5 行，其中 1 行产率缺失；有效 4 行，酸类均值 65、醇类均值 60。它用于数值验收，不能作为真实化学实验结果。

账号隔离：工具面板显示当前账号的 MCP 地址。原账号继续使用 `/mcp`；新注册账号使用 `/mcp/workspaces/<account-id>`，并在自己的面板中签发项目令牌。令牌不能在其他账号的地址中使用；停用账号会同时阻止浏览器及 MCP 访问，保留项目和文件。
