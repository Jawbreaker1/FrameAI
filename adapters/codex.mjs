import { character,languagePolicy } from '../web/dog.mjs';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, delimiter } from 'node:path';
import { createInterface } from 'node:readline';
import { EventEmitter, once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';

// Only background Codex threads use these models. WebRTC negotiates its
// own live voice independently. Never accept a model from a tool argument.
export const companionModels=Object.freeze({
  reasoning:'gpt-6.3-astra',
  localization:'gpt-6.2-sol'
});

// The npm shim is a .cmd on Windows. Run its executable directly, without cmd.exe.
function executable() {
  if (process.platform !== 'win32') return 'codex';
  const dirs = [...process.env.PATH.split(delimiter), dirname(process.execPath)];
  for (const dir of dirs) {
    if (!existsSync(join(dir, 'codex.cmd'))) continue;
    const bin = join(dir, 'node_modules', '@openai', 'codex', 'node_modules',
      '@openai', 'codex-win32-' + process.arch, 'vendor',
      process.arch === 'arm64' ? 'aarch64-pc-windows-msvc' : 'x86_64-pc-windows-msvc', 'bin', 'codex.exe');
    if (existsSync(bin)) return bin;
  }
  return 'codex.exe';
}

export class Fault extends Error {
  constructor(stage, code, rpc) {
    super(stage + ' · ' + code);
    this.info = { stage, code, rpc };
  }
}

// Never forward a raw backend message, SDP, account details or stderr to logs.
export function classify(stage, message, rpc) {
  const s = String(message);
  const http = s.match(/\b(400|401|402|403|404|408|409|422|429|5\d\d)\b/)?.[1];
  let code = 'UPSTREAM';
  if (/requires API key auth/i.test(s)) code = 'API_KEY_REQUIRED';
  else if (/model_not_found/.test(s)) code = 'MODEL_NOT_FOUND';
  else if (/not entitled|not eligible|does not have access|not enabled for (this|your) (account|plan)/i.test(s)) code = 'ENTITLEMENT';
  else if (http) code = 'HTTP_' + http;
  else if (/10013|10061|network|dns|tcp|tls|certificate|connect error|error sending request|connection (failed|refused|reset)/i.test(s)) code = 'NETWORK';
  else if (/timed? ?out|timeout/i.test(s)) code = 'TIMEOUT';
  else if (/unauthorized|authentication|log in|sign in/i.test(s)) code = 'AUTH';
  else if (/invalid|unknown|unsupported|not enabled|experimental|expected|missing|not found|disabled|requires/i.test(s) || [-32600,-32601,-32602].includes(rpc)) code = 'PROTOCOL';
  return new Fault(stage, code, rpc);
}

const disabled = ['apps','plugins','shell_tool','unified_exec','computer_use','browser_use',
  'in_app_browser','browser_use_external','code_mode','multi_agent','hooks','image_generation','memories'];
const args = ['app-server','--stdio','--enable','realtime_conversation',
  ...disabled.flatMap(k => ['--disable', k]),
  ...['realtime.version="v2"', 'experimental_realtime_ws_startup_context=""',
      'model_provider="openai"', 'mcp_servers={}', 'web_search="disabled"',
      'forced_login_method="chatgpt"', 'check_for_update_on_startup=false'].flatMap(x => ['-c',x])];

export class Rpc extends EventEmitter {
  pending = new Map();
  seq = 0;
  constructor({search=false,vision=false}={}) {
    super();
    const env = { ...process.env };
    for (const k of Object.keys(env)) {
      if (/^(OPENAI_|AZURE_OPENAI_|CODEX_API_KEY|CODEX_INTERNAL_ORIGINATOR_OVERRIDE)/i.test(k)) delete env[k];
    }
    const helper=search||vision;
    const desktopVision=vision&&process.platform==='win32';
    if(helper)env.CODEX_SQLITE_HOME=desktopVision?join(tmpdir(),'frameai-vision-state'):join(env.CODEX_HOME||process.cwd(),'search-state');
    const child = this.child = spawn(desktopVision?'codex.exe':helper?'./codex-search-0.179.0':executable(), helper?
      ['app-server','--stdio',...['shell_tool','unified_exec','apps','plugins','hooks','image_generation','code_mode','multi_agent','computer_use','browser_use','in_app_browser','browser_use_external','memories','view_image'].flatMap(x=>['-c','features.'+x+'=false']),
       ...['model_provider="openai"','forced_login_method="chatgpt"',vision?'web_search="disabled"':'web_search="live"','mcp_servers={}','check_for_update_on_startup=false'].flatMap(x=>['-c',x])]:args, { windowsHide:true, env, stdio:['pipe','pipe','ignore'] });
    child.on('error', () => this.fail('SPAWN'));
    child.stdin.on('error', () => this.fail('PIPE'));
    child.on('exit', () => this.fail('EXIT'));
    createInterface({input:child.stdout}).on('line', line => {
      let m;
      try { m = JSON.parse(line); } catch { return this.fail('JSON'); }
      if (m.method) {
        if (m.id == null) this.emit('notification', m.method, m.params);
        else this.answer(m);
      } else {
        const p = this.pending.get(m.id);
        if (!p) return;
        this.pending.delete(m.id);
        clearTimeout(p.timer);
        if (m.error) p.reject(classify(p.method, m.error.message, m.error.code));
        else p.resolve(m.result);
      }
    });
  }
  send(data) {
    if (this.child.stdin.writable) this.child.stdin.write(JSON.stringify(data)+'\n');
  }
  async answer({id,method,params}) {
    try {
      if (method === 'item/tool/call' && this.tool) {
        const result = await this.tool(params);
        if (result) return this.send({ id, result });
      }
    } catch { /* Deny anything outside the allowlist. */ }
    this.send({ id, error:{code:-32601, message:'Denied by FrameAI'} });
  }
  request(method, params={}, timeout=15000) {
    return new Promise((resolve,reject) => {
      if (this.dead) return reject(new Fault(method, this.dead));
      const id = ++this.seq;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Fault(method,'TIMEOUT'));
      }, timeout);
      this.pending.set(id,{method,resolve,reject,timer});
      this.send({id,method,params});
    });
  }
  fail(code) {
    if (this.dead) return;
    this.dead = code;
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(new Fault(p.method,code));
    }
    this.pending.clear();
    this.emit('lost', new Fault('app-server',code));
  }
  async close() {
    const child = this.child;
    if (!child.pid || child.exitCode !== null || child.signalCode) return;
    const exited = once(child,'exit').catch(()=>{});
    child.stdin.end();
    await Promise.race([exited, sleep(900, null, {ref:false})]);
    if (child.exitCode === null && !child.signalCode) { child.kill(); await exited; }
  }
}

export async function handshake(rpc,voice=true) {
  const init = await rpc.request('initialize',{
    clientInfo:{name:'frameai', title:'FrameAI', version:'0.1.0'},
    capabilities:{experimentalApi:true, requestAttestation:false}
  });
  rpc.send({method:'initialized', params:{}});
  const {account} = await rpc.request('account/read',{refreshToken:false});
  if (account?.type !== 'chatgpt') throw new Fault('account/read','CHATGPT_REQUIRED');
  if(!voice)return {auth:account.type};
  const {voices} = await rpc.request('thread/realtime/listVoices');
  if (!voices?.v2?.includes(voices.defaultV2)) throw new Fault('thread/realtime/listVoices','PROTOCOL');
  return { os:init.platformOs, auth:account.type, plan:account.planType, voices };
}

const prompt = 'Du är FrameAI. Tala alltid naturlig svenska. Svara kort, gärna med en mening. ' +
  'Svara själv på småprat och enkla frågor. För frågor om datorns lediga RAM, delegera direkt till Codex med uppdraget att anropa frameai_ram. ' +
  'Fortsätt prata medan du väntar. Läs upp exakt uppmätt värde när det kommer. Gissa aldrig mätvärden.';

export class CodexVoice {
  constructor(emit, diagnostics, rpc=new Rpc()) {
    this.emit = emit;
    this.diagnostics = diagnostics;
    this.rpc = rpc;
    rpc.on('notification',(method,p)=>this.notify(method,p));
    rpc.on('lost',e=>this.failure(e));
    rpc.tool = p => this.tool(p);
  }
  open(sdp,dog) { return this.start({type:'webrtc',sdp},dog); }
  async start(transport,dog) {
    const {rpc} = this;
    const {voices} = await handshake(rpc);
    if (this.closing) return;
    const voice=dog&&voices.v2.includes(dog.voice)?dog.voice:voices.defaultV2;
    this.emit({type:'local',voice});
    const result = await rpc.request('thread/start',{
      modelProvider:'openai', ephemeral:true, sandbox:'read-only', approvalPolicy:'never',
      environments:[], config:{project_doc_max_bytes:0},
      developerInstructions:(dog?languagePolicy(dog.locale):'Du hjälper FrameAI på svenska.')+' Använd enbart frameai_ram när användaren frågar om ledigt minne. Returnera senaste mätvärdet med enhet. Kör inga andra verktyg eller kommandon.',
      dynamicTools:[{name:'frameai_ram', description:'Läs ledigt fysiskt RAM på värden i GiB.',
        inputSchema:{type:'object',properties:{},additionalProperties:false}, deferLoading:false}]
    });
    if (this.closing) return;
    if (result.modelProvider !== 'openai' || result.sandbox?.type !== 'readOnly' || result.sandbox.networkAccess) throw new Fault('thread/start','UNSAFE_CONFIG');
    this.threadId = result.thread.id;
    this.emit({type:'thread'});
    await rpc.request('thread/realtime/start',{threadId:this.threadId, outputModality:'audio',
      transport, prompt:dog?character(dog.style,undefined,dog.locale)+' Wait for the user to speak.':prompt, voice}, 25000);
    if (!this.closing) this.emit({type:'accepted'});
  }
  notify(method,p) {
    if (this.closing || !this.threadId || p?.threadId !== this.threadId) return;
    switch (method) {
      case 'thread/realtime/started': return this.emit({type:'started',version:p.version});
      case 'thread/realtime/sdp': return this.emit({type:'answer',sdp:p.sdp});
      case 'thread/realtime/error': return this.failure(classify(method,p.message));
      case 'thread/realtime/closed': return this.failure(new Fault(method,'CLOSED'));
      case 'thread/realtime/transcript/done':
        return this.emit({type:'transcript', role:p.role, text:p.text.slice(0,2000)});
      case 'turn/started': return this.emit({type:'delegated'});
      case 'turn/completed': return this.emit({type:'turnDone',status:p.turn?.status});
      case 'error': if (!p.willRetry) this.emit({type:'agentError', ...classify('agent',p.error?.message).info});
    }
  }
  async tool(p) {
    if (this.closing || !this.threadId || p.threadId !== this.threadId || p.tool !== 'frameai_ram' ||
        p.namespace != null || !p.callId || !p.arguments || Object.keys(p.arguments).length) return;
    const reading = await this.diagnostics.measure('codex');
    if (this.closing) return;
    return { success:!!reading, contentItems:[{type:'inputText', text:reading ?
      'Ledigt RAM nu: ' + reading.free + ' GiB. Lägsta värde: ' + reading.min + ' GiB.' : 'Mätningen misslyckades eller pågår redan.'}] };
  }
  failure(e) {
    if (!this.closing) this.emit({type:'error', ...e.info});
  }
  close() {
    this.closing ??= this.shutdown();
    return this.closing;
  }
  async shutdown() {
    if (this.threadId) {
      const params = {threadId:this.threadId};
      await this.rpc.request('thread/realtime/stop',params,1800).catch(()=>{});
      await this.rpc.request('thread/unsubscribe',params,900).catch(()=>{});
    }
    await this.rpc.close();
  }
}
