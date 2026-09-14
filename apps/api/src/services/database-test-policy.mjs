export function assertTestDatabaseTarget(connectionString,env=process.env){
 if(!['RUN_CHAT_DATABASE_TESTS','RUN_DATABASE_TESTS','RUN_PGVECTOR_TESTS','RUN_REAL_PADDLE_OCR_TESTS'].some(key=>env[key]==='1'))return;
 let name;try{name=new URL(connectionString).pathname.slice(1);}catch{}
 if(connectionString!==env.DATABASE_URL||!/^auto_r_[a-z0-9_]+_(?:\d{13}|[a-f0-9]{16})$/.test(name||''))throw new Error('Database tests require the generated isolated database before repository imports. Refusing the default, admin or stale database connection.');
}
