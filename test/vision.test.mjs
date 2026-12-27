import test from 'node:test';
import assert from 'node:assert/strict';
import {request} from 'node:http';
import {serve} from '../server.mjs';
import {companionRoutes} from '../frame/vision.mjs';
import {submitPicture} from '../web/vision-item.mjs';

async function server(t,capture) {
  const app=await serve({device:'standalone',route:companionRoutes(capture)});
  t.after(()=>app.close());
  function call(path,method,headers={}){
    return new Promise((ok,fail)=>{
      request(app.origin+path,{method,headers:{'Sec-Fetch-Site':'same-origin',...headers}},r=>{
        let data='';
        r.setEncoding('utf8').on('data',s=>data+=s).on('end',()=>ok([r.statusCode,data]));
      }).on('error',fail).end();
    });
  }
  async function page(){
    const [status,data]=await call('/companion','GET',{'Sec-Fetch-Mode':'navigate'});
    assert.equal(status,200);
    return data.match(/data-grant="([^"]+)"/)[1];
  }
  const snap=(key,headers={})=>call('/companion/view','POST',{'X-FrameAI-Grant':key,Origin:app.origin,...headers});
  return {call,page,snap};
}
test('Only same-origin navigation and the latest preview page can request a still',async t=>{
  let count=0;
  const {call,page,snap}=await server(t,async()=>{count++;return 'jpeg'});
  assert.equal((await call('/companion','GET',{'Sec-Fetch-Site':'cross-site'}))[0],403);
  assert.equal((await call('/companion/view','GET'))[0],403);
  const old=await page(),key=await page();
  assert.equal((await snap(old))[0],403);
  assert.equal((await snap(key,{Origin:'https://example.org'}))[0],403);
  assert.equal((await snap(key,{'Sec-Fetch-Site':'cross-site'}))[0],403);
  assert.equal(count,0);
  assert.deepEqual(await snap(key),[200,'jpeg']);
  assert.equal(count,1);
});
test('Capture has one slot and hides source errors',async t=>{
  const started=Promise.withResolvers(),pending=Promise.withResolvers();
  const {page,snap}=await server(t,()=>{started.resolve();return pending.promise});
  const k=await page();
  const first=snap(k);
  await started.promise;
  assert.equal((await snap(k))[0],409);
  pending.reject(Error('internal'));
  assert.deepEqual(await first,[503,'']);
});
test('Only the approved JPEG is submitted and WebRTC size limits are checked',()=>{
  const sent=[];
  const session={ready:true,pc:{sctp:{maxMessageSize:128}},dc:{readyState:'open'},send:m=>sent.push(m)};
  const jpg='data:image/jpeg;base64,/9j/2Q==';
  assert.throws(()=>submitPicture(session,jpg),/IMAGE_SIZE/);
  session.pc.sctp.maxMessageSize=262144;
  for(const s of ['https://example.com/image.jpg','data:image/png;base64,abc',jpg.repeat(12000)])
    assert.throws(()=>submitPicture(session,s),/IMAGE_INVALID/);
  assert.equal(sent.length,0);
  submitPicture(session,jpg);
  assert.equal(sent.length,2);
  assert.equal(sent[0].item.content[1].image_url,jpg);
  assert.equal(sent[1].type,'response.create');
  session.closed=true;
  assert.throws(()=>submitPicture(session,jpg),/NOT_READY/);
});

test('A black mirror returns a distinct error without sending pixels',async t=>{
  const {page,snap}=await server(t,async()=>{throw Error('BLACK_VIEW')});
  assert.deepEqual(await snap(await page()),[422,'']);
});
