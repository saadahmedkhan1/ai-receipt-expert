// Offline tests against the JavaScript embedded in the exported workflow.
// Run: node --test tests/workflow.test.cjs
// No credentials or external service calls; all fixtures are synthetic.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const workflow=JSON.parse(fs.readFileSync(path.join(__dirname,'..','n8n-workflow-blueprint.json'),'utf8'));
const byName=name=>{const n=workflow.nodes.find(n=>n.name===name);assert.ok(n,name);return n};
const run=(name,json,linked={})=>new Function('$json','$',byName(name).parameters.jsCode)(json,key=>{assert.ok(Object.hasOwn(linked,key),'Missing mock link: '+key);return {item:{json:linked[key]}}}).json;
const targets=name=>(workflow.connections[name]?.main||[]).flat().map(x=>x.node);
test('export inactive, credentials absent, graph references valid',()=>{assert.equal(workflow.active,false);assert.ok(workflow.nodes.every(n=>!n.credentials));const names=new Set(workflow.nodes.map(n=>n.name));assert.equal(names.size,workflow.nodes.length);for(const [name,out] of Object.entries(workflow.connections)){assert.ok(names.has(name));for(const edges of out.main)for(const edge of edges)assert.ok(names.has(edge.node))}});
const fixture={Date:'2026-12-28',Vendor:'Synthetic Market',Category:'Groceries',Amount:'12.34',Currency:'EUR',Source:'Card',Notes:null,Product:'Apples'};
const receipt=(x=fixture,id='file_1')=>run('Validate Receipt',{output:[{content:[{text:JSON.stringify(x)}]}]},{'Google Drive Trigger':{id}});
const raw=(text,id='file_1')=>run('Validate Receipt',{output:[{content:[{text}]}]},{'Google Drive Trigger':{id}});
const ocr=json=>run('Validate OCR',json);
test('receipt writes by file ID and archives only after write',()=>{const sheet=byName('Append or update row in sheet');assert.deepEqual(sheet.parameters.columns.matchingColumns,['Receipt ID']);assert.deepEqual(targets('Validate Receipt'),['Append or update row in sheet']);assert.deepEqual(targets('Append or update row in sheet'),['Move file']);assert.equal(byName('HTTP Request').parameters.genericAuthType,'httpQueryAuth');assert.equal(byName('HTTP Request').parameters.queryParameters,undefined)});
test('normal receipt preserves date, amount and identity',()=>{const r=receipt();assert.equal(r.receiptId,'file_1');assert.equal(r.parsed.Amount,12.34);assert.equal(r.parsed.Date,'2026-12-28');assert.equal(r.parsed.Notes,'')});
test('same receipt ID stable; identical product separate file IDs',()=>{assert.equal(receipt(fixture,'file_1').receiptId,receipt(fixture,'file_1').receiptId);assert.notEqual(receipt(fixture,'file_1').receiptId,receipt(fixture,'file_2').receiptId)});
test('accepts leap date and zero amount',()=>{assert.equal(receipt({...fixture,Date:'2024-02-29',Amount:0}).parsed.Amount,0)});
for(const date of [null,'','2026-02-30','2026-13-01','28/12/2026'])test('reject invalid date '+String(date),()=>assert.throws(()=>receipt({...fixture,Date:date})));
for(const amount of [null,-1,'12,34','NaN','1.234',1e13])test('reject invalid amount '+String(amount),()=>assert.throws(()=>receipt({...fixture,Amount:amount})));
for(const [field,value] of [['Vendor',null],['Vendor',' '],['Currency','eur'],['Currency',null],['Category','Unknown'],['Notes',12]])test('reject invalid '+field+' '+String(value),()=>assert.throws(()=>receipt({...fixture,[field]:value})));
test('malformed structured output rejected',()=>{for(const t of ['not JSON','[]','null','{}'])assert.throws(()=>raw(t));assert.throws(()=>receipt(fixture,''));assert.throws(()=>receipt(fixture,'file/path'))});
test('formula-like fields neutralized',()=>{for(const prefix of ['=','+','-','@'])assert.equal(receipt({...fixture,Vendor:prefix+'text'}).parsed.Vendor,"'"+prefix+'text')});
test('OCR accepts full and fallback text',()=>{assert.equal(ocr({responses:[{fullTextAnnotation:{text:'Receipt text'}}]}).ocrText,'Receipt text');assert.equal(ocr({responses:[{textAnnotations:[{description:'Fallback text'}]}]}).ocrText,'Fallback text')});
test('OCR failure and empty/oversized input rejected',()=>{for(const input of [{},{responses:[{error:{code:7}}]},{responses:[{fullTextAnnotation:{text:'  '}}]},{responses:[{fullTextAnnotation:{text:'x'.repeat(40001)}}]}])assert.throws(()=>ocr(input))});
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
const binary=async(items,buffers)=>new AsyncFunction('$input',byName('Code in JavaScript').parameters.jsCode).call({helpers:{getBinaryDataBuffer:async(i,key)=>{assert.equal(key,'data');return buffers[i]}}},{all:()=>items});
const image={binary:{data:{mimeType:'image/png'}}};
test('multi-image conversion preserves item pairing',async()=>{const result=await binary([image,image],[Buffer.from('a'),Buffer.from('b')]);assert.equal(result.length,2);assert.equal(result[0].json.requests[0].image.content,'YQ==');assert.equal(result[1].json.requests[0].image.content,'Yg==');assert.deepEqual(result[1].pairedItem,{item:1})});
test('binary missing, unsupported or empty/oversized rejected',async()=>{await assert.rejects(binary([{}],[]));await assert.rejects(binary([{binary:{data:{mimeType:'application/pdf'}}}],[Buffer.from('a')]));await assert.rejects(binary([image],[Buffer.alloc(0)]));await assert.rejects(binary([image],[Buffer.alloc(10*1024*1024+1)]))});
// Simulated integration: actual Code-node functions, in-memory Drive/Sheets effects.
// This does not execute the n8n engine or contact any provider.
async function simulateReceipt(input,state){
 await binary([image],[Buffer.from('synthetic image')]);
 ocr(input.ocr);
 const validated=raw(input.model,input.id);
 if(input.sheetFailure)throw new Error('simulated sheet failure');
 state.rows.set(validated.receiptId,validated.parsed);
 state.archives.push(validated.receiptId);
 return validated;
}
const mockReceipt=(id,changes={})=>({id,ocr:{responses:[{fullTextAnnotation:{text:'Synthetic Market / Total EUR 12.34'}}]},model:JSON.stringify(fixture),...changes});
const newLedger=()=>({rows:new Map(),archives:[]});
test('mock pipeline: separate files and repeated receipt upsert',async()=>{const s=newLedger();await simulateReceipt(mockReceipt('file_1'),s);await simulateReceipt(mockReceipt('file_2'),s);await simulateReceipt(mockReceipt('file_1'),s);assert.equal(s.rows.size,2);assert.equal(s.rows.get('file_1').Amount,12.34);assert.deepEqual(s.archives,['file_1','file_2','file_1'])});
test('mock pipeline: bad OCR or model response prevents all writes',async()=>{const s=newLedger();await assert.rejects(simulateReceipt(mockReceipt('file_1',{ocr:{responses:[{error:{code:7}}]}}),s));await assert.rejects(simulateReceipt(mockReceipt('file_2',{model:'not JSON'}),s));assert.equal(s.rows.size,0);assert.deepEqual(s.archives,[])});
test('mock pipeline: failed sheet write never archives',async()=>{const s=newLedger();await assert.rejects(simulateReceipt(mockReceipt('file_1',{sheetFailure:true}),s),/simulated sheet failure/);assert.equal(s.rows.size,0);assert.deepEqual(s.archives,[])});

test('current n8n export has no high-confidence literal secret patterns',()=>{
 const text=JSON.stringify(workflow);
 assert.ok(!/(?:AIza[0-9A-Za-z_-]{35}|sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|xox[baprs]-[A-Za-z0-9-]{15,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----)/.test(text),'Potential secret detected; inspect without printing it');
 for(const n of workflow.nodes){assert.ok(!n.credentials);for(const section of ['headerParameters','queryParameters','bodyParameters'])for(const p of n.parameters?.[section]?.parameters||[]){if(/^(?:x-api-key|x-apikey|key|api[_-]?key|authorization|access[_-]?token|password|secret)$/i.test(p.name||''))assert.ok(!p.value || /^(?:YOUR_|REPLACE_|PLACEHOLDER)/i.test(p.value),'Unexpected credential parameter')}}
});
// Make blueprint configuration only; not a Make.com import/runtime test.
test('Make review blueprint has placeholder resources, raw writes, and no saved connection bindings',()=>{
 const make=JSON.parse(fs.readFileSync(path.join(__dirname,'..','make-blueprint.json'),'utf8'));
 assert.deepEqual(make.flow.map(n=>n.id),[15,11,12,16,17,18,19]);
 assert.ok(make.flow.every(n=>!Object.hasOwn(n.parameters||{},'__IMTCONN__')));
 const node=id=>make.flow.find(n=>n.id===id);
 assert.equal(node(15).parameters.folderId,'YOUR_INPUT_FOLDER_ID');
 assert.equal(node(19).mapper.folderId,'YOUR_ARCHIVE_FOLDER_ID');
 assert.equal(node(18).mapper.spreadsheetId,'YOUR_SPREADSHEET_ID');
 assert.equal(node(18).mapper.sheetId,'YOUR_SHEET_NAME');
 assert.equal(node(17).parameters.type,'YOUR_JSON_DATA_STRUCTURE');
 assert.equal(node(18).mapper.valueInputOption,'RAW');
 assert.ok(!/(?:AIza[0-9A-Za-z_-]{35}|sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|xox[baprs]-[A-Za-z0-9-]{15,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----)/.test(JSON.stringify(make)),'Potential secret detected; inspect without printing it');
});
// Interview-friendly trace: the code runs against synthetic data only.
test('synthetic demo: recover from write failure without duplicate ledger rows',async t=>{
 const state=newLedger(); const input=mockReceipt('demo_receipt');
 await assert.rejects(simulateReceipt({...input,sheetFailure:true},state),/simulated sheet failure/);
 assert.equal(state.rows.size,0); assert.equal(state.archives.length,0);
 const result=await simulateReceipt(input,state); await simulateReceipt(input,state);
 assert.equal(state.rows.size,1); assert.equal(result.parsed.Amount,12.34);
 t.diagnostic(JSON.stringify({fixture:'synthetic only',firstAttempt:'write rejected; no archive',retry:{id:result.receiptId,amount:result.parsed.Amount,currency:result.parsed.Currency},ledgerRows:state.rows.size,archiveAttempts:state.archives.length,externalCalls:0}));
});
// Evaluate the actual exported Make filter regexes against synthetic bundles.
// This models AND/OR and text pattern matching only, not the Make execution engine.
const makeReview=JSON.parse(fs.readFileSync(path.join(__dirname,'..','make-blueprint.json'),'utf8'));
const makeNode=id=>makeReview.flow.find(n=>n.id===id);
const matchesMakeFilter=(filter,bundle)=>filter.conditions.some(group=>group.every(condition=>{
 assert.equal(condition.o,'text:pattern:ci');
 assert.ok(Object.hasOwn(bundle,condition.a),'Missing synthetic mapping '+condition.a);
 return new RegExp(condition.b,'i').test(String(bundle[condition.a]??''));
}));
const makeFixture={'{{17.Date}}':'2026-12-28','{{17.Amount}}':'12.34','{{17.Currency}}':'EUR','{{17.Vendor}}':'Synthetic Market','{{17.Category}}':'Groceries','{{15.id}}':'demo_receipt_1'};
test('Make filter guards extraction and sheet write with mapped data',()=>{
 const ai=makeNode(16),sheet=makeNode(18);
 assert.equal(ai.mapper.response_format,'json_object');
 assert.equal(sheet.mapper.values['8'],'{{15.id}}');
 assert.equal(sheet.mapper.valueInputOption,'RAW');
 assert.equal(makeReview.metadata.scenario.sequential,true);
 assert.deepEqual(makeReview.flow.map(n=>n.id),[15,11,12,16,17,18,19]);
 assert.equal(makeNode(19).mapper.file,'{{11.id}}');
 assert.ok(matchesMakeFilter(ai.filter,{'{{12.fullTextAnnotation.text}}':'Synthetic receipt total 12.34 EUR'}));
 for(const val of [null,'','   ','x'.repeat(40001)])assert.equal(matchesMakeFilter(ai.filter,{'{{12.fullTextAnnotation.text}}':val}),false);
 assert.ok(matchesMakeFilter(sheet.filter,makeFixture));
 for(const [field,values] of Object.entries({'{{17.Date}}':[null,'2026-13-01','28/12/2026'],'{{17.Amount}}':[null,'-1','1,99','1.234','1e9'],'{{17.Currency}}':[null,'EU','123'],'{{17.Vendor}}':[null,'','  ','null'],'{{17.Category}}':[null,'Unknown'],'{{15.id}}':[null,'','../bad']})){for(const value of values)assert.equal(matchesMakeFilter(sheet.filter,{...makeFixture,[field]:value}),false,field+' was not rejected')};
});
