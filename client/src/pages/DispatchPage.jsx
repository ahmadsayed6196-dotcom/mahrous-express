import React, { useState } from 'react';
import CourierOrdersModal from '../components/CourierOrdersModal';
import CourierSheetModal from '../components/CourierSheetModal';

// Dispatch only: register shipments on a courier, fix their statuses, print the sheet. Managing couriers stays on المناديب.
export default function DispatchPage({ couriers = [], companyName, refreshKey, onSelectShipment, onDataChanged }) {
  const [courierId, setCourierId] = useState('');
  const [sheetFor, setSheetFor] = useState(null);
  const courier = couriers.find((c) => String(c.id) === courierId);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-black text-white">تسجيل الأوردرات على المناديب</h1>
        <p className="mt-0.5 text-sm text-slate-400">اختار المندوب، وامسح بوالص الشحنات اللي خارج بيها، واطبع الشيت بتاعه، واستلم منه المرتجعات</p>
      </div>
      <select
        value={courierId}
        onChange={(e) => setCourierId(e.target.value)}
        aria-label="المندوب"
        className="lux-input w-full max-w-md rounded-xl px-4 py-3 text-base font-bold"
      >
        <option value="">اختار المندوب...</option>
        {couriers.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}{c.zone_name ? ` — ${c.zone_name}` : ''}
          </option>
        ))}
      </select>

      {courier && (
        <CourierOrdersModal
          key={courier.id}
          inline
          courier={courier}
          refreshKey={refreshKey}
          onSelectShipment={onSelectShipment}
          onDataChanged={onDataChanged}
          onPrintSheet={() => setSheetFor(courier)}
        />
      )}
      {sheetFor && <CourierSheetModal courier={sheetFor} companyName={companyName} onClose={() => setSheetFor(null)} />}
    </div>
  );
}
