import test from "node:test";
import assert from "node:assert/strict";
import {
  directoryProfiles,
  fixture,
  signIn,
  whatsappDraft,
  demoDirectory,
  withRequestStatus,
} from "../src/services/api.ts";

test("directory strips contact data and excludes implicit consent", () => {
  const p = {
    id: "opaque",
    role: "mentor",
    opted_in: true,
    email: "hidden",
    phone: "hidden",
    address: "hidden",
  };
  assert.deepEqual(
    directoryProfiles({
      mode: "live",
      profiles: [
        p,
        p,
        null,
        { ...p, id: "b", opted_in: "true" },
        { ...p, id: "c", opted_in: false },
        { ...p, id: "d", opted_in: undefined },
      ],
    }),
    [{ id: "opaque", role: "mentor" }, { id: "d", role: "mentor" }],
  );
  assert.throws(
    () => directoryProfiles({ mode: "fixture", profiles: [p] }),
    /DIRECTORY/,
  );
  assert.deepEqual(
    demoDirectory.map((p) => p.role),
    ["supplier", "mentor"],
  );
});

test("WhatsApp requires explicit consent and acceptance and sets only text", () => {
  const message = "नमस्कार! &phone=hidden #?";
  for (const pair of [
    [false, false],
    [false, true],
    [true, false],
  ])
    assert.throws(() => whatsappDraft(message, ...pair), /CONSENT/);
  assert.equal(
    whatsappDraft(message, true, true),
    "whatsapp://send?text=" + encodeURIComponent(message),
  );
});

test("accepted introductions remain visible after the business category changes", () => {
  const saved = { intro_id: "intro-1", recipient_id: "supplier-1", sender_id: "founder-1", status: "ACCEPTED", can_handoff: true, other_profile: { id: "supplier-1", role: "supplier", display_name: "Earlier supplier" } };
  assert.deepEqual(withRequestStatus([], [saved]), [{ ...saved.other_profile, intro_id: "intro-1", can_handoff: true, status: "accepted" }]);
});

test("authenticated requests reject missing consent and mismatched approvals", async (t) => {
  const calls = [];
  const responses = [
    { status: "ready", synthetic_only: true },
    {
      mode: "live",
      role: "founder",
      token_type: "bearer",
      access_token: "demo",
    },
    { ...fixture, mode: "live" },
    { mode: "live", profiles: [{ id: "a", role: "supplier", display_name: "Demo supplier" }] },
    { mode: "live", intro_id: "intro-1", recipient_id: "a", status: "PENDING" },
    { mode: "live", intro_id: "intro-2", recipient_id: "b", status: "ACCEPTED" },
    { mode: "live", intro_id: "intro-1", recipient_id: "a", status: "ACCEPTED" },
  ];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push([url, init]);
    return Response.json(responses.shift());
  });
  const client = await signIn("https://demo.invalid", "demo");
  const [profile] = await client.directory();
  await assert.rejects(
    client.requestIntroduction(profile.id, false),
    /CONSENT/,
  );
  assert.equal(calls.length, 4);
  assert.equal((await client.requestIntroduction(profile.id, true)).status, "PENDING");
  assert.equal(calls[3][0], "https://demo.invalid/api/v1/network/profiles");
  assert.equal(calls[4][0], "https://demo.invalid/api/v1/network/requests");
  assert.equal(calls[4][1].method, "POST");
  assert.deepEqual(JSON.parse(calls[4][1].body), {
    recipient_id: "a",
    purpose: "supply_inquiry",
    consent_to_share_contact_on_accept: true,
  });
  for (const [, init] of calls.slice(3))
    assert.equal(init.headers.Authorization, "Bearer demo");
  await assert.rejects(client.requestIntroduction("a", true), /INTRODUCTION/);
  assert.equal((await client.requestIntroduction("a", true)).status, "ACCEPTED");
});

test("supplier can review, accept and fetch only the authorized handoff", async t => {
  const calls = [];
  const responses = [
    { status: "ready", synthetic_only: true },
    { mode: "live", role: "supplier", token_type: "bearer", access_token: "supplier-token" },
    { mode: "live", notifications: [{ id: "event-1", intro_id: "intro-1", event: "NEW_REQUEST" }] },
    { mode: "live", requests: [{ intro_id: "intro-1", status: "PENDING", sender_id: "founder", recipient_id: "supplier", can_handoff: false }] },
    { mode: "live", intro_id: "intro-1", status: "ACCEPTED", can_handoff: true },
    { mode: "live", url: "https://wa.me/15550100000?text=Hello" },
  ];
  t.mock.method(globalThis, "fetch", async (url, init) => { calls.push([url, init]); return Response.json(responses.shift()); });
  const client = await signIn("https://demo.invalid", "demo", "supplier");
  assert.equal(client.role, "supplier");
  assert.equal(client.profile, null);
  assert.equal((await client.notifications())[0].event, "NEW_REQUEST");
  assert.equal((await client.requests())[0].status, "PENDING");
  assert.throws(() => client.decide("intro-1", "ACCEPTED", false), /CONSENT/);
  assert.equal((await client.decide("intro-1", "ACCEPTED", true)).status, "ACCEPTED");
  assert.equal(await client.handoff("intro-1"), "https://wa.me/15550100000?text=Hello");
  assert.equal(calls[2][0], "https://demo.invalid/api/v1/notifications");
  assert.equal(calls[3][0], "https://demo.invalid/api/v1/network/requests");
  assert.deepEqual(JSON.parse(calls[4][1].body), { decision: "ACCEPTED", consent_to_exchange_contact: true });
  assert.equal(calls[5][1].headers.Authorization, "Bearer supplier-token");
});

import {filterDirectory,term,values} from "../src/services/network.ts";

test("NET-01 discovery searches all languages and combines mentor filters",()=>{
 const mentor={id:"m",role:"mentor",display_name:"Ira Desai",city:"Nashik",details:{
  industry:"clothing",specialty:{en:"Tailoring",hi:"सिलाई",mr:"शिवणकाम"},languages:["hi","mr"],
  guidance:"voice",availability:"weekdays",years:6}};
 const rows=directoryProfiles({mode:"live",profiles:[mentor]});
 for(const query of ["IRA","शिवणकाम नाशिक","सिलाई नासिक","clothing","कपड़े","tailoring"]){
   assert.equal(filterDirectory(rows,"mentor",query,{language:"hi",industry:"clothing",city:"Nashik",expertise:"Tailoring"}).length,1);
 }
 assert.equal(filterDirectory(rows,"mentor","",{language:"en"}).length,0);
 assert.equal(filterDirectory(rows,"mentor","absent",{}).length,0);
 assert.deepEqual(values(rows[0],"language"),["hi","mr"]);
 assert.equal(term("clothing","mr"),"कपडे");
});

test("NET-01 supplier filters preserve quote and minimum and handle incomplete profiles",()=>{
 const supplier={id:"s",role:"supplier",city:"Pune",details:{industry:"packaging",specialty:{en:"Jars",hi:"जार",mr:"बरण्या"},languages:["en"],price:18,minimum:12,unit:"piece",delivery:"both",small_order:true}};
 const rows=directoryProfiles({mode:"live",profiles:[supplier,{id:"m",role:"mentor"},{id:"b",role:"supplier",details:{...supplier.details,small_order:false}}]});
 assert.deepEqual(filterDirectory(rows,"supplier","जार",{industry:"packaging",city:"Pune",small:true}),[supplier]);
 assert.equal(filterDirectory(rows,"all","",{}).length,3);
 assert.equal(filterDirectory(rows,"connections","",{}).length,0);
 assert.throws(()=>directoryProfiles({mode:"live",profiles:[{...supplier,details:{}}]}),/DIRECTORY/);
});

test("NET-01 full directory keeps request eligibility separate and fails closed on expiry",async t=>{
 const responses=[{status:"ready",synthetic_only:true},{mode:"live",role:"founder",token_type:"bearer",access_token:"demo"},{...fixture,mode:"live"},
 {mode:"live",directory:[{id:"m",role:"mentor",demo:true},{id:"s",role:"supplier"}],profiles:[{id:"m",role:"mentor"}],introductions_enabled:false}];
 t.mock.method(globalThis,"fetch",async()=>responses.length?Response.json(responses.shift()):Response.json({error:{code:"UNAUTHENTICATED"}},{status:401}));
 const client=await signIn("https://demo.invalid","demo");
 const result=await client.browseNetwork();
 assert.equal(result.enabled,false);
 assert.deepEqual(result.profiles.map(p=>p.matched),[true,false]);
 await assert.rejects(client.browseNetwork(),/UNAUTHENTICATED/);
});
