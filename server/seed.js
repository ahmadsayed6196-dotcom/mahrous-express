import { db, initSchema } from './db.js';
import { hashPassword } from './auth.js';

function daysAgo(days, hoursOffset = 0) {
  const d = new Date(Date.now() - days * 86400000 - hoursOffset * 3600000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function seedIfEmpty() {
  initSchema();
  const count = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  if (count > 0) return false;

  const insertUser = db.prepare(
    'INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?)'
  );
  const insertZone = db.prepare(
    'INSERT INTO zones (name, code, shipping_fee, return_fee, extra_kg_fee, estimated_days) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const insertMerchant = db.prepare(
    `INSERT INTO merchants (user_id, store_name, owner_name, phone, email, address, zone_id, payout_method, payout_account, custom_discount, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertCourier = db.prepare(
    `INSERT INTO couriers (user_id, name, phone, national_id, vehicle_type, vehicle_plate, zone_id, commission_per_delivery, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertSettlement = db.prepare(
    `INSERT INTO settlements (reference_no, type, entity_id, entity_name, shipments_count, total_cod, total_shipping_fees, total_return_fees, total_commissions, net_amount, payment_method, notes, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertShipment = db.prepare(
    `INSERT INTO shipments (
      tracking_number, merchant_id, courier_id, zone_id,
      recipient_name, recipient_phone, recipient_alt_phone, recipient_city, recipient_address,
      item_description, weight_kg, pieces_count, fragile, allow_open, notes,
      payment_type, cod_amount, shipping_fee, return_fee, courier_commission, merchant_net,
      status, cod_collected, courier_settled, merchant_settled, courier_settlement_id, merchant_settlement_id,
      created_at, updated_at, delivered_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertEvent = db.prepare(
    `INSERT INTO shipment_events (shipment_id, status, location, note, actor_name, actor_role, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  // 1. Zones
  const zonesData = [
    ['القاهرة', 'CAI', 55, 25, 10, '24 ساعة'],
    ['الجيزة', 'GIZ', 55, 25, 10, '24 ساعة'],
    ['الإسكندرية', 'ALX', 65, 30, 12, '1-2 يوم'],
    ['الدلتا والمنصورة', 'DLT', 70, 35, 12, '1-2 يوم'],
    ['طنطا والغربية', 'TNT', 70, 35, 12, '1-2 يوم'],
    ['مدن القناة والسويس', 'CNL', 75, 35, 15, '2 يوم'],
    ['الصعيد وأسيوط', 'UPP', 90, 45, 15, '2-3 أيام'],
    ['البحر الأحمر وشرم الشيخ', 'RED', 110, 50, 20, '2-4 أيام'],
  ];
  const zoneIds = {};
  for (const z of zonesData) {
    const r = insertZone.run(...z);
    zoneIds[z[1]] = Number(r.lastInsertRowid);
  }

  // 2. Admin
  const passHash = hashPassword('123456');
  insertUser.run('أحمد المنصور', 'admin@barq.eg', '01001234567', passHash, 'admin');

  // 3. Merchants
  const merchantsSeed = [
    {
      name: 'كريم الشافعي',
      email: 'merchant@barq.eg',
      phone: '01015554321',
      store: 'متجر نون ستور للأزياء',
      address: 'مدينة نصر - شارع عباس العقاد، القاهرة',
      zone: 'CAI',
      method: 'انستاباي',
      account: 'noonstore@instapay',
      discount: 5,
      notes: 'تاجر VIP - استلام يومي الساعة 4 عصراً',
    },
    {
      name: 'هدى عبدالرحمن',
      email: 'hoda@alhoda.eg',
      phone: '01124448899',
      store: 'أزياء الهدى',
      address: 'المهندسين - شارع شهاب، الجيزة',
      zone: 'GIZ',
      method: 'فودافون كاش',
      account: '01024448899',
      discount: 0,
      notes: 'تغليف خاص للملابس',
    },
    {
      name: 'ياسر محمود',
      email: 'yasser@futuretech.eg',
      phone: '01227776655',
      store: 'إلكترونيات المستقبل',
      address: 'سموحة - شارع فوزي معاذ، الإسكندرية',
      zone: 'ALX',
      method: 'تحويل بنكي',
      account: 'CIB - 100045892145',
      discount: 5,
      notes: 'شحنات قابلة للكسر - التأكد من الاستلام بالبطاقة',
    },
    {
      name: 'مريم سالم',
      email: 'mariam@sharqperfumes.eg',
      phone: '01553332211',
      store: 'عطور الشرق الفاخرة',
      address: 'المعادي - شارع 9، القاهرة',
      zone: 'CAI',
      method: 'انستاباي',
      account: 'sharq.perfumes@instapay',
      discount: 0,
      notes: 'ممنوع التعرض للحرارة المباشرة',
    },
  ];

  const merchantIds = [];
  for (const m of merchantsSeed) {
    const u = insertUser.run(m.name, m.email, m.phone, passHash, 'merchant');
    const r = insertMerchant.run(
      Number(u.lastInsertRowid),
      m.store,
      m.name,
      m.phone,
      m.email,
      m.address,
      zoneIds[m.zone],
      m.method,
      m.account,
      m.discount,
      m.notes
    );
    merchantIds.push(Number(r.lastInsertRowid));
  }

  // 4. Couriers
  const couriersSeed = [
    {
      name: 'محمود سعيد',
      email: 'courier@barq.eg',
      phone: '01098887766',
      nid: '29504120102345',
      vehicle: 'دراجة نارية',
      plate: 'ق ر م 4821',
      zone: 'CAI',
      commission: 22,
      status: 'on_route',
    },
    {
      name: 'إسلام طارق',
      email: 'islam@barq.eg',
      phone: '01143339988',
      nid: '29708192104412',
      vehicle: 'فان توصيل',
      plate: 'ج هـ ن 7193',
      zone: 'GIZ',
      commission: 25,
      status: 'on_route',
    },
    {
      name: 'عمر خالد',
      email: 'omar@barq.eg',
      phone: '01281115544',
      nid: '29411030208871',
      vehicle: 'سيارة ملاكي',
      plate: 'س أ ب 3309',
      zone: 'ALX',
      commission: 28,
      status: 'available',
    },
    {
      name: 'مصطفى حسن',
      email: 'mostafa@barq.eg',
      phone: '01062223344',
      nid: '29302251205519',
      vehicle: 'فان توصيل',
      plate: 'د ق م 9054',
      zone: 'DLT',
      commission: 30,
      status: 'available',
    },
  ];

  const courierIds = [];
  for (const c of couriersSeed) {
    const u = insertUser.run(c.name, c.email, c.phone, passHash, 'courier');
    const r = insertCourier.run(
      Number(u.lastInsertRowid),
      c.name,
      c.phone,
      c.nid,
      c.vehicle,
      c.plate,
      zoneIds[c.zone],
      c.commission,
      c.status
    );
    courierIds.push(Number(r.lastInsertRowid));
  }

  // 5. Historical Settlements (2 completed records so finance ledger is rich immediately)
  const stlCourier1 = Number(
    insertSettlement.run(
      'CHV-2026-10011',
      'courier_handover',
      courierIds[0],
      'محمود سعيد',
      2,
      1450,
      100,
      0,
      44,
      1406,
      'كاش',
      'توريد عهدة وردية بداية الأسبوع',
      'أحمد المنصور',
      daysAgo(3, 2)
    ).lastInsertRowid
  );

  const stlMerchant1 = Number(
    insertSettlement.run(
      'MPY-2026-20011',
      'merchant_payout',
      merchantIds[0],
      'متجر نون ستور للأزياء',
      2,
      1450,
      100,
      0,
      0,
      1350,
      'انستاباي',
      'تسوية أسبوعية محولة عبر انستاباي',
      'أحمد المنصور',
      daysAgo(3, 1)
    ).lastInsertRowid
  );

  // 6. Realistic Shipments (18 shipments across statuses & dates)
  const shipmentsSeed = [
    // Settled delivered shipments (linked to historical settlements)
    {
      tn: 'BRQ-2026-104501',
      m: 0, c: 0, z: 'CAI',
      rName: 'سارة إبراهيم', rPhone: '01012223311', city: 'مدينة نصر', addr: 'شارع مكرم عبيد عمارة 14 الدور 3',
      item: 'فستان شتوي قطن مقاس M', wt: 1.2, pcs: 1, fragile: 0, open: 1,
      pay: 'cod', cod: 850, fee: 50, retFee: 25, comm: 22, status: 'delivered',
      collected: 1, cSettled: 1, mSettled: 1, cStlId: stlCourier1, mStlId: stlMerchant1,
      dAgo: 5, delAgo: 4,
    },
    {
      tn: 'BRQ-2026-104502',
      m: 0, c: 0, z: 'CAI',
      rName: 'محمد عادل', rPhone: '01156667788', city: 'مصر الجديدة', addr: 'شارع الميرغني برج النخيل شقة 8',
      item: 'جاكيت رجالي جلد + قميص', wt: 1.8, pcs: 2, fragile: 0, open: 1,
      pay: 'cod', cod: 600, fee: 50, retFee: 25, comm: 22, status: 'delivered',
      collected: 1, cSettled: 1, mSettled: 1, cStlId: stlCourier1, mStlId: stlMerchant1,
      dAgo: 5, delAgo: 4,
    },
    // Delivered & UNSETTLED (ready for courier handover + merchant settlement demo!)
    {
      tn: 'BRQ-2026-104503',
      m: 0, c: 0, z: 'CAI',
      rName: 'نورهان طارق', rPhone: '01091234455', city: 'التجمع الخامس', addr: 'كمبوند ماونتن فيو فيلا 22',
      item: 'طقم كاجوال حريمي 3 قطع', wt: 1.5, pcs: 1, fragile: 0, open: 1,
      pay: 'cod', cod: 1250, fee: 50, retFee: 25, comm: 22, status: 'delivered',
      collected: 1, cSettled: 0, mSettled: 0, dAgo: 2, delAgo: 1,
    },
    {
      tn: 'BRQ-2026-104504',
      m: 1, c: 0, z: 'CAI',
      rName: 'أميرة فؤاد', rPhone: '01209876543', city: 'المعادي', addr: 'دجلة شارع 216 عمارة 7',
      item: 'عباية مطرزة فاخرة', wt: 1, pcs: 1, fragile: 0, open: 1,
      pay: 'cod', cod: 920, fee: 55, retFee: 25, comm: 22, status: 'delivered',
      collected: 1, cSettled: 0, mSettled: 0, dAgo: 2, delAgo: 1,
    },
    {
      tn: 'BRQ-2026-104505',
      m: 2, c: 1, z: 'GIZ',
      rName: 'حسام الدين علي', rPhone: '01113456789', city: 'الشيخ زايد', addr: 'الحي الثامن مجاورة 2 عمارة 19',
      item: 'سماعة بلوتوث لاسلكية Pro', wt: 0.6, pcs: 1, fragile: 1, open: 0,
      pay: 'cod', cod: 2400, fee: 50, retFee: 25, comm: 25, status: 'delivered',
      collected: 1, cSettled: 0, mSettled: 0, dAgo: 3, delAgo: 1,
    },
    {
      tn: 'BRQ-2026-104506',
      m: 3, c: 1, z: 'GIZ',
      rName: 'دينا سمير', rPhone: '01028765432', city: 'الدقي', addr: 'شارع مصدق عمارة 41 الدور 5',
      item: 'مجموعة عطور شرقية 100 مل × 2', wt: 1.4, pcs: 2, fragile: 1, open: 1,
      pay: 'cod', cod: 1650, fee: 55, retFee: 25, comm: 25, status: 'delivered',
      collected: 1, cSettled: 0, mSettled: 0, dAgo: 2, delAgo: 0,
    },
    {
      tn: 'BRQ-2026-104507',
      m: 2, c: 2, z: 'ALX',
      rName: 'خالد المنياوي', rPhone: '01275551122', city: 'سيدي جابر', addr: 'شارع بورسعيد برج الصفوة شقة 12',
      item: 'ساعة ذكية رياضية + شاحن إضافي', wt: 0.8, pcs: 1, fragile: 1, open: 0,
      pay: 'cod', cod: 1950, fee: 60, retFee: 30, comm: 28, status: 'delivered',
      collected: 1, cSettled: 0, mSettled: 0, dAgo: 3, delAgo: 1,
    },
    {
      tn: 'BRQ-2026-104508',
      m: 1, c: 3, z: 'DLT',
      rName: 'إيمان عبد الله', rPhone: '01064442233', city: 'المنصورة', addr: 'حي الجامعة شارع جيهان عمارة 10',
      item: 'شنطة جلد طبيعي + محفظة', wt: 1.3, pcs: 1, fragile: 0, open: 1,
      pay: 'prepaid', cod: 0, fee: 70, retFee: 35, comm: 30, status: 'delivered',
      collected: 0, cSettled: 1, mSettled: 0, dAgo: 4, delAgo: 2,
    },
    // Out for delivery (assigned to demo courier & courier 1 so courier portal has active tasks!)
    {
      tn: 'BRQ-2026-104509',
      m: 0, c: 0, z: 'CAI',
      rName: 'أحمد شوقي', rPhone: '01009988776', city: 'شبرا مصر', addr: 'شارع شبرا بجوار مترو روض الفرج عمارة 33',
      item: 'حذاء رياضي مقاس 43 + شراب قطن', wt: 1.2, pcs: 1, fragile: 0, open: 1,
      pay: 'cod', cod: 780, fee: 50, retFee: 25, comm: 22, status: 'out_for_delivery',
      collected: 0, cSettled: 0, mSettled: 0, dAgo: 1,
    },
    {
      tn: 'BRQ-2026-104510',
      m: 3, c: 0, z: 'CAI',
      rName: 'ياسمين مجدي', rPhone: '01123344556', city: 'الزمالك', addr: 'شارع 26 يوليو عمارة 18 الدور 4',
      item: 'عطر عود ملكي 100 مل (هدية)', wt: 0.9, pcs: 1, fragile: 1, open: 0,
      pay: 'cod', cod: 1100, fee: 55, retFee: 25, comm: 22, status: 'out_for_delivery',
      collected: 0, cSettled: 0, mSettled: 0, dAgo: 1,
    },
    {
      tn: 'BRQ-2026-104511',
      m: 2, c: 0, z: 'CAI',
      rName: 'رامي نبيل', rPhone: '01223344112', city: 'الرحاب', addr: 'المرحلة الرابعة مجموعة 92 عمارة 5',
      item: 'لوحة مفاتيح ميكانيكية للألعاب', wt: 1.6, pcs: 1, fragile: 1, open: 1,
      pay: 'cod', cod: 1850, fee: 50, retFee: 25, comm: 22, status: 'out_for_delivery',
      collected: 0, cSettled: 0, mSettled: 0, dAgo: 1,
    },
    {
      tn: 'BRQ-2026-104512',
      m: 1, c: 1, z: 'GIZ',
      rName: 'رنا حسام', rPhone: '01557788990', city: '6 أكتوبر', addr: 'الحي المتميز شارع السنترال فيلا 14',
      item: 'بلوزة حرير + طرحة مطرزة', wt: 0.7, pcs: 1, fragile: 0, open: 1,
      pay: 'cod', cod: 540, fee: 55, retFee: 25, comm: 25, status: 'out_for_delivery',
      collected: 0, cSettled: 0, mSettled: 0, dAgo: 1,
    },
    // In Hub
    {
      tn: 'BRQ-2026-104513',
      m: 0, c: null, z: 'ALX',
      rName: 'شريف كمال', rPhone: '01284455667', city: 'ميامي', addr: 'شارع خالد بن الوليد برج الماسة',
      item: 'بنطلون جينز + سويت شيرت', wt: 1.5, pcs: 2, fragile: 0, open: 1,
      pay: 'cod', cod: 960, fee: 60, retFee: 30, comm: 0, status: 'in_hub',
      collected: 0, cSettled: 0, mSettled: 0, dAgo: 1,
    },
    {
      tn: 'BRQ-2026-104514',
      m: 2, c: null, z: 'UPP',
      rName: 'عبدالرحمن حسن', rPhone: '01095566778', city: 'أسيوط', addr: 'شارع الجمهورية بجوار البنك الأهلي',
      item: 'شاشة كمبيوتر 24 بوصة IPS', wt: 4.5, pcs: 1, fragile: 1, open: 0,
      pay: 'cod', cod: 4800, fee: 115, retFee: 45, comm: 0, status: 'in_hub',
      collected: 0, cSettled: 0, mSettled: 0, dAgo: 0,
    },
    // Picked up
    {
      tn: 'BRQ-2026-104515',
      m: 3, c: 0, z: 'CAI',
      rName: 'ليلى محمود', rPhone: '01017788443', city: 'المقطم', addr: 'الهضبة العليا شارع 9 عمارة 62',
      item: 'بوكس هدايا عطور وبخور', wt: 1.1, pcs: 1, fragile: 1, open: 1,
      pay: 'cod', cod: 1380, fee: 55, retFee: 25, comm: 22, status: 'picked_up',
      collected: 0, cSettled: 0, mSettled: 0, dAgo: 0,
    },
    // Pending (new from merchants)
    {
      tn: 'BRQ-2026-104516',
      m: 0, c: null, z: 'CNL',
      rName: 'طارق السيد', rPhone: '01148899001', city: 'الإسماعيلية', addr: 'الشيخ زايد شارع شبين الكوم عمارة 11',
      item: 'قميص كتان أبيض + بنطلون جبردين', wt: 1, pcs: 1, fragile: 0, open: 1,
      pay: 'cod', cod: 720, fee: 70, retFee: 35, comm: 0, status: 'pending',
      collected: 0, cSettled: 0, mSettled: 0, dAgo: 0,
    },
    // Postponed
    {
      tn: 'BRQ-2026-104517',
      m: 1, c: 0, z: 'CAI',
      rName: 'منى زكريا', rPhone: '01003322119', city: 'حلوان', addr: 'شارع رايل برج الياسمين الدور 6',
      item: 'كارديجان شتوي صوف', wt: 1, pcs: 1, fragile: 0, open: 1,
      pay: 'cod', cod: 480, fee: 55, retFee: 25, comm: 22, status: 'postponed',
      collected: 0, cSettled: 0, mSettled: 0, dAgo: 2,
    },
    // Returned (deducts return fee from merchant)
    {
      tn: 'BRQ-2026-104518',
      m: 0, c: 1, z: 'GIZ',
      rName: 'وليد أشرف', rPhone: '01159900881', city: 'الهرم', addr: 'شارع فيصل محطة الطوابق عمارة 20',
      item: 'تيشيرت بولو مقاس XL', wt: 0.6, pcs: 1, fragile: 0, open: 1,
      pay: 'cod', cod: 390, fee: 50, retFee: 25, comm: 0, status: 'returned',
      collected: 0, cSettled: 1, mSettled: 0, dAgo: 3,
    },
  ];

  const statusFlow = ['pending', 'picked_up', 'in_hub', 'out_for_delivery', 'delivered'];

  for (const s of shipmentsSeed) {
    const merchantNet =
      s.status === 'returned'
        ? -s.retFee
        : s.pay === 'cod'
        ? s.cod - s.fee
        : -s.fee;

    const createdAt = daysAgo(s.dAgo, 6);
    const updatedAt = s.delAgo !== undefined ? daysAgo(s.delAgo, 1) : daysAgo(Math.max(0, s.dAgo - 1), 2);
    const deliveredAt = s.status === 'delivered' ? updatedAt : null;

    const res = insertShipment.run(
      s.tn,
      merchantIds[s.m],
      s.c !== null ? courierIds[s.c] : null,
      zoneIds[s.z],
      s.rName,
      s.rPhone,
      null,
      s.city,
      s.addr,
      s.item,
      s.wt,
      s.pcs,
      s.fragile,
      s.open,
      s.fragile ? 'شحنة قابلة للكسر - يرجى التعامل بحذر' : '',
      s.pay,
      s.cod,
      s.fee,
      s.retFee,
      s.comm,
      merchantNet,
      s.status,
      s.collected,
      s.cSettled,
      s.mSettled,
      s.cStlId || null,
      s.mStlId || null,
      createdAt,
      updatedAt,
      deliveredAt
    );

    const shipmentId = Number(res.lastInsertRowid);
    const merchantStore = merchantsSeed[s.m].store;
    const courierName = s.c !== null ? couriersSeed[s.c].name : 'مركز الفرز';

    // Build realistic chronological event history
    const targetIdx =
      s.status === 'postponed' || s.status === 'returned'
        ? 3
        : statusFlow.indexOf(s.status);

    const eventTemplates = {
      pending: ['بوابة التاجر', `تم إنشاء بوليصة الشحنة بواسطة ${merchantStore}`, merchantsSeed[s.m].name, 'merchant'],
      picked_up: ['موقع التاجر', `تم استلام الشحنة من التاجر بواسطة المندوب ${courierName}`, courierName, 'courier'],
      in_hub: ['المخزن الرئيسي - القاهرة', 'وصلت الشحنة إلى مركز الفرز الرئيسي وجاري التوجيه للمنطقة', 'أحمد المنصور', 'admin'],
      out_for_delivery: [s.city, `الشحنة خرجت للتوصيل مع المندوب ${courierName}`, courierName, 'courier'],
      delivered: [
        s.city,
        s.pay === 'cod'
          ? `تم تسليم الشحنة بنجاح للعميل وتحصيل مبلغ ${s.cod} ج.م`
          : 'تم تسليم الشحنة بنجاح للعميل (مدفوعة مسبقاً)',
        courierName,
        'courier',
      ],
    };

    for (let i = 0; i <= targetIdx; i++) {
      const st = statusFlow[i];
      const [loc, note, actor, role] = eventTemplates[st];
      insertEvent.run(shipmentId, st, loc, note, actor, role, daysAgo(s.dAgo, Math.max(0, 6 - i * 1.4)));
    }

    if (s.status === 'postponed') {
      insertEvent.run(
        shipmentId,
        'postponed',
        s.city,
        'تم تأجيل التسليم لليوم التالي بناءً على طلب العميل عبر الهاتف',
        courierName,
        'courier',
        daysAgo(1, 2)
      );
    } else if (s.status === 'returned') {
      insertEvent.run(
        shipmentId,
        'returned',
        s.city,
        'تعذر التسليم بعد 3 محاولات اتصال - تم إرجاع الشحنة للمخزن',
        courierName,
        'courier',
        daysAgo(1, 3)
      );
    }
  }

  // demo shipments that are delivered and collected: record the cash the courier holds
  db.prepare(
    "UPDATE shipments SET cash_collected = cod_amount WHERE status = 'delivered' AND cod_collected = 1 AND payment_type = 'cod'"
  ).run();
  return true;
}

// Allow running directly via `npm run seed`
if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  const seeded = seedIfEmpty();
  console.log(seeded ? 'تم إنشاء البيانات التجريبية بنجاح.' : 'قاعدة البيانات تحتوي بالفعل على بيانات.');
}
