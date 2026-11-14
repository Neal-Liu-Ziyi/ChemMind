// Reference MCP service. Uses stdio by default; optional loopback HTTP for integration.
import http from 'node:http';
import {Server} from '@modelcontextprotocol/sdk/server/index.js';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {ListToolsRequestSchema,CallToolRequestSchema} from '@modelcontextprotocol/sdk/types.js';
import {analyzeRows} from '../../apps/api/src/services/mcp-analysis.mjs';
import {validateRows,validateSchema,digest} from '../../apps/api/src/services/mcp-policy.mjs';
export function checkData(rows){
 validateRows(rows);
 const columns=[...new Set(rows.flatMap(Object.keys))];
 return {totalRows:rows.length,columns,missingCells:rows.reduce((count,row)=>count+columns.filter(key=>!Object.hasOwn(row,key)||row[key]===null||typeof row[key]==='string'&&!row[key].trim()).length,0),duplicateRows:rows.length-new Set(rows.map(digest)).size};
}
export const analysisTools=[{name:'analyze_yields',description:'Describe experimental values grouped by a selected column. No causal claims or significance testing.',inputSchema:{type:'object',properties:{rows:{type:'array',minItems:1,maxItems:20000,items:{type:'object'}},groupColumn:{type:'string'},valueColumn:{type:'string'},unit:{type:'string',enum:['percent','fraction','numeric']}},required:['rows','groupColumn','valueColumn','unit'],additionalProperties:false}},{name:'check_data',description:'Count data rows, missing cells and duplicate rows without dropping data.',inputSchema:{type:'object',properties:{rows:{type:'array',minItems:1,maxItems:20000,items:{type:'object'}}},required:['rows'],additionalProperties:false}}];
export function analysisServer(){const s=new Server({name:'chemmind-example-analysis',version:'1.0.0'},{capabilities:{tools:{}}});s.setRequestHandler(ListToolsRequestSchema,async()=>({tools:analysisTools}));s.setRequestHandler(CallToolRequestSchema,async({params})=>{try{const tool=analysisTools.find(t=>t.name===params.name);if(!tool)throw new Error('Unknown tool');validateSchema(tool.inputSchema,params.arguments);const {rows}=params.arguments;validateRows(rows);const output=tool.name==='analyze_yields'?analyzeRows(rows,params.arguments):checkData(rows);return {content:[{type:'text',text:JSON.stringify(output)}],structuredContent:output};}catch(e){return {isError:true,content:[{type:'text',text:e.message}]};}});return s;}
if(process.argv.includes('--http')){const port=Number(process.env.MCP_EXAMPLE_PORT||4181);http.createServer(async(req,res)=>{if(req.url!=='/mcp'){res.writeHead(404);return res.end();}const s=analysisServer(),t=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});res.on('close',()=>void s.close());await s.connect(t);await t.handleRequest(req,res);}).listen(port,'127.0.0.1',()=>console.error(`Example MCP listening on 127.0.0.1:${port}`));}
else if(process.argv[1]&&new URL(import.meta.url).pathname===process.argv[1])await analysisServer().connect(new StdioServerTransport());
