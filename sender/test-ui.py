import json
from pathlib import Path
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[1]
state={'ok':True,'online':True,'linked':False,'qr':'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aE9sAAAAASUVORK5CYII=','detail':'scan_qr','settings':{'auto_enabled':False,'manual_enabled':False,'gap_min':10,'gap_max':15,'daily_limit':50},'directory':[{'jid':'123456@g.us','subject':'جروب اختبار'}],'groups':[{'id':'1','name':'بروكر','jid':'123456@g.us','enabled':True,'permitted':True,'daily_time':'11:00:00','paused':False,'today_status':None,'test_status':None}]}
posts=[];errors=[];authorized=True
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
   if path=='/api/admin-dashboard':r.fulfill(status=401,json={'ok':False})
   else:r.fulfill(json={'database':'connected','state':'passed'})
   return
  file=repo/'public'/('index.html' if path=='/' else path.lstrip('/'))
  r.fulfill(body=file.read_bytes(),content_type='text/html; charset=utf-8' if file.suffix=='.html' else 'application/javascript; charset=utf-8' if file.suffix=='.js' else 'text/css; charset=utf-8')
 page.route('https://sender-test.invalid/**',route)
 page.goto('https://sender-test.invalid/');page.wait_for_load_state('networkidle')
 assert page.locator('#sender-panel').is_visible()
 assert page.locator('#sender-qr').is_visible()
 assert not page.locator('#sender-auto').is_checked()
 assert page.get_by_role('button',name='إرسال اختبار فعلي').is_disabled()
 page.locator('#sender-auto').check();page.locator('#sender-manual').check();page.locator('#sender-save').click()
 page.get_by_text('تم حفظ إعدادات الإرسال',exact=True).wait_for()
 assert posts[-1]['auto'] is True and posts[-1]['manual'] is True
 state['linked']=True;state['qr']=None
 page.reload();page.wait_for_load_state('networkidle')
 assert not page.locator('#sender-qr').is_visible()
 page.get_by_role('button',name='إرسال اختبار فعلي').click()
 assert posts[-1]=={'action':'test','groupId':'1'}
 authorized=False;page.reload();page.wait_for_load_state('networkidle')
 assert not page.locator('#sender-panel').is_visible()
 assert not page.locator('#sender-qr').is_visible()
 assert not errors,errors
 browser.close()
print('PASS: QR visibility, default-off switches, explicit settings and test request, linked state, unauthorized redaction, no JS errors (mock API)')
