import json
from pathlib import Path
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[1]
state={'ok':True,'online':True,'linked':False,'qr':'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aE9sAAAAASUVORK5CYII=','detail':'scan_qr','settings':{'auto_enabled':False,'manual_enabled':False,'gap_min':10,'gap_max':15,'daily_limit':50},'directory':[{'jid':'123456@g.us','subject':'جروب اختبار'}],'groups':[{'id':'1','name':'بروكر','jid':'123456@g.us','enabled':True,'permitted':True,'daily_time':'11:00:00','paused':False,'today_status':None,'test_status':None}]}
for i in range(2,26):
 state['groups'].append({'id':str(i),'name':f'جروب تجريبي {i:02}','jid':f'{123456+i}@g.us','enabled':False,'permitted':False,'daily_time':'11:00:00','paused':True,'today_status':None,'test_status':None})
 state['directory'].append({'jid':f'{123456+i}@g.us','subject':f'جروب تجريبي {i:02}'})
posts=[];root_posts=[];campaign_posts=[];queue_items=[];errors=[];authorized=True;save_failure=False;generate_failure=False;bulk_failure=False
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True,channel='chrome')
 page=browser.new_page(viewport={'width':1280,'height':900})
 page.add_init_script("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copiedText=text;}}});")
 page.on('pageerror',lambda e:errors.append(str(e)))
 def route(r):
  global authorized
  path=r.request.url.split('sender-test.invalid')[-1]
  if path.startswith('/api/delivery-reports'):
   if not authorized:r.fulfill(status=401,json={'ok':False});return
   status='sent' if 'status=sent' in path else 'pending'
   r.fulfill(json={'ok':True,'scope':'all' if 'scope=all' in path else 'active','today':'2026-11-30','date':'2026-11-30','summary':[{'status':'sent','count':2},{'status':'pending','count':37}],'runtime':{'connection_enabled':True,'session_ready':True,'auto_enabled':True,'campaign_ready':True,'error_label':'انتهت مهلة الاتصال بواتساب قبل بدء الإرسال','daily_time':'13:10:00','gap_min':10,'gap_max':25,'daily_limit':100},'rows':[{'id':'1','group_name':'جروب التقرير <script>','group_active':'scope=all' not in path,'kind':'auto','status':status,'attempts':0,'preflight_failures':0,'waiting_reason':'في الطابور؛ بانتظار تشغيل العامل والاتصال بواتساب','message':'نص رسالة تجريبي','history':[]}],'runs':[{'mode':'send','result':'failed','reason':'انتهت مهلة الاتصال بواتساب قبل بدء الإرسال','started_at':'2026-11-30T11:35:00Z','url':'https://github.com/SayedElsenosy/Cairo-Plaza-Broker-Automation/actions/runs/123'}],'total':1,'page':1,'pages':1});return
  if path=='/api/sender-dashboard':
   if not authorized:r.fulfill(status=401,json={'ok':False});return
   if r.request.method=='POST':
    b=r.request.post_data_json;posts.append(b)
    if b.get('action')=='groups':
     if bulk_failure:r.fulfill(status=409,json={'ok':False,'status':'groups_changed_refresh'});return
     for draft in b['groups']:
      group=next(g for g in state['groups'] if g['id']==draft['groupId']);group.update({k:v for k,v in draft.items() if k!='groupId'})
    if b.get('action')=='settings':state['settings'].update(auto_enabled=b['auto'],manual_enabled=b['manual'],gap_min=b['min'],gap_max=b['max'],daily_limit=b['limit'])
    if b.get('action') in ['qr','disconnect']:
     state['connection']={'enabled':False,'session_ready':True,'control':{'kind':'link' if b['action']=='qr' else 'disconnect','result':None,'done_at':None}}
     state['settings'].update(auto_enabled=False,manual_enabled=False)
     state['qr']=None;state['linked']=False
    r.fulfill(json={'ok':True});return
   r.fulfill(json=state);return
  if path=='/api/campaigns':
   if not authorized:r.fulfill(status=401,json={'ok':False});return
   if r.request.method=='GET':r.fulfill(json={'ok':True,'today':'2026-11-28','campaigns':queue_items});return
   b=r.request.post_data_json;campaign_posts.append(b);action=b['action']
   if action=='create':
    item={'id':'100','name':b['name'],'start_date':b['startDate'],'status':'draft','version':0,'post':None};queue_items.append(item);r.fulfill(json={'ok':True,'item':dict(item)});return
   item=queue_items[0]
   if action=='open':r.fulfill(json={'ok':True,'item':dict(item)});return
   if action=='generate':
    if generate_failure:r.fulfill(status=503,json={'ok':False,'status':'source_or_generation_unavailable'});return
    code='A' if not item.get('unit_code') else 'B';item.update(unit_code=code,floor='first',post='رسالة العميل للوحدة '+code,generated_on='2026-11-28',version=item['version']+1)
    r.fulfill(json={'ok':True,'item':dict(item),'pdf':'JVBERi0xLjc='});return
   if action=='save':
    if save_failure:r.fulfill(status=503,json={'ok':False,'status':'save_unavailable'});return
    item.update(name=b['name'],start_date=b['startDate'],status='scheduled',version=item['version']+1);r.fulfill(json={'ok':True,'item':dict(item)});return
   if action=='cancel':item.update(status='cancelled',version=item['version']+1);r.fulfill(json={'ok':True});return
  if path.startswith('/api/'):
   if path=='/api/admin-dashboard' and r.request.method=='POST':
    b=r.request.post_data_json;root_posts.append(b)
    code='A' if sum(x['action']=='preview' for x in root_posts)==1 else 'B'
    r.fulfill(json={'ok':True,'code':code,'floor':'first','date':'2026-11-28','post':'رسالة العميل للوحدة '+code,'pdf':'JVBERi0xLjc=','snapshotHash':'a'*64,'summaryHash':'b'*64,'messageDraft':{'template':'AI template '+code,'factsHash':'c'*64},'saved':b['action']=='prepare'});return
   if path=='/api/admin-dashboard':r.fulfill(json={'ok':True,'settings':{'payment_plan_id':'plan','daily_time':'11:00:00','generation_enabled':False},'plans':[{'id':'plan','name':'خطة اختبار'}],'verification':{'state':'passed'},'groups':state['groups'],'campaigns':[],'today':'2026-11-28'})
   else:r.fulfill(json={'database':'connected','state':'passed'})
   return
  file=repo/'public'/('index.html' if path=='/' else path.lstrip('/'))
  r.fulfill(body=file.read_bytes(),content_type='text/html; charset=utf-8' if file.suffix=='.html' else 'application/javascript; charset=utf-8' if file.suffix=='.js' else 'text/css; charset=utf-8')
 page.route('https://sender-test.invalid/**',route)
 page.goto('https://sender-test.invalid/#groups');page.wait_for_load_state('networkidle')
 assert page.locator('#sender-panel').is_visible()
 assert page.locator('#group-count').inner_text()=='25'
 assert page.locator('#sender-groups > details').count()==12
 assert 'صفحة 1 من 3' in page.locator('#sender-page').inner_text()
 page.locator('#sender-next').click()
 assert 'صفحة 2 من 3' in page.locator('#sender-page').inner_text()
 page.locator('#sender-search').fill('بروكر')
 assert page.locator('#sender-groups > details').count()==1
 page.locator('#sender-groups summary').click()
 assert page.get_by_role('button',name='إرسال اختبار فعلي').is_disabled()
 assert page.locator('#sender-groups input[type=time]').count()==0
 assert 'ضمن الطابور اليومي' in page.locator('#sender-groups').inner_text()
 page.get_by_role('button',name='حفظ الجروب',exact=True).click()
 page.get_by_text('تم حفظ إعدادات بروكر',exact=True).wait_for()
 assert posts[-1]['action']=='group' and 'time' not in posts[-1]
 page.get_by_role('tab',name='الربط والمزامنة',exact=True).click()
 assert page.locator('#sender-qr').is_visible()
 page.get_by_role('tab',name='إعدادات الإرسال',exact=True).click()
 assert not page.locator('#sender-auto').is_checked()
 page.locator('#sender-auto').check();page.locator('#sender-manual').check();page.locator('#sender-save').click()
 page.get_by_text('تم حفظ إعدادات الإرسال',exact=True).wait_for()
 assert posts[-1]['auto'] is True and posts[-1]['manual'] is True
 state['linked']=True;state['qr']=None
 page.reload();page.wait_for_load_state('networkidle')
 assert not page.locator('#sender-qr').is_visible()
 page.locator('#sender-search').fill('بروكر');page.locator('#sender-groups summary').click()
 page.get_by_role('button',name='إرسال اختبار فعلي').click()
 assert posts[-1]=={'action':'test','groupId':'1'}
 assert page.locator('#ui-toasts [data-kind=info]').filter(has_text='تم طلب اختبار').is_visible()
 page.locator('#sender-search').fill('');page.locator('#sender-filter').select_option('paused')
 assert '24 من 25' in page.locator('#sender-count').inner_text()
 page.locator('#sender-filter').select_option('all')
 page.get_by_role('link',name='لوحة التحكم',exact=True).click()
 page.locator('#overview').wait_for(state='visible')
 assert page.locator('#schedule-status').inner_text()=='النشر التلقائي مفعل'
 page.screenshot(path=str(repo.parent/'glass-overview.png'),full_page=True,animations='disabled')
 page.get_by_role('link',name='الإعدادات',exact=True).click()
 assert page.locator('#settings input[type=time]').count()==1
 assert page.locator('#time').input_value()=='11:00'
 assert not page.locator('#plan').is_enabled()
 assert '80 شهرًا' in page.locator('#plan').inner_text()
 assert 'صياغة الرسالة بالكامل' in page.locator('#sender-copy-state').inner_text()
 page.get_by_role('link',name='الجروبات',exact=True).click()
 page.locator('#sender-group-view').wait_for(state='visible')
 page.evaluate('window.scrollTo(0,0)')
 page.screenshot(path=str(repo.parent/'glass-desktop.png'),full_page=True,animations='disabled')
 page.set_viewport_size({'width':390,'height':844})
 page.screenshot(path=str(repo.parent/'glass-mobile.png'),full_page=True,animations='disabled')
 assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
 page.screenshot(path=str(repo.parent/'glass-mobile.png'),full_page=True,animations='disabled')
 assert len(posts)==3,posts
 assert page.locator('#group-count').inner_text()=='25'
 page.goto('https://sender-test.invalid/#sender-panel')
 page.locator('#sender-connection-view').wait_for(state='visible')
 assert page.get_by_role('link',name='ربط الواتساب',exact=True).get_attribute('aria-current')=='page'
 page.get_by_role('tab',name='الربط والمزامنة',exact=True).focus()
 page.keyboard.press('ArrowLeft')
 assert page.get_by_role('tab',name='إعدادات الإرسال',exact=True).get_attribute('aria-selected')=='true'
 page.get_by_role('link',name='الحملات',exact=True).click()
 page.locator('#campaign').wait_for(state='visible');page.locator('#new-campaign').click()
 page.locator('#campaign-name').fill('حملة ديسمبر');page.locator('#campaign-start').fill('2026-12-02')
 page.locator('#refresh').click();page.get_by_text('رسالة العميل للوحدة A',exact=True).wait_for()
 assert campaign_posts[0]['action']=='create' and campaign_posts[0]['startDate']=='2026-12-02'
 assert page.locator('#download').is_enabled()
 generate_failure=True;page.locator('#refresh').click()
 page.get_by_text('تعذر الوصول لمصدر العروض أو توليد الرسالة. المعاينة السابقة محفوظة؛ أعد المحاولة.',exact=True).wait_for()
 assert page.locator('#post').inner_text()=='رسالة العميل للوحدة A'
 assert page.locator('#download').is_enabled()
 generate_failure=False;page.locator('#refresh').click();page.get_by_text('رسالة العميل للوحدة B',exact=True).wait_for()
 assert campaign_posts[-1]['avoid']=={'code':'A','floor':'first'}
 save_failure=True;page.locator('#prepare').click()
 page.get_by_text('تعذر حفظ الحملة الآن؛ المعاينة السابقة محفوظة ويمكن إعادة المحاولة.',exact=True).wait_for()
 assert page.locator('#post').inner_text()=='رسالة العميل للوحدة B'
 assert page.locator('#download').is_enabled() and page.locator('#prepare').is_enabled()
 save_failure=False;page.locator('#prepare').click()
 page.get_by_text('تم حفظ الحملة. ستأخذ دورها بدءًا من 2026-12-02 على موعد البداية العام.',exact=True).wait_for()
 assert not page.locator('#prepare').is_enabled()
 assert queue_items[0]['status']=='scheduled'
 page.set_viewport_size({'width':1280,'height':900});page.screenshot(path=str(repo.parent/'campaign-editor-desktop.png'),full_page=True,animations='disabled')
 page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth');page.screenshot(path=str(repo.parent/'campaign-editor-mobile.png'),full_page=True,animations='disabled')
 page.reload();page.wait_for_load_state('networkidle');page.get_by_role('button',name='فتح الحملة',exact=True).click();page.get_by_text('رسالة العميل للوحدة B',exact=True).wait_for()
 assert page.locator('#post').inner_text()=='رسالة العميل للوحدة B'
 assert page.locator('#campaign-start').input_value()=='2026-12-02'
 assert not page.locator('#refresh').is_enabled()
 page.locator('#cancel-campaign').click();page.get_by_text('تم إلغاء الجدولة قبل التنفيذ.',exact=True).wait_for()
 page.get_by_role('link',name='الجروبات',exact=True).click()
 page.locator('#sender-search').fill('بروكر');page.locator('#sender-groups summary').click()
 form=page.locator('#sender-groups .group-form')
 assert form.get_by_role('checkbox',name='تصريح بروكر').is_checked()
 form.locator('select').select_option('123458@g.us')
 assert not form.get_by_role('checkbox',name='تصريح بروكر').is_checked()
 assert not form.get_by_role('checkbox',name='تفعيل بروكر').is_checked()
 page.reload();page.wait_for_load_state('networkidle')
 page.get_by_role('link',name='الجروبات',exact=True).click()
 before=len(posts)
 page.locator('#sender-search').fill('بروكر')
 page.locator('#sender-select-all').check()
 assert len(posts)==before
 assert '25 من 25 محدد' in page.locator('#sender-selection').inner_text()
 page.locator('#sender-search').fill('')
 page.locator('#sender-next').click()
 assert all(c.is_checked() for c in page.locator('#sender-groups input[aria-label^="تفعيل "]').all())
 page.locator('#sender-prev').click()
 pause=page.get_by_role('switch',name='إيقاف الجدولة مؤقتًا لـ بروكر',exact=True)
 row=page.locator('#sender-groups details[data-group-id="1"]')
 assert not row.get_attribute('open')
 pause.click()
 assert pause.get_attribute('aria-checked')=='true'
 assert row.get_attribute('open') is None
 assert len(posts)==before
 assert '24 من 25 محدد' in page.locator('#sender-selection').inner_text()
 pause.focus();page.keyboard.press('Space')
 assert pause.get_attribute('aria-checked')=='false' and row.get_attribute('open') is None
 page.keyboard.press('Space')
 assert pause.get_attribute('aria-checked')=='true' and row.get_attribute('open') is None
 row.locator('summary').click()
 assert row.locator('.permission-controls input[type=checkbox]').count()==2
 row.get_by_role('checkbox',name='تفعيل بروكر',exact=True).uncheck()
 page.locator('#sender-save-groups').click()
 page.get_by_text('تم حفظ التحديد لـ 25 جروب. الإرسال يخضع للموعد والفاصل والحد اليومي.',exact=True).wait_for()
 assert len(posts)==before+1 and posts[-1]['action']=='groups'
 assert len(posts[-1]['groups'])==25
 assert state['groups'][0]['enabled'] is False and state['groups'][0]['paused'] is True
 assert all(g['enabled'] and g['permitted'] and not g['paused'] for g in state['groups'][1:])
 bulk_failure=True
 page.locator('#sender-select-all').check()
 page.locator('#sender-save-groups').click()
 page.get_by_text('لم يتم حفظ التحديد؛ قد يكون ربط جروب تغير أو أصبح غير متاح. راجع التعديلات وأعد المحاولة.',exact=True).wait_for()
 assert '25 تعديل غير محفوظ' in page.locator('#sender-selection').inner_text()
 page.locator('#sender-discard-groups').click()
 assert 'غير محفوظ' not in page.locator('#sender-selection').inner_text()
 assert not page.locator('#sender-select-all').is_checked()
 page.set_viewport_size({'width':390,'height':844})
 assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
 state['connection']={'enabled':True,'session_ready':True,'control':None}
 page.goto('https://sender-test.invalid/#whatsapp');page.wait_for_load_state('networkidle')
 page.locator('#sender-generate-qr').click()
 page.get_by_text('الطلب محفوظ؛ اضغط متابعة الربط لبدء التشغيل الآن. الإرسال مقفول.',exact=True).wait_for()
 assert posts[-1]['action']=='qr'
 assert page.locator('#sender-generate-qr').is_enabled()
 assert page.locator('#sender-pairing-placeholder').is_visible()
 assert 'متابعة الربط' in page.locator('#sender-generate-qr').inner_text()
 assert page.locator('#sender-disconnect').is_enabled()
 assert page.locator('#sender-auto').is_disabled() and not page.locator('#sender-auto').is_checked()
 assert page.locator('#sender-manual').is_disabled() and not page.locator('#sender-manual').is_checked()
 state['connection']['enabled']=True;state['connection']['session_ready']=False
 state['connection']['control']['result']='waiting_scan'
 state['qr']='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aE9sAAAAASUVORK5CYII='
 page.reload();page.wait_for_load_state('networkidle')
 assert page.locator('#sender-qr').is_visible()
 page.locator('#sender-disconnect').click()
 page.get_by_text('الطلب محفوظ؛ اضغط متابعة الربط لبدء التشغيل الآن. الإرسال مقفول.',exact=True).wait_for()
 assert posts[-1]['action']=='disconnect' and not page.locator('#sender-qr').is_visible()
 state['connection']={'enabled':False,'session_ready':False,'control':{'kind':'disconnect','result':'disconnected','done_at':'2026-11-29'}}
 page.reload();page.wait_for_load_state('networkidle')
 assert page.locator('#sender-disconnect').is_disabled()
 assert page.locator('#sender-generate-qr').is_enabled()
 assert 'تم فصل الرقم' in page.locator('#sender-connection-notice').inner_text()
 state['connection']={'enabled':True,'session_ready':True,'control':{'kind':'link','result':'linked','done_at':'2026-11-29'}}
 page.reload();page.wait_for_load_state('networkidle')
 assert page.locator('#sender-auto').is_enabled() and not page.locator('#sender-auto').is_checked()
 assert page.locator('#sender-manual').is_enabled() and not page.locator('#sender-manual').is_checked()
 assert 'تم ربط الرقم' in page.locator('#sender-connection-notice').inner_text()
 state['connection'].update(status='idle',label='جلسة الرقم محفوظة · العامل في الانتظار',description='العامل يتصل بواتساب عند وجود إرسال مستحق ثم يغلق الاتصال.')
 state['linked']=False;state['online']=True
 page.reload();page.wait_for_load_state('networkidle')
 assert 'العامل في الانتظار' in page.locator('#sender-state').inner_text()
 assert 'QR' not in page.locator('#sender-pairing-help').inner_text()
 assert page.locator('#wa-card').inner_text()=='جلسة الرقم محفوظة'
 state['connection'].update(status='connection_error',label='جلسة الرقم محفوظة · تعذر اتصال عامل الإرسال',description='آخر محاولة اتصال للعامل انتهت بمهلة انتظار.')
 page.reload();page.wait_for_load_state('networkidle')
 assert 'مهلة انتظار' in page.locator('#sender-pairing-help').inner_text()
 assert 'غير متصل' not in page.locator('#sender-state').inner_text()
 assert page.locator('#wa-card').inner_text()=='تعذر اتصال العامل'
 assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
 page.get_by_role('link',name='تقارير الإرسال',exact=True).click()
 page.locator('#reports-content').wait_for(state='visible')
 assert page.locator('#reports-scope').input_value()=='active'
 assert 'المفعّلة حاليًا فقط' in page.locator('#reports-scope-note').inner_text()
 assert 'مهلة الاتصال' in page.locator('#reports-diagnosis').inner_text()
 assert page.locator('#reports-summary .report-stat').count()==6
 assert '<script>' in page.locator('#reports-rows').inner_text()
 page.locator('#reports-rows > details > summary').click()
 assert 'في الطابور' in page.locator('#reports-rows').inner_text()
 page.locator('#reports-status').select_option('sent');page.locator('#reports-apply').click()
 page.get_by_text('تم الإرسال — قبله واتساب',exact=True).wait_for()
 assert page.locator('#reports-runs a').get_attribute('href').endswith('/123')
 page.locator('#reports-scope').select_option('all')
 page.get_by_text('السجل والأعداد تشمل كل الجروبات، ومنها الموقوفة. ظهور سجل قديم لا يفعّل الإرسال.',exact=True).wait_for()
 if page.locator('#reports-rows > details').get_attribute('open') is None:page.locator('#reports-rows > details > summary').click()
 assert 'خارج الإرسال التلقائي' in page.locator('#reports-rows').inner_text()
 assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
 queue_items[0]['post']='المقدم 142,281.25 جنيه والقسط 142,281.25 جنيه'
 page.get_by_role('link',name='الحملات',exact=True).click()
 page.get_by_role('button',name='فتح الحملة',exact=True).click()
 page.locator('#copy').click()
 page.get_by_text('تم نسخ الرسالة بتنسيق أرقام مناسب لواتساب.',exact=True).wait_for()
 assert page.evaluate('window.copiedText').count('\u2066`142,281.25`\u2069')==2
 page.get_by_role('link',name='تقارير الإرسال',exact=True).click()
 page.locator('#reports-content').wait_for(state='visible')
 authorized=False;page.reload();page.wait_for_load_state('networkidle')
 assert not page.locator('#reports-content').is_visible()
 assert not page.locator('#sender-panel').is_visible()
 assert not page.locator('#sender-qr').is_visible()
 assert not errors,errors
 browser.close()
print('PASS: tabs, 25-group pagination/search/filter, single daily start, no group times, dated campaign create/generate/save/reopen/cancel, preserved previews on failures, QR, authorization and mobile width; no unintended requests or JS errors')
