import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseEnv} from 'node:util';
import {createScholarlyApiSettings,normalizeScholarlyInput,SCHOLARLY_REFERENCES} from '../src/services/scholarly-api-settings.mjs';
import {handleProviderSettings} from '../src/routes/provider-settings-routes.mjs';

function fixture(t,fetcher,options={}){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'auto-r-scholarly-settings-'));
 t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const environment={AUTO_R_WORKSPACE_CHILD:'1',AUTO_R_USER_SETTINGS_DIR:directory};
 return {
  directory,
  environment,
  service:createScholarlyApiSettings({directory,environment,fetcher,allowHostFallbacks:false,applyLive:true,...options})
 };
}

test('scholarly API settings persist per-user secrets atomically, apply live, redact keys and support clearing',t=>{
 const {directory,environment,service}=fixture(t);
 const initial=service.status();
 assert.equal(initial.googleScholar.configured,false);
 assert.equal(initial.openAlex.configured,false);
 assert.equal(initial.unpaywall.configured,false);
 assert.equal(initial.restartRequired,false);

 const saved=service.save({
  revision:initial.revision,
  googleScholarApiKey:'serp-secret-123',
  openAlexApiKey:'openalex-secret-456',
  unpaywallEmail:'researcher@univ.edu'
 });
 assert.equal(saved.googleScholar.configured,true);
 assert.equal(saved.openAlex.configured,true);
 assert.equal(saved.unpaywall.configured,true);
 assert.ok(!JSON.stringify(saved).includes('serp-secret-123'));
 assert.ok(!JSON.stringify(saved).includes('openalex-secret-456'));
 assert.ok(!JSON.stringify(saved).includes('researcher@univ.edu'));

 assert.equal(environment.SCHOLARLY_GOOGLE_SCHOLAR_API_KEY,'serp-secret-123');
 assert.equal(environment.SCHOLARLY_GOOGLE_SCHOLAR_CREDENTIAL_REF,SCHOLARLY_REFERENCES.googleScholar);
 assert.equal(environment.SCHOLARLY_OPENALEX_API_KEY,'openalex-secret-456');
 assert.equal(environment.SCHOLARLY_OPENALEX_CREDENTIAL_REF,SCHOLARLY_REFERENCES.openAlex);
 assert.equal(environment.SCHOLARLY_UNPAYWALL_EMAIL,'researcher@univ.edu');
 assert.equal(environment.SCHOLARLY_UNPAYWALL_EMAIL_CREDENTIAL_REF,SCHOLARLY_REFERENCES.unpaywall);

 const filename=path.join(directory,'.env');
 assert.equal(fs.statSync(filename).mode&0o777,0o600);
 const parsed=parseEnv(fs.readFileSync(filename,'utf8'));
 assert.equal(parsed.SCHOLARLY_GOOGLE_SCHOLAR_API_KEY,'serp-secret-123');

 // Blank inputs retain existing saved credentials; explicit clear removes only the selected credential.
 const cleared=service.save({
  revision:saved.revision,
  googleScholarApiKey:'',
  openAlexApiKey:'',
  unpaywallEmail:'',
  clearOpenAlex:true
 });
 assert.equal(cleared.googleScholar.configured,true);
 assert.equal(cleared.openAlex.configured,false);
 assert.equal(cleared.unpaywall.configured,true);
 assert.equal(environment.SCHOLARLY_OPENALEX_API_KEY,undefined);
 assert.equal(environment.SCHOLARLY_OPENALEX_CREDENTIAL_REF,undefined);
 assert.equal(environment.SCHOLARLY_GOOGLE_SCHOLAR_API_KEY,'serp-secret-123');
});

test('isolated user workspace ignores host fallback files and rejects config injection',t=>{
 const {directory,service}=fixture(t);
 fs.writeFileSync(path.join(directory,'google_scholar_key.txt'),'host-fallback-key\n');
 assert.equal(service.status().googleScholar.configured,false);
 assert.throws(()=>normalizeScholarlyInput({googleScholarApiKey:'bad\nINJECT=1'}));
 assert.throws(()=>normalizeScholarlyInput({openAlexApiKey:'bad"quote'}));
 assert.throws(()=>normalizeScholarlyInput({unpaywallEmail:'not-an-email'}));
});

test('scholarly API connectivity checks probe Google Scholar, OpenAlex and Unpaywall without leaking secrets',async t=>{
 const requests=[];
 const {service}=fixture(t,async(url,options)=>{
  requests.push({url,options});
  if(url.startsWith('https://serpapi.com/search'))return Response.json({organic_results:[{title:'Catalysis'}]});
  if(url.startsWith('https://api.openalex.org/works'))return Response.json({results:[{id:'W1'}]});
  if(url.startsWith('https://api.unpaywall.org/v2/'))return Response.json({doi:'10.1038/nature12373'});
  return new Response('unexpected',{status:500});
 });
 const rev=service.status().revision;
 const scholar=await service.check({revision:rev,provider:'google-scholar',googleScholarApiKey:'serp-test-999'});
 assert.equal(scholar.ok,true);
 assert.equal(scholar.saveRequired,true);
 assert.ok(!JSON.stringify(scholar).includes('serp-test-999'));

 const openalex=await service.check({revision:rev,provider:'openalex',openAlexApiKey:'oa-test-999'});
 assert.equal(openalex.ok,true);
 assert.equal(requests[1].options.headers.Authorization,'Bearer oa-test-999');

 const unpaywall=await service.check({revision:rev,provider:'unpaywall',unpaywallEmail:'chem@lab.org'});
 assert.equal(unpaywall.ok,true);
 assert.match(requests[2].url,/email=chem%40lab\.org/);

 const failing=fixture(t,async()=>new Response('secret-serp-error',{status:401}));
 await assert.rejects(
  failing.service.check({revision:failing.service.status().revision,provider:'google-scholar',googleScholarApiKey:'bad-key'}),
  error=>/SerpApi 认证未通过/.test(error.message)&&!error.message.includes('secret-serp-error')&&!error.message.includes('bad-key')
 );
});

test('scholarly API route enforces same-origin protection and redacts credentials',async t=>{
 const {service}=fixture(t);
 let code,body;
 const res={writeHead:v=>{code=v;},end:v=>{body=JSON.parse(v);}};
 const req={
  method:'POST',
  headers:{host:'localhost:4173',origin:'https://attacker.example','content-type':'application/json'},
  async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify({revision:service.status().revision,googleScholarApiKey:'k1'}));}
 };
 await handleProviderSettings(req,res,new URL('http://localhost/api/settings/scholarly-apis'),undefined,service);
 assert.equal(code,403);
 req.headers.origin='http://localhost:4173';
 await handleProviderSettings(req,res,new URL('http://localhost/api/settings/scholarly-apis'),undefined,service);
 assert.equal(code,200);
 assert.equal(body.googleScholar.configured,true);
 assert.equal(body.googleScholarApiKey,undefined);
});
