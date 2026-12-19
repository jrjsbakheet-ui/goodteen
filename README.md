# GoodTeen

منصة اجتماعية للمراهقين بواجهة عربية RTL: منشورات، ستوري/ريلز، لحظات، غرف صوتية، بث مباشر، محادثات لحظية، مستكشف مواقع، مساعد ذكي، ولوحة إدارة محمية بكلمة مرور.

## التشغيل

```bash
npm install
npm run build
npm start   # الخادم يخدم الـ client والـ API على 0.0.0.0:PORT
```

- `PORT` (افتراضي 3000)
- الاختبارات: `npm test` (11 اختبار API شامل)
- البيانات تُحفظ في `DATA_DIR` (افتراضي `server/data`).

## لوحة الإدارة

زر «الإدارة» يتطلب كلمة المرور. تُقرأ من `ADMIN_PASSWORD` وإن لم تُضبط يكون الافتراضي `goodteen-admin` (يمكن تغييرها من اللوحة نفسها). غيّرها فورًا عند النشر العام.

## متغيرات اختيارية (ميزات تعمل فقط عند وجود المفاتيح)

| الميزة | المتغيرات |
| --- | --- |
| الذكاء الاصطناعي | `OPENAI_API_KEY`, `AI_MODEL` (افتراضي `gpt-4o-mini`), `AI_BASE_URL` |
| ربط Google / YouTube OAuth | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| Google Drive | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` |
| Dropbox | `DROPBOX_ACCESS_TOKEN` |
| OneDrive | `ONEDRIVE_ACCESS_TOKEN` |
| pCloud | `PCLOUD_ACCESS_TOKEN` |
| Supabase Storage | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, (اختياري) `SUPABASE_BUCKET` (افتراضي `goodteen` — أنشئ الـ bucket من لوحة Supabase) |
| Cloudflare R2 | `CLOUDFLARE_R2_ENDPOINT`, `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY`, `CLOUDFLARE_R2_BUCKET` |
| GitHub Storage | `GITHUB_STORAGE_TOKEN` (fine-grained PAT بصلاحية Contents Read & Write), `GITHUB_STORAGE_REPO` (مثل `user/repo`)، اختياري `GITHUB_STORAGE_PATH` (افتراضي `media`) |
| Telegram Storage | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` (أنشئ بوت من @BotFather وأرسل له رسالة، أو أضفه لقناة/جروب) |

عند إضافة المفاتيح في Settings → Environment variables يعرض `/api/status` الخاص بالتنبيه بحالة كل تكامل بصدق (`connected` أو `needs_setup`) بدون إخفاء. كل ملف يُرفع يُخزَّن محليًا ثم يُنسخ تلقائيًا (mirror) لكل خدمات التخزين المهيأة دون أن يظهر ذلك للمستخدم.

### Supabase

1. أنشئ مشروعًا في Supabase.
2. Storage → أنشئ bucket باسم `goodteen` (أو أي اسم وحدد `SUPABASE_BUCKET`).
3. أضف `SUPABASE_URL` و`SUPABASE_SERVICE_ROLE_KEY` في الإعدادات.

### Cloudflare R2

1. أنشئ bucket في Cloudflare R2.
2. أنشئ API Token بصلاحية R2 Object Read & Write.
3. أضف `CLOUDFLARE_R2_ENDPOINT` (مثل `https://<account-id>.r2.cloudflarestorage.com`)، ومفاتيح الوصول، واسم الـ bucket.

### GitHub Pages

GitHub Pages يستضيف صفحات ثابتة فقط، وليس خادم Node/Express ولا الـ API ولا المحادثات اللحظية أو البث، لذلك لا يكفي هذا التطبيق بالكامل. التطبيق يُنشر عبر استضافة AppJet (خادم كامل) أو أي من المنصات التالية. يمكن استخدام GitHub Pages لصفحة تعريفية فقط إن رغبت.

## أكثر من 5 منصات استضافة مجانية

المشروع يحتوي ملفات تهيئة جاهزة؛ كل ما تحتاجه هو حسابك الخاص على المنصة وربط مستودع GitHub (branch: `appjet`) ثم إضافة متغيرات البيئة الاختيارية:

| المنصة | الملف الجاهز | الخطوات المختصرة |
| --- | --- | --- |
| AppJet (الحالي) | `Dockerfile` | منشور تلقائيًا على AppJet |
| Render (Free) | `render.yaml` | New → Blueprint → اختر المستودع (Docker + free plan) |
| Koyeb (Free) | `Dockerfile` | Create Service → GitHub → Docker → المنفذ 3000 |
| Railway | `railway.json` + `nixpacks.toml` | New Project → Deploy from GitHub → Dockerfile |
| Fly.io | `fly.toml` | `fly launch --no-deploy` ثم `fly deploy` |
| Back4App Containers / Heroku-compatible | `Procfile` + `app.json` | Deploy from GitHub → Container/Dockerfile → أضف `ADMIN_PASSWORD` |
| Zeabur / Coolify | `nixpacks.toml` أو `Dockerfile` | Deploy من GitHub، المنفذ 3000 |
| Replit | `.replit` | Import from GitHub ثم Run |

ملاحظات مهمة: الطبقات المجانية تنام بعد فترة خمول، ونظام الملفات غير دائم في معظمها — البيانات (الحسابات والمنشورات والملفات المرفوعة) قد تُفقد عند إعادة النشر إلا إذا استخدمت قرصًا دائمًا (Render Disk / Fly Volume / VPS). على أي منصة أخرى يمكنك تشغيل الأمر:

```bash
docker build -t goodteen . && docker run -p 3000:3000 -e ADMIN_PASSWORD=your-pass -e DATA_DIR=/home/appjet/data -v goodteen-data:/home/appjet/data goodteen
```

هذه الملفات لا تنشر شيئًا تلقائيًا على المنصات الخارجية؛ التنشيط يحتاج إنشاء حسابك الخاص على المنصة.
