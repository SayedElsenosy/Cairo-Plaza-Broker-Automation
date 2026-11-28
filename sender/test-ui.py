import json
from pathlib import Path
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[1]
state={'ok':True,'online':True,'linked':False,'qr':'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aE9sAAAAASUVORK5CYII=','detail':'scan_qr','settings':{'auto_enabled':False,'manual_enabled':False,'gap_min':10,'gap_max':15,'daily_limit':50},'directory':[{'jid':'123456@g.us','subject':'جروب اختبار'}],'groups':[{'id':'1','name':'بروكر','jid':'123456@g.us','enabled':True,'permitted':True,'daily_time':'11:00:00','paused':False,'today_status':None,'test_status':None}]}
for i in range(2,26):
 state['groups'].append({'id':str(i),'name':f'جروب تجريبي {i:02}','jid':f'{123456+i}@g.us','enabled':False,'permitted':False,'daily_time':'11:00:00','paused':True,'today_status':None,'test_status':None})
 state['directory'].append({'jid':f'{123456+i}@g.us','subject':f'جروب تجريبي {i:02}'})
posts=[];root_posts=[];errors=[];authorized=True
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True,channel='chrome')
 page=browser.new_page(viewport={'width':1280,'height':900})
 page.on('pageerror',lambda e:errors.append(str(e)))
 def route(r):
  global authorized
  path=r.request.url.split('sender-test.invalid')[-1]
  if path=='/api/sender-dashboard':
   if not authorized:r.fulfill(status=401,json={'ok':False});return
   if r.request.method=='POST':
    b=r.request.post_data_json;posts.append(b)
    if b.get('action')=='settings':state['settings'].update(auto_enabled=b['auto'],manual_enabled=b['manual'],gap_min=b['min'],gap_max=b['max'],daily_limit=b['limit'])
    r.fulfill(json={'ok':True});return
   r.fulfill(json=state);return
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
 page.get_by_role('link',name='الحملة اليومية',exact=True).click()
 page.locator('#campaign').wait_for(state='visible')
 page.locator('#refresh').click();page.get_by_text('رسالة العميل للوحدة A',exact=True).wait_for()
 page.locator('#refresh').click();page.get_by_text('رسالة العميل للوحدة B',exact=True).wait_for()
 assert root_posts[0]=={'action':'preview'}
 assert root_posts[1]['avoid']=={'code':'A','floor':'first'}
 page.locator('#prepare').click()
 page.get_by_text('تم اعتماد الحملة — 2026-11-28 — B',exact=True).wait_for()
 assert root_posts[2]['expectedUnit']=={'code':'B','floor':'first'}
 assert root_posts[2]['expectedDraft']['template']=='AI template B'
 assert page.locator('#post').inner_text()=='رسالة العميل للوحدة B'
 authorized=False;page.reload();page.wait_for_load_state('networkidle')
 assert not page.locator('#sender-panel').is_visible()
 assert not page.locator('#sender-qr').is_visible()
 assert not errors,errors
 browser.close()
print('PASS: tabs, 25-group pagination/search/filter, single daily start, no group times, explicit group/settings/test requests, QR, authorization and mobile width; no unintended requests or JS errors')
