# Cairo Plaza Broker Automation

## التجهيز اليومي التلقائي

يضبط `BROKER_DAILY_START_DATE` في بيئة الإنتاج على تاريخ القاهرة المسموح للبدء (YYYY-MM-DD).
يجهز المجدول حملة واحدة يوميًا من مخزون الأوفرات الحي، خلال الساعة السابقة لموعد الإرسال العام أو بعده عند إعادة المحاولة.
يختار أصغر مساحة داخلية متاحة في كل دور، ويعطي الأولوية للدور الذي لم يظهر منذ أطول مدة. تتقدم الحملة اليدوية المجدولة صراحة لنفس اليوم، ولا تُرحل الحملات القديمة. تُستبعد الوحدات التي ظهر لها إرسال سابق أو نتيجة غير مؤكدة في السجل.
إذا تعذر نص الذكاء الاصطناعي، يستخدم القالب المتحقق من بيانات الوحدة. عند نفاد العروض المختلفة أو تعذر إثبات صحة السعر/التوفر/PDF لا يرسل النظام عرضًا قديمًا.
موعد الإرسال العام وشروط التصريح والجدول والفاصل كما هي. نجاح المهمة لا يعني التسليم: راجع نتيجة إرسال كل جروب؛ لا تُعاد نتيجة واتساب غير المؤكدة تلقائيًا.

## تفاعل الواجهة وتقليل الطلبات

الإشعارات تؤكد الحفظ بعد رد السيرفر، وتفرّق طلبات الربط أو الإرسال المسجلة عن اكتمالها. الأزرار تعرض حالة الانشغال وتمنع الضغط المتكرر، والأخطاء تحتفظ بالمدخلات والمعاينة السابقة. لا تعيد الواجهة أي طلب تعديل تلقائيًا.

تتحدث الصفحة المفتوحة فقط كل ٣٠ ثانية، ويتوقف التحديث عندما يختفي التبويب. تبقى متابعة QR كل ثانيتين أثناء الربط. تستخدم قائمة الحملات رد الحفظ أو التوليد مباشرة بدل إعادة جلبها، وتحتفظ التقارير بالتفاصيل المفتوحة. لا يتغير مسار التحقق من العروض أو سياسة الإرسال.

للتحقق من التفاعل والطلبات: `python sender/test-ui.py` و`python sender/test-feedback.py` (Chrome وPlaywright). الاختبارات تستخدم بيانات وطلبات بديلة فقط، بما فيها محاكاة الحافظة وأخطاء السيرفر والتبويب المخفي.

## عرض الأرقام في واتساب

طبّق `db/018_whatsapp_sent_text.sql` قبل النشر. يُحفظ نص الإرسال الفعلي مستقلًا عن نص الحملة المعتمد، مع تثبيت اتجاه الأرقام الكاملة من اليسار لليمين وتنسيق inline code، في الكابشن والنص المنفصل وزر النسخ. لا تتغير القيم أو الفواصل أو الكسور أو بصمة العرض، ولا يُعدل التحديث الرسائل السابقة أو يعيد إرسالها. اختبارات النقل تستخدم اتصالًا بديلًا ولا ترسل إلى حسابات حقيقية.

## هوية الحملة المرسلة

طبّق `db/016_campaign_dispatch_identity.sql` ثم `db/017_sender_queue_activation.sql` قبل نشر إصلاح هوية الحملة. الصلاحيات الإضافية للعامل تقتصر على تفعيل الصفوف المحفوظة وربطها بالحملة اليومية؛ لا يستطيع إنشاء مسودات أو تعديل نصها. لا يُسمح بإرسال صف يومي منفرد: يجب أن يطابق معرّف ونسخة ونص ووحدة وبصمة العرض للحملة المحفوظة والمفعّلة. التجهيز المجدول وعامل الإرسال ينشطان الحملات المحفوظة فقط، مع أولوية تاريخ اليوم قبل الحملات المتأخرة، ولا ينشئان وحدة عشوائية بديلة.

يُحفظ نص ووحدة وهوية الحملة وقت بدء إرسال كل جروب؛ لا تعيد التقارير ربط الرسائل السابقة بمحتوى جديد عند تصحيح اليوم. الرسائل التي أُرسلت بمحتوى مختلف تُعلَّم بوضوح، ولا يُعاد إرسالها تلقائيًا. الصفوف اليومية القديمة غير المرتبطة بحملة محفوظة تتوقف عند تعارض الهوية، وتتطلب مراجعة؛ لا تُستبدل بصمت.

## تقارير الإرسال

طبّق `db/015_delivery_reports.sql` قبل النشر. صفحة **تقارير الإرسال** تعرض أعداد اليوم، وفلاتر التاريخ والحالة والجروب، ونص الحملة، ومحاولات كل جروب وسبب الانتظار أو الفشل، وروابط تشغيل GitHub. «تم الإرسال» يعني وجود مرجع قبول من واتساب، ولا يعني قراءة أعضاء الجروب. النتائج غير المؤكدة لا يعاد إرسالها تلقائيًا.

سجل الرسائل القديم يظل ظاهرًا؛ تفاصيل تشغيل العامل وأسباب اتصال واتساب تبدأ من هذا التحديث. لا تُعرض جلسات أو أسرار في التقارير. لا تضيف الصفحة أو تغيّر إرسالًا. لاختبار الاتصال وحده، شغّل connection.yml يدويًا مع `dry_run=false, probe=true`: يستخدم الجلسة الحالية دون توليد QR أو فصلها أو إرسال رسالة.

For external timing of the existing GitHub workflows, see [مشغّل Cloudflare المنفصل](scheduler/README.ar.md). This component has no WhatsApp session or database credentials; it uses a repository-scoped dispatch token only.

Cloud sender: [خطوات GitHub Actions والتكلفة والاختبار بدون إرسال](docs/github-sender.ar.md). New cloud execution defaults to dry-run and refuses private repositories to avoid spending private Actions minutes. No real delivery was tested.

Independent Arabic campaign preparation with an OAuth-protected Vercel dashboard and an optional local Baileys sender. Offer calculations and PDF validation use the existing shared pipeline. Demo data is synthetic; never publish it.

See [Arabic setup and limitations](sender/README.ar.md). Apply migration 008 after 001–007 before deploying the new sender dashboard. Automatic publication and manual test sending default to off; both require explicit dashboard switches and per-group permission.

Run `npm test` from this directory. For the sender, install with `npm ci --ignore-scripts --prefix sender` and run `npm test --prefix sender`. Keep this entire project on the sender machine because it imports the shared `src` pipeline. No incoming HTTP service is started by sender.

Deployment verified on 2026-11-28: migration 008 applied to the existing Neon production database, dashboard published to its existing Vercel project, scoped sender-token update deployed to the existing Offer Generator Worker, and the local sender is running with automatic and manual sending disabled. Live plans and inventory reads passed. QR generation was observed; WhatsApp account pairing and actual message delivery remain unverified until the owner scans the QR. Never interpret a generated QR as a connected account.

## فصل الرقم وتوليد QR من الداشبورد

طبّق `db/014_connection_controls.sql` مرة واحدة قبل نشر هذا الإصدار. لا يغيّر التحديث مفاتيح الإرسال الحالية أو جلسة الرقم المتصل.

من **ربط الواتساب ← الربط والمزامنة**:

- **فصل الرقم** يقفل الإرسال التلقائي واليدوي فور حفظ الطلب، ثم يفصل جهاز المشروع المرتبط ويحذف جلسته المشفرة من Neon بعد تأكيد الفصل. لا يحذف حساب واتساب من الهاتف أو الجروبات أو الحملات المحفوظة.
- **توليد QR جديد** يقفل الإرسال ويستبدل جلسة المشروع السابقة، ثم يعرض رمزًا يتحدث تلقائيًا. يطلب الزر تشغيل عامل الربط مباشرة، ثم امسح الرمز من الأجهزة المرتبطة في تطبيق واتساب عند ظهوره. تجهيز GitHub أو انتظار قفل الجلسة قد يستغرق وقتًا. مهلة المسح ٣ دقائق لكل محاولة؛ يوجد حد أقصى ٣ محاولات، ثم اطلب الربط مجددًا عند الحاجة.
- يمكنك ضغط **فصل الرقم** أثناء انتظار مسح QR لإلغاء طلب الربط السابق.
- بعد نجاح الربط، يظل الإرسال مقفولًا حتى تفعّله من إعدادات الإرسال. تظل أسماء الجروبات وربطها والحملات محفوظة، ويُحدَّث دليل الجروبات للحساب الجديد.

الأوامر تمر عبر Neon ويعالجها عامل GitHub تحت قفل الجلسة. زر الربط يستدعي connection.yml فورًا عبر Cloudflare بهوية Vercel الموقعة للمشروع والإنتاج فقط؛ عند تعذر الاستدعاء تظل دورة التشغيل كل خمس دقائق احتياطية. الضغط المتكرر يتابع طلب الربط القائم دون محو الجلسة مرة أخرى. لا يحتاج هذا التحديث أسرارًا جديدة أو اتصالًا واردًا لجهازك. التشغيل اليدوي `dry_run=true` لا ينفذ أوامر الربط أو الفصل ولا يتصل بواتساب.


### معالجة تجاوز موارد خدمة الأوفرات

تستخدم اتصالات الأوفرات صيغة `node-v1` المصادق عليها لحساب نفس جدول السداد محليًا على Node، ثم تطلب مدخلات PDF بعد فحص المخزون والـsnapshot في مصدر الأوفرات. محرك الحساب وPDF الموجود في `src/vendor/offer-engine.mjs` مولد من كود خدمة الأوفرات نفسه، ولا يحتوي بيانات حسابات أو أسرار. لا يُحمّل في المتصفح. ملف التراخيص يحدد مصدره؛ إعادة بنائه من خدمة الأوفرات تتم بواسطة `scripts/build-broker-node.mjs` بعد أي تعديل مالي أو تصميم PDF. المعاينة لا تُستبدل إلا بعد نجاح الصياغة وPDF والفحص الحي الأخير. لا يفعّل هذا التعديل الإرسال.
