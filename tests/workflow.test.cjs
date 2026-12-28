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
