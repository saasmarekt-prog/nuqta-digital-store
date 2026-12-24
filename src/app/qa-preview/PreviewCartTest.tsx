'use client'

import { useState } from 'react'

export default function PreviewCartTest() {
  const [added, setAdded] = useState(false)

  return (
    <section className="store-section" aria-label="اختبار السلة في المعاينة">
      <div className="empty-state" style={{ border: '1px dashed var(--border, #31516a)', padding: '1.5rem', borderRadius: '1rem' }}>
        <span className="eyebrow">PREVIEW QA · NOT FOR SALE</span>
        <h3>منتج اختبار السلة — غير قابل للشراء</h3>
        <p>عنصر افتراضي لا يملك مخزوناً أو رمزاً رقمياً أو قيمة مالية. يستخدم فقط للتحقق من تفاعل واجهة السلة في بيئة المعاينة.</p>
        <strong>0.00 SAR · اختبار واجهة فقط</strong>
        <div style={{ marginTop: '1rem' }}>
          <button type="button" className="primary-btn" onClick={() => setAdded(true)} disabled={added}>
            {added ? 'أُضيف إلى سلة الاختبار' : 'أضف إلى سلة الاختبار'}
          </button>
          {added ? (
            <div role="status" aria-live="polite" style={{ marginTop: '1rem' }}>
              <p><strong>سلة الاختبار (1)</strong></p>
              <p>منتج اختبار السلة — غير قابل للشراء</p>
              <p>الإجمالي: 0.00 SAR</p>
              <p className="muted">هذه حالة محلية للواجهة فقط؛ لم يتم حفظ عنصر في قاعدة البيانات أو إنشاء طلب.</p>
              <button type="button" className="text-link" onClick={() => setAdded(false)}>إزالة من سلة الاختبار</button>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  )
}
