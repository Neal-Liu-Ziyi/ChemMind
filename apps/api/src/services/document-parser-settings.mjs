import os from 'node:os';
import path from 'node:path';

// Pure configuration: reading runtime paths must not initialize a database pool.
export function documentParserSettings(){return {enabled:process.env.AUTO_R_ENABLE_DOCUMENT_STRUCTURE==='true',python:process.env.AUTO_R_PYTHON_EXECUTABLE||path.join(os.homedir(),'miniforge3/envs/autoresearch/bin/python'),modelCache:process.env.AUTO_R_DOCLING_MODEL_CACHE||(process.platform==='darwin'?'/Users/Shared/AutoR/docling/cache':'/opt/auto-r/docling/cache')};}
