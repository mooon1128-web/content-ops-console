(() => {
  const $ = (s, root = document) => root.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const labels = {queued:'排队中',sending:'正在发送',accepted:'已发出 · 邮箱已接受',failed:'发送失败',unknown:'结果待核查',cancelled:'已取消'};
  const date = value => value ? new Date(value).toLocaleString('zh-CN', {timeZone:'Asia/Shanghai'}) : '';
  let account, defaultQr, extras = [], omitDefaultQr = false, settingsQr, options, previewPayload, submitting = false, uploads = 0, historyTimer;
  const pendingKey = () => `pupu-mail-pending:${options.user.id}`;
  const pendingRecord = () => {try {return JSON.parse(sessionStorage.getItem(pendingKey()) || 'null');} catch {return null;}};
  const pendingId = () => pendingRecord()?.requestId;
  const remember = id => {try {id ? sessionStorage.setItem(pendingKey(), JSON.stringify(previewPayload)) : sessionStorage.removeItem(pendingKey());} catch {}};
  async function api(path, data, upload) {
    const init = {cache:'no-store', signal:AbortSignal.timeout(65000)};
    if (data !== undefined) Object.assign(init, {method:'POST', headers:{'Content-Type':upload ? data.type : 'application/json'}, body:upload ? data : JSON.stringify(data)});
    const response = await fetch('/api/xhs-media/mail/' + path, init);
    const result = await response.json();
    if (!response.ok) {const e = new Error(result.error || '操作失败，请稍后重试');e.status = response.status;throw e;}
    return result;
  }
  function message(id, text, error = false) {const node = $(id);node.textContent = text;node.classList.toggle('mail-error', error);}
  async function run(button, fn, status = '#mail-settings-status') {
    if(button.disabled)return;button.disabled = true;
    try {await fn();} catch(e) {message(status, e.name==='TimeoutError' ? '连接超时，请稍后再试' : e.message, true);} finally {button.disabled = false;}
  }
  function qrImage(qr, control = '') {return qr ? `<figure class="mail-image"><a href="${esc(qr.url)}" target="_blank" rel="noopener"><img src="${esc(qr.url)}" alt="${esc(qr.name)}"></a><figcaption>${esc(qr.name)}</figcaption>${control}</figure>` : '';}
  function renderAttachments() {
    $('#mail-sender-summary').textContent = account ? `发件人：${account.displayName} <${account.email}>` : '请先绑定自己的QQ／新浪邮箱';
    const qr = account ? account.qr : defaultQr;
    $('#mail-images').innerHTML = (qr && !omitDefaultQr ? qrImage(qr, '<button type="button" data-remove-default>本次移除</button>') : qr ? '<button type="button" class="secondary-button small" data-restore-default>恢复默认二维码</button>' : '') + extras.map(f => qrImage(f, `<button type="button" data-remove-image="${esc(f.id)}">删除</button>`)).join('');
    $('#mail-image-summary').textContent = `本次 ${(qr && !omitDefaultQr ? 1 : 0) + extras.length} 张图片 · 每张≤5MB，合计≤20MB，最多6张（含二维码）`;
  }
  async function refreshAccount() {const data = await api('account');account = data.account;defaultQr = data.defaultQr;renderAttachments();return data;}
  async function upload(file) {
    if (!['image/png','image/jpeg','image/gif','image/webp'].includes(file.type)) throw Error('请选择PNG、JPG、GIF或WebP图片');
    if (file.size > 5*1024*1024) throw Error('每张图片不能超过5MB');
    return (await api('files?name=' + encodeURIComponent(file.name), file, true)).file;
  }
  function renderSettingsQr() {$('#mail-settings-qr').innerHTML = qrImage(settingsQr) || '<p class="muted">已关闭默认图片，发送时仍可临时添加。</p>';}
  async function openSettings() {
    $('#mail-account-dialog').showModal();$('#mail-account-form').inert=true;message('#mail-settings-status','正在读取邮箱设置…');
    try {
      await refreshAccount();
      $('#mail-provider').value = account?.provider || 'qq';$('#mail-address').value = account?.email || '';
      $('#mail-display-name').value = account?.displayName || options.user.name || '';
      $('#mail-code').value = '';$('#mail-code').placeholder = account ? '保持原授权码可留空' : '邮箱设置中生成的16位授权码';
      settingsQr = account ? account.qr : defaultQr;renderSettingsQr();
      $('#mail-disconnect').hidden = !account;
      message('#mail-settings-status', account ? `已绑定 · 最近验证 ${date(account.verifiedAt)}` : '开启邮箱的SMTP服务并生成授权码后，在这里绑定。无需退出当前系统。');
      await refreshHistory();
    } catch(e) {message('#mail-settings-status', e.message, true);} finally {$('#mail-account-form').inert=false;}
  }
  async function refreshHistory() {
    const {batches} = await api('batches');
    if (pendingId() && batches.some(b => b.id === pendingId())) remember(null);
    $('#mail-recover-submit').hidden = !pendingId();
    $('#mail-history').innerHTML = batches.length ? batches.map(b => `<article class="mail-batch"><header><strong>${esc(b.actor.name || b.actor.username)} · ${esc(b.from.email)}</strong><small>${esc(date(b.createdAt))} · ${b.messages.length} 封</small>${b.messages.some(m=>m.status==='queued')?`<button type="button" class="secondary-button small" data-cancel-mail="${esc(b.id)}">取消排队</button>`:''}</header>${b.messages.map(m => `<div class="mail-result"><div><strong>${esc(m.creatorName)}</strong><small>${esc(m.email)}</small><small>${esc(m.subject)}</small></div><div><span class="mail-state mail-${esc(m.status)}">${labels[m.status] || esc(m.status)}</span><small>${esc(m.error || date(m.acceptedAt))}</small></div></div>`).join('')}<small>图片：${b.attachments.map(f=>esc(f.name)).join('、') || '无'}</small></article>`).join('') : '<p class="muted">还没有系统直发记录。之前打开草稿或手动标记的发送状态未经邮箱确认。</p>';
    const active = batches.some(b=>b.messages.some(m=>['queued','sending'].includes(m.status)));
    clearTimeout(historyTimer);
    if(active && $('#mail-account-dialog').open) historyTimer = setTimeout(()=>refreshHistory().catch(e=>message('#mail-settings-status',e.message,true)),5000);
    return batches;
  }
  async function prepare() {
    message('#mail-compose-status', '正在核对发件人和图片…');
    if(uploads)throw Error('图片正在上传，请等上传完成后再预览');
    if(!await options.beforeSend())throw Error('请先完成共享数据同步，再预览发送');
    await refreshAccount();
    if (!account) {await openSettings();throw Error('请先绑定邮箱，再点击预览并发送');}
    const pending = pendingId();
    if(pending){const list=await refreshHistory();if(!list.some(b=>b.id===pending))throw Error('上一批提交结果尚未确认，请先在发送记录核查，暂勿创建新批次');}
    const drafts = options.getDrafts();
    if (!drafts.length || drafts.length>50) throw Error('每批请选择1至50位博主');
    if(drafts.some(d=>!d.email||!d.subject||!d.body))throw Error('请为每位博主填写邮箱、标题和正文；缺邮箱的请先移出本批');
    const qr = omitDefaultQr ? null : account.qr, images = [qr,...extras].filter(Boolean);
    if(images.length>6||images.reduce((n,f)=>n+f.size,0)>20*1024*1024)throw Error('每封最多6张图片，合计不能超过20MB');
    previewPayload={requestId:crypto.randomUUID(),drafts:structuredClone(drafts),attachmentIds:extras.map(f=>f.id),accountVersion:account.version,omitDefaultQr};
    $('#mail-review-from').textContent=`${account.displayName} <${account.email}> · ${drafts.length} 位收件人，每人单独一封`;
    $('#mail-review-content').innerHTML=drafts.map(d=>`<article class="mail-review-email"><strong>收件人：${esc(d.email)}</strong><h3>${esc(d.subject)}</h3><pre>${esc(d.body)}</pre></article>`).join('');
    $('#mail-review-images').innerHTML=images.map(f=>qrImage(f)).join('')||'<p>本次不附图片</p>';
    $('#mail-confirm-send').textContent=`确认发送 ${drafts.length} 封`;message('#mail-review-status','以上图片将随每封邮件一同发送。');
    $('#mail-review-dialog').showModal();message('#mail-compose-status','请在预览窗口确认发送内容');
  }
  async function submit() {
    if(submitting||!previewPayload)return;submitting=true;$('#mail-confirm-send').disabled=true;
    remember(previewPayload.requestId);message('#mail-review-status','正在提交，请勿重复点击…');
    try {
      await api('batches',previewPayload);remember(null);previewPayload=null;extras=[];omitDefaultQr=false;renderAttachments();
      $('#mail-review-dialog').close();$('#outreach-dialog').close();
      await openSettings();message('#mail-settings-status','已加入发送队列。只有邮箱服务接受后才会标记“已发出”，退信及最终送达请到邮箱核查。');
    } catch(e) {
      if(e.status && e.status<500){remember(null);message('#mail-review-status',e.message,true);}
      else message('#mail-review-status','提交结果未确认。可用下方同一按钮核对重试；不会重复提交同一批。也可查看发送记录。',true);
      $('#mail-confirm-send').textContent='核对并重试提交';
    } finally {submitting=false;$('#mail-confirm-send').disabled=false;}
  }
  function mount(config) {
    options=config;
    const host=document.createElement('div');host.id='outreach-mail-windows';
    host.innerHTML=`<dialog id="mail-account-dialog" class="form-dialog mail-dialog"><div class="mail-shell"><div class="dialog-title"><div><span class="eyebrow">OUTREACH MAIL</span><h2>邮箱与发送记录</h2></div><button type="button" class="icon-button" data-mail-close="mail-account-dialog" aria-label="关闭">×</button></div>
    <p class="muted">每位PR绑定自己的邮箱。系统使用授权码发信，不依赖电脑默认邮件软件。</p>
    <form id="mail-account-form"><div class="mail-fields"><label>邮箱服务<select id="mail-provider"><option value="qq">QQ / Foxmail</option><option value="sina">新浪邮箱</option></select></label><label>发件邮箱<input id="mail-address" type="email" required autocomplete="off" placeholder="你的邮箱地址"></label><label>发件人名称<input id="mail-display-name" maxlength="60" required></label><label>SMTP授权码<input id="mail-code" type="password" autocomplete="new-password" maxlength="16" spellcheck="false"></label></div>
    <p class="mail-help"><a href="https://help.mail.qq.com/detail/106/985" target="_blank" rel="noopener">QQ授权码帮助</a> · <a href="https://help.sina.com.cn/comquestiondetail/view/1566/" target="_blank" rel="noopener">新浪授权码帮助</a> · 已绑定且未更换邮箱时，授权码可留空。</p>
    <h3>默认附带的图片</h3><div id="mail-settings-qr" class="mail-images"></div><div class="mail-tools"><label class="secondary-button small mail-upload">更换默认图片<input id="mail-qr-input" type="file" accept="image/png,image/jpeg,image/gif,image/webp"></label><button type="button" class="secondary-button small" id="mail-qr-restore">使用小可二维码</button><button type="button" class="secondary-button small" id="mail-qr-remove">关闭默认图片</button></div>
    <div class="mail-tools"><button class="primary-button" id="mail-save-account" type="submit">验证并保存设置</button><button class="secondary-button" id="mail-disconnect" type="button" hidden>解绑邮箱</button></div></form><p id="mail-settings-status" role="status" aria-live="polite"></p>
    <div class="mail-history-heading"><h3>发送记录</h3><div class="mail-tools"><button type="button" class="secondary-button small" id="mail-recover-submit" hidden>恢复未确认提交</button><button type="button" class="secondary-button small" id="mail-refresh-history">刷新记录</button></div></div><p class="muted">${config.user.role==='admin'?'管理员可查看所有PR的直发记录。':'显示当前账号的直发记录。'}“已发出”表示邮箱服务已接受，不代表对方已阅读。SMTP发送不一定出现在网页邮箱的已发送文件夹。</p><div id="mail-history"></div></div></dialog>
    <dialog id="mail-review-dialog" class="form-dialog mail-dialog"><div class="mail-shell"><div class="dialog-title"><h2>确认本次建联邮件</h2><button type="button" class="icon-button" data-mail-close="mail-review-dialog" aria-label="关闭">×</button></div><p id="mail-review-from"></p><div id="mail-review-content"></div><h3>每封邮件附带的图片</h3><div id="mail-review-images" class="mail-images"></div><p id="mail-review-status" role="status" aria-live="polite"></p><div class="mail-tools"><button class="secondary-button" type="button" data-mail-close="mail-review-dialog">返回修改</button><button class="primary-button" type="button" id="mail-confirm-send">确认发送</button></div></div></dialog>`;
    document.body.append(host);
    host.addEventListener('click',e=>{const close=e.target.closest('[data-mail-close]');if(close&&!submitting)$('#'+close.dataset.mailClose).close();const cancel=e.target.closest('[data-cancel-mail]');if(cancel)run(cancel,async()=>{await api(`batches/${cancel.dataset.cancelMail}/cancel`,{});await refreshHistory();});});
    $('#mail-account-dialog').addEventListener('close',()=>{$('#mail-code').value='';clearTimeout(historyTimer);options.afterSend();});
    $('#mail-review-dialog').addEventListener('cancel',e=>{if(submitting)e.preventDefault();});
    $('#mail-settings-open').onclick=openSettings;$('#mail-compose-settings').onclick=openSettings;
    $('#mail-refresh-history').onclick=e=>run(e.currentTarget,refreshHistory);
    $('#mail-recover-submit').onclick=()=>{
      const p=pendingRecord();if(!p?.drafts?.length)return;
      previewPayload=p;$('#mail-review-from').textContent='恢复此前未确认的同一批提交（不创建新批次）';
      $('#mail-review-content').innerHTML=p.drafts.map(d=>`<article class="mail-review-email"><strong>${esc(d.email)}</strong><h3>${esc(d.subject)}</h3><pre>${esc(d.body)}</pre></article>`).join('');
      const ids=[...new Set([p.omitDefaultQr?'':account?.qr?.id,...p.attachmentIds].filter(Boolean))];
      $('#mail-review-images').innerHTML=ids.map(id=>qrImage({id,name:'此前选择的图片',url:'/api/xhs-media/mail/files/'+encodeURIComponent(id)})).join('');
      message('#mail-review-status','使用原提交编号核对。若邮箱设置已变化，系统会要求重新预览。');
      $('#mail-confirm-send').textContent='核对并重试原提交';$('#mail-review-dialog').showModal();
    };
    $('#mail-account-form').onsubmit=e=>{e.preventDefault();const code=$('#mail-code').value;$('#mail-code').value='';run($('#mail-save-account'),async()=>{if(uploads)throw Error('请等待图片上传完成');const result=await api('account',{provider:$('#mail-provider').value,email:$('#mail-address').value,displayName:$('#mail-display-name').value,authorizationCode:code,qrId:settingsQr?.id||''});account=result.account;renderAttachments();$('#mail-disconnect').hidden=false;message('#mail-settings-status','邮箱验证成功，默认图片设置已保存。验证过程没有发送邮件。');});};
    $('#mail-disconnect').onclick=e=>run(e.currentTarget,async()=>{if(!confirm('解绑当前邮箱并取消尚未发送的排队邮件？发送记录会保留。'))return;await api('disconnect',{});account=null;renderAttachments();$('#mail-disconnect').hidden=true;message('#mail-settings-status','已解绑邮箱');await refreshHistory();});
    $('#mail-qr-restore').onclick=()=>{settingsQr=defaultQr;renderSettingsQr();message('#mail-settings-status','请点击“验证并保存设置”保存默认图片');};
    $('#mail-qr-remove').onclick=()=>{settingsQr=null;renderSettingsQr();message('#mail-settings-status','请点击“验证并保存设置”保存关闭默认图片的设置');};
    $('#mail-qr-input').onchange=async e=>{const f=e.target.files[0];if(!f)return;uploads++;message('#mail-settings-status','正在上传默认图片…');try{settingsQr=await upload(f);renderSettingsQr();message('#mail-settings-status','上传完成，请验证并保存设置');}catch(err){message('#mail-settings-status',err.message,true);}finally{uploads--;e.target.value='';}};
    $('#mail-extra-images').onchange=async e=>{const files=[...e.target.files];uploads++;message('#mail-compose-status','正在上传图片…');try{for(const f of files){const qr=account?account.qr:defaultQr;const current=[...extras,...(qr&&!omitDefaultQr?[qr]:[])];if(current.length>=6||current.reduce((n,x)=>n+x.size,0)+f.size>20*1024*1024)throw Error('包含二维码在内，最多6张图片，合计不超过20MB');extras.push(await upload(f));renderAttachments();}message('#mail-compose-status','图片已添加，预览后即可一起发送');}catch(err){message('#mail-compose-status',err.message,true);}finally{uploads--;e.target.value='';}};
    $('#mail-images').onclick=e=>{if(e.target.closest('[data-remove-default]'))omitDefaultQr=true;if(e.target.closest('[data-restore-default]'))omitDefaultQr=false;const remove=e.target.closest('[data-remove-image]');if(remove)extras=extras.filter(f=>f.id!==remove.dataset.removeImage);renderAttachments();};
    $('#mail-preview-send').onclick=e=>run(e.currentTarget,prepare,'#mail-compose-status');$('#mail-confirm-send').onclick=submit;
    $('#outreach-dialog').addEventListener('close',()=>options.afterSend());
    refreshAccount().catch(()=>{});
  }
  window.OutreachMail={mount,opened:()=>{refreshAccount().catch(e=>message('#mail-compose-status',e.message,true));}};
})();
