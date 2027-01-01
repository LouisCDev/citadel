export const escape = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const layout = (title, body) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)} | Citadel</title><link rel="stylesheet" href="/style.css">
<header><strong>Citadel</strong> Service Desk</header><main>${body}</main></html>`;

export const loginPage = (error = '') => layout('Sign in', `<h1>Sign in</h1>${error ? `<p class="error">${escape(error)}</p>` : ''}
<form method="post" action="/login" class="card"><label>Username<input name="username" autocomplete="username" required></label>
<label>Password<input name="password" type="password" autocomplete="current-password" required></label><button>Sign in</button></form>`);

export const ticketsPage = (tickets, user, csrf) => layout('Tickets', `<h1>Tickets</h1>
<form method="post" action="/tickets" class="card"><input type="hidden" name="csrf" value="${escape(csrf)}">
<label>Title<input name="title" maxlength="120" required></label>
<label>Priority<select name="priority"><option>low</option><option selected>medium</option><option>high</option><option>critical</option></select></label><button>Open ticket</button></form>
<table><tr><th>#</th><th>Title</th><th>Priority</th><th>Status</th><th></th></tr>
${tickets.map((t) => `<tr><td>${t.id}</td><td>${escape(t.title)}</td><td><span class="p ${escape(t.priority)}">${escape(t.priority)}</span></td><td>${escape(t.status)}</td><td>${t.status === 'open' ? `<form method="post" action="/tickets/${t.id}/close"><input type="hidden" name="csrf" value="${escape(csrf)}"><button>Close</button></form>` : ''}</td></tr>`).join('')}</table>
<p class="muted">Signed in as ${escape(user)}</p>`);

export const css = `body{margin:0;font:15px/1.5 system-ui,sans-serif;background:#f4f6fa;color:#16202e}header{background:#161e2d;color:#fff;padding:14px 24px;border-bottom:4px solid #ff9900}
main{max-width:860px;margin:24px auto;padding:0 16px}.card{background:#fff;border:1px solid #dde2ea;border-radius:10px;padding:16px;display:flex;flex-wrap:wrap;gap:12px;align-items:end}
label{display:flex;flex-direction:column;font-size:13px;gap:4px}input,select,button{font:inherit;padding:7px 10px;border:1px solid #c5ccd8;border-radius:6px}button{background:#2c3e63;color:#fff;cursor:pointer}
table{width:100%;border-collapse:collapse;margin-top:20px;background:#fff}td,th{padding:8px 10px;border-bottom:1px solid #e3e7ee;text-align:left}td form{margin:0}
.p{padding:2px 8px;border-radius:10px;font-size:12px;background:#e8edf5}.critical{background:#fde2e2;color:#a11}.high{background:#fff0d6;color:#8a5500}.error{color:#a11}.muted{color:#667}`;
