from pathlib import Path
from collections import Counter
from playwright.sync_api import sync_playwright

repo=Path(__file__).resolve().parents[1]
counts=Counter();held=[];errors=[];hold=True;fail=False
sender={'ok':True,'online':False,'linked':False,'settings':{'auto_enabled':False,'manual_enabled':False,'gap_min':10,'gap_max':15,'daily_limit':50},'connection':{'enabled':True,'session_ready':True,'status':'idle','label':'جلسة الرقم محفوظة','description':'العامل في الانتظار','control':None},'directory':[],'groups':[]}
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True,channel='chrome')
 page=browser.new_page(viewport={'width':1280,'height':900})
 page.clock.install()
 page.on('pageerror',lambda error:errors.append(str(error)))
 def route(r):
  global hold,fail
  if not r.request.url.startswith('https://feedback-test.invalid/'):r.fulfill(status=204);return
  path=r.request.url.split('feedback-test.invalid')[-1].split('?')[0]
  if path.startswith('/api/'):
   counts[(path,r.request.method)]+=1
   if path=='/api/admin-dashboard':
    if r.request.method=='POST':
     if hold:held.append(r);return
     r.fulfill(status=503 if fail else 200,json={'ok':not fail});return
    r.fulfill(json={'ok':True,'settings':{'daily_time':'11:00:00','generation_enabled':False},'verification':{'state':'passed'},'groups':[],'campaigns':[],'today':'2026-11-30'});return
   if path=='/api/sender-dashboard':r.fulfill(json=sender);return
   if path=='/api/campaigns':r.fulfill(json={'ok':True,'today':'2026-11-30','campaigns':[]});return
   if path=='/api/delivery-reports':
    r.fulfill(json={'ok':True,'today':'2026-11-30','date':'2026-11-30','scope':'active','summary':[],'runtime':{'connection_enabled':True,'session_ready':True,'auto_enabled':False,'campaign_ready':True,'daily_time':'11:00:00','gap_min':10,'gap_max':15,'daily_limit':50},'rows':[{'id':'1','group_name':'جروب اختبار','status':'pending','kind':'auto','attempts':0,'preflight_failures':0,'history':[],'message':'رسالة تجريبية'}],'runs':[],'total':1,'page':1,'pages':1});return
   r.fulfill(json={'ok':True});return
  file=repo/'public'/('index.html' if path=='/' else path.lstrip('/'))
  r.fulfill(body=file.read_bytes(),content_type='text/html; charset=utf-8' if file.suffix=='.html' else 'application/javascript; charset=utf-8' if file.suffix=='.js' else 'text/css; charset=utf-8')
 page.route('**/*',route)
 page.goto('https://feedback-test.invalid/#settings');page.wait_for_load_state('networkidle')
 assert counts[('/api/admin-dashboard','GET')]==1
 assert sum(value for (path,method),value in counts.items() if path!='/api/admin-dashboard')==0
 page.locator('#time').fill('13:15');page.locator('#save-settings').click()
 page.wait_for_function("document.getElementById('save-settings').getAttribute('aria-busy')==='true'")
 assert page.locator('#ui-progress').is_visible()
 assert page.locator('#ui-toasts [data-kind=success]').count()==0
 page.evaluate("document.getElementById('save-settings').click()")
 assert counts[('/api/admin-dashboard','POST')]==1
 hold=False;held.pop().fulfill(json={'ok':True})
 page.locator('#ui-toasts [data-kind=success]').wait_for()
 assert page.locator('#daily-time').inner_text()=='13:15'
 assert counts[('/api/admin-dashboard','GET')]==1
 page.wait_for_function("!document.getElementById('save-settings').hasAttribute('aria-busy')")
 assert not page.locator('#ui-progress').is_visible()
 page.screenshot(path=str(repo.parent/'feedback-desktop.png'),full_page=True,animations='disabled')
 successes=page.locator('#ui-toasts [data-kind=success]').count()
 fail=True;page.locator('#time').fill('13:20');page.locator('#save-settings').click()
 page.locator('#ui-toasts [data-kind=error]').wait_for()
 assert page.locator('#time').input_value()=='13:20'
 assert page.locator('#daily-time').inner_text()=='13:15'
 assert page.locator('#ui-toasts [data-kind=success]').count()==0
 page.locator('#ui-toasts [data-kind=error] button').click()
 assert page.locator('#ui-toasts [data-kind=error]').count()==0
 before=counts[('/api/admin-dashboard','POST')]
 page.locator('#time').fill('');page.locator('#save-settings').click()
 assert page.locator('#time').get_attribute('aria-invalid')=='true'
 assert counts[('/api/admin-dashboard','POST')]==before
 page.set_viewport_size({'width':390,'height':844})
 assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 page.screenshot(path=str(repo.parent/'feedback-mobile.png'),full_page=True,animations='disabled')
 page.get_by_role('link',name='الحملات',exact=True).click()
 page.locator('#new-campaign').click();page.locator('#campaign-name').fill('');page.locator('#refresh').click()
 assert page.locator('#campaign-name').get_attribute('aria-invalid')=='true'
 assert counts[('/api/campaigns','POST')]==0
 page.get_by_role('link',name='تقارير الإرسال',exact=True).click();page.locator('#reports-content').wait_for(state='visible')
 page.locator('#reports-rows > details > summary').click()
 page.locator('#reports-refresh').click()
 page.wait_for_function("!document.getElementById('reports-refresh').hasAttribute('aria-busy')")
 assert page.locator('#reports-rows > details').get_attribute('open') is not None
 campaign_before=counts[('/api/campaigns','GET')];reports_before=counts[('/api/delivery-reports','GET')]
 page.clock.run_for(31000);page.wait_for_load_state('networkidle')
 assert counts[('/api/campaigns','GET')]==campaign_before
 assert counts[('/api/sender-dashboard','GET')]==0
 assert counts[('/api/delivery-reports','GET')]==reports_before+1
 page.evaluate("Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));")
 before=dict(counts);page.clock.run_for(60000);assert dict(counts)==before
 page.evaluate("Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));")
 page.wait_for_load_state('networkidle')
 sender['connection'].update(session_ready=False,status='linking',control={'kind':'link','result':'waiting_scan','done_at':None})
 page.get_by_role('link',name='ربط الواتساب',exact=True).click();page.wait_for_load_state('networkidle')
 page.wait_for_function("document.getElementById('sender-state').dataset.connectionState==='linking'")
 before=counts[('/api/sender-dashboard','GET')]
 with page.expect_response(lambda response:'/api/sender-dashboard' in response.url):page.clock.run_for(5000)
 page.wait_for_load_state('networkidle')
 assert counts[('/api/sender-dashboard','GET')]>=before+1,(before,dict(counts))
 page.get_by_role('link',name='الإعدادات',exact=True).click();page.wait_for_load_state('networkidle')
 before=dict(counts);page.clock.run_for(31000);assert dict(counts)==before
 page.get_by_role('link',name='ربط الواتساب',exact=True).click()
 page.get_by_role('tab',name='إعدادات الإرسال',exact=True).click()
 page.locator('#sender-min').fill('0')
 before=counts[('/api/sender-dashboard','POST')]
 page.locator('#sender-save').click()
 assert page.locator('#sender-min').get_attribute('aria-invalid')=='true'
 assert counts[('/api/sender-dashboard','POST')]==before
 page.locator('#sender-min').fill('10')
 assert page.locator('#sender-min').get_attribute('aria-invalid') is None
 assert not errors,errors
 browser.close()
print('PASS: confirmed-save toast, failure preserves edits, busy and duplicate-click protection, validation before requests, open reports retained, visible-page polling only, hidden-tab pause and fast QR polling')
