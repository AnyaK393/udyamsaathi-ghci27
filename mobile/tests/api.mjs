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
