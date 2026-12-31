import test from 'node:test'
import assert from 'node:assert/strict'
import {checkFounder,fixture} from '../src/services/api.ts'
const base='https://demo.invalid'
const health={status:'ready',synthetic_only:true}
const login={access_token:'sample',token_type:'bearer',role:'founder',mode:'live'}
const founder={...fixture,mode:'live'}
function mock(t,...responses){
 const calls=[]
 t.mock.method(globalThis,'fetch',async (url,init)=>{
 calls.push([url,init])
 const body=responses.shift()
 return body instanceof Response?body:Response.json(body)
 })
 return calls
}
const logout=()=>new Response(null,{status:204})
test('health, seeded login, own empty profile and logout',async t=>{
 const calls=mock(t,health,login,founder,logout())
 assert.deepEqual(await checkFounder(base+'/','demo'),founder)
 assert.deepEqual(calls.map(([url,i])=>[url.slice(base.length),i.method??'GET']),[
 ['/health','GET'],['/api/v1/auth/login','POST'],['/api/v1/founder','GET'],['/api/v1/auth/session','DELETE']])
 assert.deepEqual(JSON.parse(calls[1][1].body),{username:'sunita',password:'demo'})
 for(const [,init] of calls.slice(2))assert.equal(init.headers.Authorization,'Bearer sample')
})
test('reject HTTP before sending anything',async t=>{
 const calls=mock(t)
 await assert.rejects(checkFounder('http://demo.invalid','demo'),/HTTPS/)
 assert.equal(calls.length,0)
})
test('never login to a non-synthetic backend',async t=>{
 const calls=mock(t,{...health,synthetic_only:false})
 await assert.rejects(checkFounder(base,'demo'),/HEALTH/)
 assert.equal(calls.length,1)
})
test('no fixture fallback on failed login',async t=>{
 mock(t,health,Response.json({error:{code:'UNAUTHENTICATED'}},{status:401}))
 await assert.rejects(checkFounder(base,'demo'),/UNAUTHENTICATED/)
})
test('reject replay in live mode and revoke session',async t=>{
 const calls=mock(t,health,login,fixture,logout())
 await assert.rejects(checkFounder(base,'demo'),/PROFILE/)
 assert.equal(calls.at(-1)[1].method,'DELETE')
})
import {signIn} from '../src/services/api.ts'
import {parseField,display} from '../src/services/facts.ts'
test('explicit rupees only, including Marathi digits',()=>{
 for(const value of ['', '1,2','-1','12.345','1e3','0','50 or 60'])assert.equal(parseField('price_paise',value),null)
 assert.equal(parseField('available_capital_paise','२००००'),2000000)
 assert.equal(parseField('price_paise','50.25'),5025)
 assert.equal(display('price_paise',null),'')
})
test('review does not write and stale confirmation fails',async t=>{
 const fields={price_paise:5000}
 const calls=mock(t,health,login,founder,{mode:'live',proposed_patch:fields,response_text:'Review'},new Response(null,{status:409}),{...founder,profile_revision:1,confirmed_fields:fields},logout())
 const client=await signIn(base,'demo')
 assert.deepEqual((await client.extract('50',0)).proposed_patch,fields)
 assert.equal(calls.length,4)
 await assert.rejects(client.confirm(fields,0),/STALE/)
 assert.deepEqual(JSON.parse(calls[4][1].body),{fields,expected_revision:0})
 assert.equal((await client.confirm(fields,0)).profile_revision,1)
 await client.logout()
})

import {example,readEstimate,readTasks,reviseFixture,sampleEstimate} from '../src/services/business.ts'
const scenario={...example,price_paise:6500}
test('reject missing costs, fractional volume, negative and zero price',()=>{
 assert.equal(parseField('materials_paise',''),null)
 assert.equal(parseField('labor_paise','0'),0)
 assert.equal(parseField('expected_units','३००'),300)
 assert.equal(parseField('expected_units','3.2'),null)
 assert.equal(parseField('fixed_cost_paise','-10'),null)
 assert.equal(parseField('price_paise','0'),null)
})
test('offline results match only the two approved scenarios',()=>{
 const loss=sampleEstimate({...example,price_paise:5000})
 assert.deepEqual([loss.unit_contribution_paise,loss.monthly_contribution_paise,loss.break_even_units],[-200,-60000,null])
 const r=sampleEstimate(scenario)
 assert.deepEqual([r.unit_contribution_paise,r.monthly_contribution_paise,r.margin_percent,r.operating_surplus_paise,r.break_even_units],[1300,390000,20,240000,116])
 assert.throws(()=>sampleEstimate({...scenario,expected_units:301}),/SAMPLE/)
 assert.throws(()=>sampleEstimate({...scenario,materials_paise:0}),/SAMPLE/)
})
test('saved fixture preserves P1 and restores price, volume and checklist',()=>{
 const original=reviseFixture(fixture,{price_paise:5000,product:'papad'})
 const saved=JSON.parse(JSON.stringify(reviseFixture(original,scenario,['batch'])))
 assert.equal(saved.profile_revision,2)
 assert.equal(saved.confirmed_fields.product,'papad')
 assert.equal(display('price_paise',saved.confirmed_fields.price_paise),'65')
 assert.equal(display('expected_units',saved.confirmed_fields.expected_units),'300')
 assert.deepEqual(saved.fixture_tasks,['batch'])
 assert.equal(original.confirmed_fields.price_paise,5000)
 assert.throws(()=>reviseFixture(founder,scenario),/MODE/)
})
const estimate={...sampleEstimate(scenario),profile_revision:0,mode:'live',currency:'INR'}
test('reject mismatched or malformed financial results',()=>{
 for(const patch of [{profile_revision:1},{currency:'USD'},{mode:'fixture'},{price_paise:50},{break_even_units:null},{unit_contribution_paise:1.5}]){
 assert.throws(()=>readEstimate({...estimate,...patch},scenario,0),/ESTIMATE/)
 }
})
test('live scenario, response and checklist use authenticated routes',async t=>{
 const task={id:'batch',title:'Test batch',why:'Check cost',timeframe:'Today',status:'pending'}
 const tasks={mode:'live',tasks:[task]}
 const calls=mock(t,health,login,founder,estimate,{mode:'live',text:'Review'},tasks,logout(),logout())
 const client=await signIn(base,'demo')
 assert.deepEqual(readEstimate(await client.analyze(scenario,0),scenario,0),estimate)
 assert.equal((await client.respond(scenario,0)).text,'Review')
 assert.deepEqual(readTasks(await client.tasks()),[task])
 assert.throws(()=>readTasks({...tasks,tasks:[task,task]}),/TASKS/)
 assert.throws(()=>client.updateTask('../founder','pending'),/TASK/)
 await client.updateTask('batch','completed')
 await client.logout()
 assert.deepEqual(calls.slice(3,7).map(([url,i])=>[url.slice(base.length+7),i.method??'GET']),[['/business/analyze','POST'],['/conversation/respond','POST'],['/tasks','GET'],['/tasks/batch','PATCH']])
 assert.deepEqual(JSON.parse(calls[3][1].body),{scenario,profile_revision:0})
 assert.deepEqual(JSON.parse(calls[6][1].body),{status:'completed'})
})

import {pilotExample, fixturePilot, checkPilot, checkSchemes, schemeExamples, creditExample} from '../src/services/capital.ts'
test('capital fixtures only support the documented pilot',()=>{
 const result=fixturePilot(pilotExample)
 assert.equal(result.advance_paise,325000)
 assert.equal(result.variable_cash_gap_paise,195000)
 assert.equal(result.remaining_gap_paise,95000)
 for(const key of Object.keys(pilotExample))assert.throws(()=>fixturePilot({...pilotExample,[key]:1}),/SAMPLE/)
 assert.throws(()=>checkPilot(result,pilotExample),/PILOT/)
 assert.throws(()=>checkSchemes(schemeExamples[0],creditExample),/SCHEME/)
})
test('capital posts confirmed revision and paise through authenticated session',async t=>{
 const pilot={...fixturePilot(pilotExample),mode:'live'}
 const scheme={...schemeExamples[0],mode:'live'}
 const calls=mock(t,health,login,founder,pilot,scheme,schemeExamples[0])
 const client=await signIn(base,'demo')
 assert.deepEqual(checkPilot(await client.pilot(pilotExample,0),pilotExample),pilot)
 assert.deepEqual(checkSchemes(await client.matchSchemes(creditExample,0),creditExample),[scheme])
 for(const [i,path,body] of [[3,'business/pilot',pilotExample],[4,'schemes/match',{loan_amount_paise:18000000}]]){
 const [url,init]=calls[i]
 assert.equal(String(url),base+'/api/v1/'+path)
 assert.equal(init.method,'POST')
 assert.ok(init.headers.Authorization)
 assert.deepEqual(JSON.parse(init.body),{...body,profile_revision:0})
 }
 await assert.rejects(client.matchSchemes(creditExample,0),/MODE/)
})
test('reject mismatched amount, unknown sources and invalid money, downgrade undated OPEN',()=>{
 const row={...schemeExamples[0],mode:'live',availability:'OPEN'}
 assert.equal(checkSchemes({mode:'live',schemes:[row]},creditExample)[0].availability,'UNVERIFIED')
 assert.throws(()=>checkSchemes(row,1),/SCHEME/)
 assert.throws(()=>checkSchemes({...row,source_ids:['unknown']},creditExample),/SCHEME/)
 assert.throws(()=>checkPilot({...fixturePilot(pilotExample),mode:'live',advance_paise:-1},pilotExample),/PILOT/)
})

test('document review and fresh PDF use the founder session', async t=>{
 const scan={scan_id:'s',document_type:'aadhaar',confirmation_state:'proposed',proposed_fields:{},mode:'live'}
 const fields={masked_reference:'XXXX XXXX 9012'}
 const pack={pack_id:'p',profile_revision:founder.profile_revision,mode:'live'}
 const calls=mock(t,health,login,founder,{mode:'live',documents:[]},scan,
   {...scan,confirmation_state:'confirmed',fields},pack,
   new Response('%PDF-demo',{headers:{'Content-Type':'application/pdf'}}))
 const client=await signIn(base,'demo')
 assert.deepEqual(await client.documents(),[])
 const row=await client.scan('aadhaar',new Blob(['demo']))
 const form=calls[4][1].body
 assert.equal(form.get('document_type'),'aadhaar')
 assert.equal(form.get('demo_acknowledged'),'true')
 assert.equal(form.get('image').size,4)
 await client.confirmDocument(row,fields)
 assert.deepEqual(JSON.parse(calls[5][1].body),{fields})
 assert.equal(new TextDecoder().decode(await client.readinessPack(founder.profile_revision)),'%PDF-demo')
 assert.equal(calls[7][0],base+'/api/v1/documents/packs/p/download')
 for(const [,init] of calls.slice(3))assert.equal(init.headers.Authorization,'Bearer '+login.access_token)
})

test('reject stale profile, changed scans and non-PDF bytes',async t=>{
 const pack={pack_id:'p',profile_revision:founder.profile_revision,mode:'live'}
 mock(t,health,login,founder,{...pack,profile_revision:999},pack,new Response(null,{status:409}),
   pack,new Response('bad',{headers:{'Content-Type':'application/pdf'}}))
 const client=await signIn(base,'demo')
 for(const code of [/STALE/,/STALE/,/PDF/])await assert.rejects(client.readinessPack(founder.profile_revision),code)
})

test('capital plan uses session and revision and rejects wrong account and stale writes', async t => {
 const plan={funding_need_paise:3000000,own_contribution_paise:1000000}
 const updated={...founder,profile_revision:1,confirmed_fields:plan}
 const calls=mock(t,health,login,founder,{profile_revision:0},updated,
    {...updated,founder_id:'other'},new Response(null,{status:409}))
 const client=await signIn(base,'demo')
 await client.capitalAssessment()
 assert.deepEqual(await client.saveCapitalPlan(plan,0),updated)
 assert.equal(calls[3][0],base+'/api/v1/capital/assessment')
 assert.equal(calls[4][0],base+'/api/v1/capital/plan')
 assert.deepEqual(JSON.parse(calls[4][1].body),{...plan,expected_revision:0})
 for(const [,init] of calls.slice(3)) assert.equal(init.headers.Authorization,'Bearer sample')
 await assert.rejects(client.saveCapitalPlan(plan,0),/PROFILE/)
 await assert.rejects(client.saveCapitalPlan(plan,0),{code:'STALE'})
})

test('guided answer and explanation send minimal scoped data',async t=>{
 const updated={...founder,profile_revision:1}
 const calls=mock(t,health,login,founder,updated,{text:'demo',provider:'local'})
 const client=await signIn(base,'demo')
 await client.answerFit('WEAVER_MUDRA','handloom_weaver',false,false,0)
 await client.explainFit('WEAVER_MUDRA',1,'hi')
 assert.deepEqual(JSON.parse(calls[3][1].body),{scheme_id:'WEAVER_MUDRA',rule:'handloom_weaver',answer:false,confirmed:true,consent:false,expected_revision:0})
 assert.deepEqual(JSON.parse(calls[4][1].body),{scheme_id:'WEAVER_MUDRA',expected_revision:1,language:'hi'})
 for(const [,init] of calls.slice(3)) assert.equal(init.headers.Authorization,'Bearer sample')
})
