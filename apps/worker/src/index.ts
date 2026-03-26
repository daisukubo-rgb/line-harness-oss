import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { LineClient } from '@line-crm/line-sdk';
import { getLineAccounts } from '@line-crm/db';
import { processStepDeliveries } from './services/step-delivery.js';
import { processScheduledBroadcasts } from './services/broadcast.js';
import { processReminderDeliveries } from './services/reminder-delivery.js';
import { checkAccountHealth } from './services/ban-monitor.js';
import { authMiddleware } from './middleware/auth.js';
import { webhook } from './routes/webhook.js';
import { friends } from './routes/friends.js';
import { tags } from './routes/tags.js';
import { scenarios } from './routes/scenarios.js';
import { broadcasts } from './routes/broadcasts.js';
import { users } from './routes/users.js';
import { lineAccounts } from './routes/line-accounts.js';
import { conversions } from './routes/conversions.js';
import { affiliates } from './routes/affiliates.js';
import { openapi } from './routes/openapi.js';
import { liffRoutes } from './routes/liff.js';
// Round 3 ルート
import { webhooks } from './routes/webhooks.js';
import { calendar } from './routes/calendar.js';
import { reminders } from './routes/reminders.js';
import { scoring } from './routes/scoring.js';
import { templates } from './routes/templates.js';
import { chats } from './routes/chats.js';
import { notifications } from './routes/notifications.js';
import { stripe } from './routes/stripe.js';
import { health } from './routes/health.js';
import { automations } from './routes/automations.js';
import { richMenus } from './routes/rich-menus.js';
import { trackedLinks } from './routes/tracked-links.js';
import { forms } from './routes/forms.js';
import { entryRoutes } from './routes/entry-routes.js';

export type Env = {
  Bindings: {
    DB: D1Database;
    LINE_CHANNEL_SECRET: string;
    LINE_CHANNEL_ACCESS_TOKEN: string;
    API_KEY: string;
    LIFF_URL: string;
    LINE_CHANNEL_ID: string;
    LINE_LOGIN_CHANNEL_ID: string;
    LINE_LOGIN_CHANNEL_SECRET: string;
    WORKER_URL: string;
  };
};

const app = new Hono<Env>();

// CORS — allow all origins for MVP
app.use('*', cors({ origin: '*' }));

// Auth middleware — skips /webhook and /docs automatically
app.use('*', authMiddleware);

// Mount route groups — MVP & Round 2
app.route('/', webhook);
app.route('/', friends);
app.route('/', tags);
app.route('/', scenarios);
app.route('/', broadcasts);
app.route('/', users);
app.route('/', lineAccounts);
app.route('/', conversions);
app.route('/', affiliates);
app.route('/', openapi);
app.route('/', liffRoutes);

// Mount route groups — Round 3
app.route('/', webhooks);
app.route('/', calendar);
app.route('/', reminders);
app.route('/', scoring);
app.route('/', templates);
app.route('/', chats);
app.route('/', notifications);
app.route('/', stripe);
app.route('/', health);
app.route('/', automations);
app.route('/', richMenus);
app.route('/', trackedLinks);
app.route('/', forms);
app.route('/', entryRoutes);

// Standalone form page: /form/:id → renders HTML form (no LIFF required)
app.get('/form/:id', async (c) => {
  const { getFormById } = await import('@line-crm/db');
  const formId = c.req.param('id');
  const form = await getFormById(c.env.DB, formId);
  if (!form || !form.is_active) {
    return c.html(`<!DOCTYPE html><html lang="ja"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>フォーム</title>
<style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:'Hiragino Sans',system-ui,sans-serif;background:#f8fafc;display:flex;justify-content:center;align-items:center;min-height:100vh;color:#334155}.card{text-align:center;padding:40px}</style>
</head><body><div class="card"><h2>${!form ? 'フォームが見つかりません' : 'このフォームは受付を終了しました'}</h2></div></body></html>`, 404);
  }

  const fields = JSON.parse(form.fields || '[]') as Array<{
    name: string; label: string; type: string; required?: boolean; options?: string[];
  }>;
  const workerUrl = new URL(c.req.url).origin;

  const fieldsHtml = fields.map((f) => {
    const req = f.required ? ' required' : '';
    const reqMark = f.required ? '<span style="color:#e53e3e;margin-left:2px">*</span>' : '';
    let input = '';
    switch (f.type) {
      case 'textarea':
        input = `<textarea name="${f.name}" rows="4" class="fi"${req}></textarea>`; break;
      case 'select': {
        const opts = (f.options ?? []).map(o => `<option value="${o}">${o}</option>`).join('');
        input = `<select name="${f.name}" class="fi"${req}><option value="">選択してください</option>${opts}</select>`; break;
      }
      case 'radio': {
        const radios = (f.options ?? []).map(o => `<label class="ol"><input type="radio" name="${f.name}" value="${o}"${req}/>${o}</label>`).join('');
        input = `<div class="og">${radios}</div>`; break;
      }
      case 'checkbox': {
        const boxes = (f.options ?? []).map(o => `<label class="ol"><input type="checkbox" name="${f.name}" value="${o}"/>${o}</label>`).join('');
        input = `<div class="og">${boxes}</div>`; break;
      }
      default:
        input = `<input type="${f.type === 'email' ? 'email' : f.type === 'tel' ? 'tel' : f.type === 'number' ? 'number' : 'text'}" name="${f.name}" class="fi"${req}/>`; break;
    }
    return `<div class="ff"><label class="fl">${f.label}${reqMark}</label>${input}</div>`;
  }).join('');

  return c.html(`<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${form.name}</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:'Hiragino Sans',system-ui,sans-serif;background:#f8fafc;color:#334155;min-height:100vh;padding:16px}
.fp{max-width:480px;margin:0 auto}
.fh{text-align:center;margin-bottom:24px}
.fh h1{font-size:20px;font-weight:800;color:#1e293b}
.fh p{font-size:14px;color:#94a3b8;margin-top:4px}
.fb{background:#fff;border-radius:12px;padding:20px;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.ff{margin-bottom:20px}
.fl{display:block;font-size:14px;font-weight:600;color:#334155;margin-bottom:6px}
.fi{width:100%;padding:12px;border:1.5px solid #e2e8f0;border-radius:8px;font-size:16px;font-family:inherit;background:#f8fafc;transition:border-color .15s;-webkit-appearance:none}
.fi:focus{outline:none;border-color:#06C755;background:#fff}
textarea.fi{resize:vertical;min-height:80px}
select.fi{background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23666' d='M6 8L1 3h10z'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 12px center}
.og{display:flex;flex-direction:column;gap:8px}
.ol{display:flex;align-items:center;gap:8px;font-size:15px;padding:10px 12px;background:#f8fafc;border-radius:8px;border:1.5px solid #e2e8f0;cursor:pointer;transition:border-color .15s}
.ol:has(input:checked){border-color:#06C755;background:#e8faf0}
.ol input{accent-color:#06C755;width:18px;height:18px}
.sb{width:100%;padding:14px;border:none;border-radius:8px;background:#06C755;color:#fff;font-size:16px;font-weight:700;cursor:pointer;font-family:inherit;margin-top:8px;transition:opacity .15s}
.sb:active{opacity:.85}
.sb:disabled{background:#94a3b8;cursor:not-allowed}
.em{color:#e53e3e;font-size:13px;text-align:center;margin:8px 0}
.ok{text-align:center;padding:40px 20px}
.ok .ci{width:64px;height:64px;border-radius:50%;background:#06C755;color:#fff;font-size:32px;line-height:64px;margin:0 auto 16px}
.ok h2{font-size:20px;color:#06C755;margin-bottom:8px}
.ok p{font-size:14px;color:#64748b}
</style>
</head>
<body>
<div class="fp">
<div class="fh">
<h1>${form.name}</h1>
${form.description ? `<p>${form.description}</p>` : ''}
</div>
<form id="f" class="fb" novalidate>
${fieldsHtml}
<button type="submit" class="sb" id="btn">送信する</button>
<div id="err"></div>
</form>
<div id="done" style="display:none" class="ok">
<div class="ci">✓</div>
<h2>送信完了！</h2>
<p>ご回答ありがとうございました。</p>
</div>
</div>
<script>
(function(){
var form=document.getElementById('f'),btn=document.getElementById('btn'),errEl=document.getElementById('err'),done=document.getElementById('done');
var fields=${JSON.stringify(fields)};
form.addEventListener('submit',function(e){
e.preventDefault();
errEl.innerHTML='';
// Validate
for(var i=0;i<fields.length;i++){
var f=fields[i];
if(!f.required)continue;
if(f.type==='checkbox'){
if(!document.querySelectorAll('input[name="'+f.name+'"]:checked').length){
errEl.innerHTML='<p class="em">'+f.label+' は必須です</p>';return;
}
}else if(f.type==='radio'){
if(!document.querySelector('input[name="'+f.name+'"]:checked')){
errEl.innerHTML='<p class="em">'+f.label+' は必須です</p>';return;
}
}else{
var el=document.querySelector('[name="'+f.name+'"]');
if(!el||!el.value.trim()){
errEl.innerHTML='<p class="em">'+f.label+' は必須です</p>';return;
}
}
}
// Collect
var data={};
for(var i=0;i<fields.length;i++){
var f=fields[i];
if(f.type==='checkbox'){
data[f.name]=Array.from(document.querySelectorAll('input[name="'+f.name+'"]:checked')).map(function(el){return el.value});
}else if(f.type==='radio'){
var c=document.querySelector('input[name="'+f.name+'"]:checked');
data[f.name]=c?c.value:'';
}else{
var el=document.querySelector('[name="'+f.name+'"]');
data[f.name]=el?el.value:'';
}
}
btn.disabled=true;btn.textContent='送信中...';
fetch('${workerUrl}/api/forms/${formId}/submit',{
method:'POST',headers:{'Content-Type':'application/json'},
body:JSON.stringify({data:data})
}).then(function(r){
if(!r.ok)throw new Error('送信に失敗しました');
form.style.display='none';done.style.display='block';
}).catch(function(e){
btn.disabled=false;btn.textContent='送信する';
errEl.innerHTML='<p class="em">'+e.message+'</p>';
});
});
})();
</script>
</body>
</html>`);
});

// Short link: /r/:ref → landing page with LINE open button
app.get('/r/:ref', (c) => {
  const ref = c.req.param('ref');
  const liffUrl = c.env.LIFF_URL || 'https://liff.line.me/2009554425-4IMBmLQ9';
  const target = `${liffUrl}?ref=${encodeURIComponent(ref)}`;

  return c.html(`<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>LINE Harness</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:'Hiragino Sans',system-ui,sans-serif;background:#0d1117;color:#fff;display:flex;justify-content:center;align-items:center;min-height:100vh}
.card{text-align:center;max-width:400px;width:90%;padding:48px 24px}
h1{font-size:28px;font-weight:800;margin-bottom:8px}
.sub{font-size:14px;color:rgba(255,255,255,0.5);margin-bottom:40px}
.btn{display:block;width:100%;padding:18px;border:none;border-radius:12px;font-size:18px;font-weight:700;text-decoration:none;text-align:center;color:#fff;background:#06C755;transition:opacity .15s}
.btn:active{opacity:.85}
.note{font-size:12px;color:rgba(255,255,255,0.3);margin-top:24px;line-height:1.6}
</style>
</head>
<body>
<div class="card">
<h1>LINE Harness</h1>
<p class="sub">L社 / U社 の無料代替 OSS</p>
<a href="${target}" class="btn">LINE で体験する</a>
<p class="note">友だち追加するだけで<br>ステップ配信・フォーム・自動返信を体験できます</p>
</div>
</body>
</html>`);
});

// 404 fallback
app.notFound((c) => c.json({ success: false, error: 'Not found' }, 404));

// Scheduled handler for cron triggers — runs for all active LINE accounts
async function scheduled(
  _event: ScheduledEvent,
  env: Env['Bindings'],
  _ctx: ExecutionContext,
): Promise<void> {
  // Get all active accounts from DB, plus the default env account
  const dbAccounts = await getLineAccounts(env.DB);
  const activeTokens = new Set<string>();

  // Default account from env
  activeTokens.add(env.LINE_CHANNEL_ACCESS_TOKEN);

  // DB accounts
  for (const account of dbAccounts) {
    if (account.is_active) {
      activeTokens.add(account.channel_access_token);
    }
  }

  // Run delivery for each account
  const jobs = [];
  for (const token of activeTokens) {
    const lineClient = new LineClient(token);
    jobs.push(
      processStepDeliveries(env.DB, lineClient, env.WORKER_URL),
      processScheduledBroadcasts(env.DB, lineClient),
      processReminderDeliveries(env.DB, lineClient),
    );
  }
  jobs.push(checkAccountHealth(env.DB));

  await Promise.allSettled(jobs);
}

export default {
  fetch: app.fetch,
  scheduled,
};
