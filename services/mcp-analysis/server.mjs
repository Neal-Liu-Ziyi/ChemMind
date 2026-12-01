#!/usr/bin/env node
import http from 'node:http';
import path from 'node:path';
import {existsSync, realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {Server} from '@modelcontextprotocol/sdk/server/index.js';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {ListToolsRequestSchema, CallToolRequestSchema} from '@modelcontextprotocol/sdk/types.js';
import {listTools, executeTool, toolResponse} from './lib/tools.mjs';
export {checkData} from './lib/analysis.mjs';
export {analysisTools} from './lib/tools.mjs';

export function analysisServer(options = {}) {
  const server = new Server({name: 'chemmind-example-analysis', version: '1.1.0'}, {capabilities: {tools: {}}});
  server.setRequestHandler(ListToolsRequestSchema, async () => ({tools: listTools(options)}));
  server.setRequestHandler(CallToolRequestSchema, async ({params}) => {
    try {
      const output = await executeTool(params.name, params.arguments, options);
      return toolResponse(output, params.arguments?.includeArtifacts || params.arguments?.includeDepiction);
    } catch (error) {
      return {isError: true, content: [{type: 'text', text: error.message}]};
    }
  });
  return server;
}

if (process.argv[1] && existsSync(process.argv[1]) && fileURLToPath(import.meta.url) === realpathSync(path.resolve(process.argv[1]))) {
  const flags = process.argv.slice(2);
  if (flags.some(flag => !['--http', '--chemistry', '--modeling', '--priority', '--optimization', '--help'].includes(flag))) throw new Error('Supported options: --http, --chemistry, --modeling, --priority, --optimization, --help');
  if (flags.includes('--help')) {
    console.log('chemmind-mcp [--chemistry] [--modeling] [--priority] [--optimization] [--http]\nDefault: stdio. --http listens on 127.0.0.1:MCP_EXAMPLE_PORT (default 4181), /mcp.');
  } else {
    const options = {chemistry: flags.includes('--chemistry'), modeling: flags.includes('--modeling'), priority: flags.includes('--priority'), optimization: flags.includes('--optimization')};
    if (flags.includes('--http')) {
      const port = Number(process.env.MCP_EXAMPLE_PORT || 4181);
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('MCP_EXAMPLE_PORT must be an integer between 1 and 65535.');
      http.createServer(async (request, response) => {
        if (request.url !== '/mcp') { response.writeHead(404); response.end(); return; }
        const server = analysisServer(options);
        const transport = new StreamableHTTPServerTransport({sessionIdGenerator: undefined, enableJsonResponse: true});
        response.on('close', () => void server.close());
        try {
          await server.connect(transport);
          await transport.handleRequest(request, response);
        } catch (error) {
          console.error(error.message);
          if (!response.headersSent) response.writeHead(500);
          response.end();
          await server.close();
        }
      }).listen(port, '127.0.0.1', () => console.error(`ChemMind MCP listening on 127.0.0.1:${port}`));
    } else await analysisServer(options).connect(new StdioServerTransport());
  }
}
