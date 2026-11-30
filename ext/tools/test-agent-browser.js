#!/usr/bin/env node
'use strict';
// Optional local smoke test using agent-browser; no patient data or external navigation.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {spawn, spawnSync} = require('child_process');
const chromium = require('@sparticuz/chromium');
const ROOT = path.resolve(__dirname, '../..');
const CLI = path.join(ROOT, 'ext/node_modules/.bin/agent-browser');

(async () => {
  const port = 32000 + Math.floor(Math.random() * 5000);
  const server = spawn(process.execPath, [path.join(__dirname, 'preview-server.js'), String(port)], {cwd:ROOT, stdio:['ignore','pipe','pipe']});
  let env, started = false;
  try {
    await new Promise((resolve,reject) => {
      const timer = setTimeout(() => reject(Error('الخادم لم يبدأ')), 10000);
      server.once('exit', code => {clearTimeout(timer); reject(Error('الخادم انتهى: '+code));});
      server.stdout.once('data', () => {clearTimeout(timer); resolve();});
      server.stderr.on('data', c => process.stderr.write(c));
    });
    const lib = process.env.NSS_LIB_DIR || '/tmp/arena-nss/dist/Linux6.1_x86_64_cc_glibc_PTH_64_OPT.OBJ/lib';
    env = {...process.env, AGENT_BROWSER_SESSION:'hospital-test-'+process.pid+'-'+Date.now(),
      AGENT_BROWSER_EXECUTABLE_PATH:await chromium.executablePath(),
      AGENT_BROWSER_ARGS:'--no-sandbox,--disable-dev-shm-usage,--disable-background-networking',
      AGENT_BROWSER_ALLOWED_DOMAINS:'127.0.0.1'};
    if (fs.existsSync(path.join(lib,'libnss3.so'))) env.LD_LIBRARY_PATH=lib+(env.LD_LIBRARY_PATH?':'+env.LD_LIBRARY_PATH:'');
    // Do not inherit browser providers, profiles, remote debugging, plugins or persistence.
    for (const key of Object.keys(env)) {
      if (key.startsWith('AGENT_BROWSER_') && !['AGENT_BROWSER_SESSION','AGENT_BROWSER_EXECUTABLE_PATH','AGENT_BROWSER_ARGS','AGENT_BROWSER_ALLOWED_DOMAINS'].includes(key)) delete env[key];
      if (['HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','http_proxy','https_proxy','all_proxy'].includes(key)) delete env[key];
    }
    function run(...args) {
      const result = spawnSync(CLI,args,{cwd:ROOT,env,encoding:'utf8',timeout:30000});
      if (result.error || result.status !== 0) throw Error('agent-browser '+args[0]+': '+(result.error || result.stderr || result.stdout));
      return result.stdout;
    }
    started = true;
    run('open',`http://127.0.0.1:${port}/`);
    run('set','viewport','375','812');
    assert(run('snapshot','-i').includes('ابحث عن فحص'), 'زر البحث غير موجود');
    run('click','.clinical-trigger');
    assert(run('is','visible','.clinical-dialog').includes('true'), 'النافذة لم تفتح');
    run('fill','#clinical-search-input','CBC');
    run('wait','500');
    const response = run('get','text','.clinical-dialog .ss-panel');
    assert(response.includes('فحص الدم الشامل CBC') && response.includes('نعم'), 'رد CBC غير متوقع');
    run('click','.clinical-close');
    assert(run('is','visible','.clinical-dialog').includes('false'), 'النافذة لم تغلق');
    run('open',`http://127.0.0.1:${port}/services/`);
    assert(run('snapshot','-i').includes('بحث'), 'صفحة البحث غير متاحة');
    const outside = spawnSync(CLI,['open','https://github.com/'],{cwd:ROOT,env,encoding:'utf8',timeout:30000});
    assert(!outside.error && outside.status !== 0, 'لم يُحظر التصفح الخارجي');
    console.log('✅ agent-browser: الصفحة الرئيسية، فتح وإغلاق البحث، CBC، وصفحة البحث؛ حظر التنقل الخارجي.');
    console.log('الاتصال محصور بالنطاق المحلي 127.0.0.1؛ لم تُستخدم بيانات مرضى.');
  } finally {
    if (started && env) {
      const close = spawnSync(CLI,['close'],{cwd:ROOT,env,encoding:'utf8',timeout:15000});
      if (close.status !== 0) console.error('تعذر إغلاق جلسة المتصفح:',close.stderr || close.error);
    }
    server.kill('SIGTERM');
  }
})().catch(err => {console.error('❌ اختبار agent-browser:',err.stack);process.exitCode=1;});
