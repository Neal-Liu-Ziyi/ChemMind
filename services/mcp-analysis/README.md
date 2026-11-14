# 实验室 MCP 分析服务模板

`server.mjs` 是独立服务进程，默认 stdio，也支持本机 Streamable HTTP：

```sh
node services/mcp-analysis/server.mjs
MCP_EXAMPLE_PORT=4181 node services/mcp-analysis/server.mjs --http
```

平台已注册保留的 `local-analysis` 启动配置，可在项目页一键启用 `check_data` 和 `analyze_yields` 及对话调用；`example-analysis` 保留用于兼容和独立演示。环境配置不能覆盖 `local-analysis`。示例 HTTP 只监听回环地址，没有认证，不应直接暴露公网。

接入自己的方法无需修改平台核心代码：

1. 创建独立 MCP 服务，用官方 SDK 声明工具名、描述和 JSON Schema。
2. 输入优先采用明确参数和 `rows` 数组。平台在授权后注入项目数据；外部服务不能直接读取平台数据库或任意文件路径。
3. Python/R 方法可在你自己的服务中调用固定脚本；本项目 Python 使用 `/Users/example/miniforge3/envs/autoresearch/bin/python`。不要通过用户参数执行 shell 命令。
4. 返回 `structuredContent`，同时提供文本 `content`。声明 `outputSchema` 时必须符合它。结果建议包含方法／软件版本、单位、行数、排除原因、参数和限制。
5. 文件通过 MCP 嵌入资源传回，例如 `{type:'resource',resource:{uri:'memory://summary.csv',mimeType:'text/csv',text:'group,mean\nacid,65'}}`。二进制用 `blob` base64。平台会保存可下载副本及哈希。
6. 将远程来源添加到 `AUTO_R_MCP_ALLOWED_ORIGINS`，或注册新 stdio preset，然后在平台保存连接、发现并授权工具。

stdio 配置示例（部署管理员设置，重启生效）：

```json
{
  "lab-analysis": {
    "command": "/absolute/path/to/node",
    "args": ["/absolute/path/to/lab-mcp/server.mjs"],
    "env": {"LAB_MODEL_DIR": "/absolute/path/to/models"}
  }
}
```

长期后台计算建议提供原生 MCP Tasks，并在服务端持久化任务 ID 和结果。平台重连后按 ID 查询，不能替你恢复已经丢失的服务端状态。普通同步服务同样可用，但中断后不会自动重放计算。

完整配置、权限及兼容边界见 [双向 MCP 文档](../../docs/mcp.md)。
