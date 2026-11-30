# مشغّل Cloudflare المجاني

هذا Worker منفصل اسمه cairo-plaza-broker-scheduler. يستدعي send.yml كل خمس دقائق، وprepare-daily.yml في الدقيقة ٧ من كل ساعة. الإرسال والتجهيز يظلان داخل GitHub Actions بالتحقق والفاصل والطابور الحالي. لا توجد فيه جلسة واتساب أو DATABASE_URL أو توكن الأوفرات، وله مسار POST /control محمي بهوية Vercel الموقعة الخاصة بداشبورد هذا المشروع في الإنتاج فقط. بقية المسارات تعيد 404؛ لا يفتح اتصال واتساب ولا يتيح تنفيذ الإرسال عبر HTTP.

deployment.json وصف النشر عبر Cloudflare API، وليس إعدادًا لتغيير أي Worker آخر. يبدأ ENABLED=false وDRY_RUN=true. تُجمّع worker.mjs مع control-trigger.mjs ومكتبة jose الموجودة في المشروع (مثل npm exec --yes --package=esbuild@0.28.2 -- esbuild scheduler/worker.mjs --bundle --format=esm --platform=browser --target=es2022 --outfile=../broker-scheduler-bundle.mjs)، وتُرفع النتيجة كوحدة ES module، ثم تضاف Cron Triggers الموجودة في crons. لا تغيّر خطة الحساب أو تشترك بخدمة مدفوعة.

أنشئ GitHub fine-grained PAT باسم Cairo Plaza Scheduler مخصصًا لمستودع Cairo-Plaza-Broker-Automation فقط، بصلاحية Actions: Read and write وMetadata: Read فقط. خزنه كـ Cloudflare secret باسم GITHUB_DISPATCH_TOKEN. لا تستخدم توكن GitHub العام الموجود على الجهاز، ولا ترفعه إلى Git أو المحادثة. اختر مدة انتهاء ودوّن موعد تجديده في إدارة الأسرار.

بعد إضافة السر، فعّل ENABLED=true مع DRY_RUN=true أولًا. تحقق من تشغيل GitHub ناتج من المشغّل ونتيجة dry-run بدون اتصال أو إرسال. بعدها DRY_RUN=false للتشغيل الفعلي المصرح به؛ مفاتيح GitHub والداشبورد وتصريح الجروبات تبقى مطلوبة. المفاتيح داخل Worker لا تتجاوز مفاتيح sender.

التوكن يحتاج Actions: write لأن GitHub يطلبها لاستدعاء workflow_dispatch. HTTP 200 أو 204 يعني قبول طلب التشغيل فقط؛ تحقق من اكتمال GitHub ومن سجلات Neon قبل اعتبار العامل ناجحًا. لا يعيد Worker نفس الطلب تلقائيًا عند انقطاع الشبكة، بل ينتظر الدورة التالية. قيود منع التكرار والفاصل موجودة في Neon.

قد يستغرق انتشار Cron Triggers على Cloudflare حتى ١٥ دقيقة. تابع أول تشغيل مجدول فعلي؛ نجاح اختبار محلي أو نشر الكود وحده لا يثبت عمل الجدولة. أبقِ تنبيه الداشبورد كما هو.

المراجع: [Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)، [حدود الخطة المجانية](https://developers.cloudflare.com/workers/platform/limits/)، [صلاحية GitHub المطلوبة](https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event).


## إعداد الحساب الحالي

التوكن المحدود الحالي ينتهي في 2026-12-29؛ جدده قبل هذا الموعد ثم حدّث GITHUB_DISPATCH_TOKEN كسر داخل Cloudflare. لا تحتاج لتغيير مفاتيح Neon أو جلسة واتساب. تاريخ الانتهاء موثق هنا فقط؛ قيمة التوكن غير محفوظة في أي ملف بالمشروع.

## طلب الربط المباشر

فعّل workers.dev مع إبقاء previews_enabled=false. العنوان المحدد في src/connection-trigger.mjs يستقبل الهوية التي يحقنها Vercel في طلب السيرفر بعد التحقق من تسجيل دخول صاحب الحساب والأصل. يتحقق Worker من توقيع Vercel ووقت الصلاحية ومعرّفي المشروع والفريق وبيئة production والـ audience والـ subject. لا تُنسخ أسرار GitHub إلى Vercel ولا أسرار Neon إلى Cloudflare. connection.yml يشغّل إدارة الربط والفصل فقط، ولا يرسل رسائل. التشغيل اليدوي له يبدأ dry_run=true.
