---
title: Mahrous Express
emoji: ⚡
colorFrom: yellow
colorTo: green
sdk: docker
app_port: 7860
pinned: false
---

# محروس إكسبرس (Mahrous Express) — نظام إدارة شركة الشحن وتطبيق المناديب

نظام ويب متكامل باللغة العربية (RTL) بتصميم داكن فاخر لإدارة شركات الشحن الداخلي وتوصيل الطلبات وتحصيل الدفع عند الاستلام (COD)، مع استيراد Excel، باركود Code-128B، وتطبيق مناديب PWA.

## طريقة التشغيل المحلي
```bash
npm install
npm run build
npm start
```
ثم افتح المتصفح على: `http://localhost:4000`

---

## طريقة الرفع على السحابة (Cloud Deployment)

المشروع مجهّز بالكامل للرفع المباشر بملفات `Dockerfile` و `render.yaml` و `Procfile`:

### 1. الرفع على Render.com (مجاني وسريع)
1. ارفع الملفات على مستودع GitHub جديد (أو فك ملف `mahrous-express-cloud.zip` وارفعه).
2. ادخل على https://render.com ← **New +** ← **Blueprint** (أو **Web Service**).
3. اختر المستودع وسيكتشف `Dockerfile` و `render.yaml` تلقائياً ويبني الموقع ويمنحك رابط HTTPS جاهز (يعمل عليه تطبيق المناديب PWA وكاميرا الباركود على الموبايل!).

### 2. الرفع على Railway.app أو Koyeb أو Fly.io
1. ارفع المشروع إلى GitHub واربطه بالمنصة — ستكتشف `Dockerfile` تلقائياً.
2. يُفضل ربط قرص تخزين دائم (Volume) على المسار `/data` لحفظ قاعدة بيانات SQLite بشكل دائم عبر التحديثات.

### 3. التشغيل عبر Docker على أي سيرفر VPS
```bash
docker build -t mahrous-express .
docker run -d -p 4000:4000 -v mahrous_data:/data -e BARQ_SECRET=your-secret-key --name mahrous-express mahrous-express
```

---

## الحسابات التجريبية (كلمة المرور للجميع: `123456`)
- **مدير النظام**: `admin@barq.eg`
- **تاجر (متجر نون ستور)**: `merchant@barq.eg`
- **مندوب توصيل (تطبيق الموبايل)**: `courier@barq.eg`
