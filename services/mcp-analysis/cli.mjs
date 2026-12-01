#!/usr/bin/env node
import path from 'node:path';
import {existsSync, realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {readInput, readRows, writeArtifacts} from './lib/io.mjs';
import {executeTool, listTools} from './lib/tools.mjs';

const help = `ChemMind standalone tools (Node >=20.19)
  chemmind-tools check --input data.csv [--format csv|json] [--language en|zh] [--out-dir results]
  chemmind-tools analyze --input data.csv --group class --value yield --unit percent|fraction|numeric [--language en|zh] [--out-dir results]
  chemmind-tools call --tool TOOL_NAME --input arguments.json [--language en|zh] [--out-dir results]
  chemmind-tools describe --tool TOOL_NAME
  chemmind-tools list

JSON data input is an array of rows. CSV requires unique column headers.
Output is JSON on stdout; --out-dir also writes artifacts without overwriting files.
The CLI defaults to English; the MCP server preserves the platform's Chinese default.
No platform account, database, model API key or network connection is needed at runtime.
`;

export async function main(argv = process.argv.slice(2)) {
  if (!argv.length || argv.includes('--help')) { process.stdout.write(help); return; }
  const [command, ...flags] = argv;
  if (command === 'list') {
    if (flags.length) throw new Error('list does not accept additional arguments.');
    process.stdout.write(JSON.stringify(listTools({chemistry: true, modeling: true, priority: true, optimization: true}), null, 2) + '\n');
    return;
  }
  if (command === 'describe') {
    if (flags.length !== 2 || flags[0] !== '--tool' || !flags[1] || flags[1].startsWith('--')) throw new Error('describe requires exactly --tool TOOL_NAME.');
    const tool = listTools({chemistry: true, modeling: true, priority: true, optimization: true}).find(item => item.name === flags[1]);
    if (!tool) throw new Error(`Unknown tool: ${flags[1]}`);
    process.stdout.write(JSON.stringify(tool, null, 2) + '\n');
    return;
  }
  const allowed = {
    check: ['input', 'format', 'language', 'out-dir'],
    analyze: ['input', 'format', 'group', 'value', 'unit', 'language', 'out-dir'],
    call: ['input', 'tool', 'language', 'out-dir'],
  }[command];
  if (!allowed) throw new Error(`Unknown command: ${command}. Use --help.`);
  const options = {};
  for (let index = 0; index < flags.length; index += 2) {
    const key = flags[index].replace(/^--/, '');
    if (!flags[index].startsWith('--') || !allowed.includes(key) || Object.hasOwn(options, key) || !flags[index + 1] || flags[index + 1].startsWith('--')) throw new Error(`Invalid, duplicate or missing option: ${flags[index]}`);
    options[key] = flags[index + 1];
  }
  if (!options.input) throw new Error('--input is required.');
  let name, args;
  if (command === 'call') {
    if (!options.tool) throw new Error('--tool is required.');
    name = options.tool;
    args = JSON.parse(await readInput(options.input));
    if (!args || Array.isArray(args) || typeof args !== 'object') throw new Error('Tool arguments must be a JSON object.');
    args.language = options.language ?? args.language ?? 'en';
  } else {
    args = {rows: await readRows(options.input, options.format, options.language ?? 'en'), language: options.language ?? 'en'};
    name = command === 'check' ? 'check_data' : 'analyze_yields';
    if (command === 'analyze') {
      if (!options.group || !options.value || !options.unit) throw new Error('analyze requires --group, --value and --unit.');
      Object.assign(args, {groupColumn: options.group, valueColumn: options.value, unit: options.unit});
    }
  }
  const output = await executeTool(name, args, {chemistry: true, modeling: true, priority: true, optimization: true});
  if (options['out-dir']) await writeArtifacts(options['out-dir'], output.files);
  process.stdout.write(JSON.stringify(output.result, null, 2) + '\n');
}

if (process.argv[1] && existsSync(process.argv[1]) && fileURLToPath(import.meta.url) === realpathSync(path.resolve(process.argv[1]))) {
  main().catch(error => { console.error(`ChemMind: ${error.message}`); process.exitCode = 1; });
}
