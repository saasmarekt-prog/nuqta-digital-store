'use client'

import { useState } from 'react'

type BatchOption = { id: string; batch_reference: string }

const messages: Record<string, string> = {
  unauthorized: 'انتهت جلسة الدخول. سجّل الدخول ثم أعد المحاولة.',
  forbidden: 'هذا الإجراء متاح لحساب مسؤول فقط.',
  invalid_code_list: 'تحقق من الأكواد: كود واحد في كل سطر، من 8 إلى 128 حرفاً، وبحد أقصى 100 كود.',
  duplicate_codes_in_request: 'توجد أكواد مكررة داخل القائمة. أزل التكرار ثم أعد المحاولة.',
  duplicate_inventory_code: 'يوجد كود مسجل مسبقاً في المخزون؛ لم تتم إضافة القائمة.',
  approved_preview_qa_batch_not_found: 'الدفعة غير معتمدة أو ليست دفعة QA مخصصة لبيئة Preview.',
  crypto_not_configured: 'إعدادات التشفير غير مكتملة في Preview.',
  invalid_request: 'بيانات الطلب غير صالحة.',
  payload_too_large: 'حجم القائمة أكبر من الحد المسموح.',
}

export function PreviewInventoryImporter({ batches }: { batches: BatchOption[] }) {
  const [batchId, setBatchId] = useState(batches[0]?.id ?? '')
  const [codes, setCodes] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function importCodes() {
    if (busy || !batchId || !codes.trim()) return
    const confirmed = window.confirm('سيتم إرسال الأكواد إلى خادم Preview لتشفيرها وحفظها في الحجر فقط. لن يتم تفعيلها للبيع أو عرضها مجدداً. استخدم أكواداً اصطناعية للاختبار فقط. هل تريد المتابعة؟')
    if (!confirmed) return

    setBusy(true)
    setMessage('')
    try {
      const response = await fetch('/api/admin/digital-delivery/import-preview-inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        credentials: 'same-origin',
        body: JSON.stringify({ batchId, codes }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || result.ok !== true) {
        setMessage(messages[result.error] ?? 'تعذّر الاستيراد. لم يتم عرض الأكواد أو تسجيلها في رسالة الخطأ.')
        return
      }
      setCodes('')
      setMessage(`تم تشفير وإدخال ${result.encryptedCardsCreated} بطاقة في الدفعة ${result.batchReference}. الحالة: معزول للمراجعة. لم يتم تفعيل أي بطاقة.`)
    } catch {
      setMessage('تعذّر الاتصال بالخادم. أعد المحاولة بعد التحقق من الاتصال.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel">
      <span className="eyebrow">PREVIEW QA ONLY</span>
      <h2>استيراد مخزون تجريبي مشفّر</h2>
      <p>أدخل أكواداً اصطناعية للاختبار فقط، كوداً واحداً في كل سطر. الحد الأقصى 100 كود. تُشفّر على الخادم وتبقى في الحجر؛ لا يتم تفعيلها أو إظهارها في لوحة الإدارة.</p>
      {batches.length === 0 ? <p className="muted">لا توجد دفعات QA معتمدة ومتوافقة للاستيراد.</p> : (
        <>
          <label htmlFor="preview-import-batch">دفعة QA المعتمدة</label>
          <select id="preview-import-batch" value={batchId} onChange={(event) => setBatchId(event.target.value)} disabled={busy}>
            {batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.batch_reference}</option>)}
          </select>
          <label htmlFor="preview-import-codes">الأكواد التجريبية</label>
          <textarea
            id="preview-import-codes"
            value={codes}
            onChange={(event) => setCodes(event.target.value)}
            rows={6}
            maxLength={20000}
            autoComplete="off"
            spellCheck={false}
            placeholder={'NQTEST0000000001\nNQTEST0000000002'}
            disabled={busy}
          />
          <button type="button" className="button button-primary" onClick={importCodes} disabled={busy || !batchId || !codes.trim()}>
            {busy ? 'جارٍ التشفير والاستيراد…' : 'تشفير واستيراد إلى الحجر'}
          </button>
        </>
      )}
      {message && <p className="muted" role="status" aria-live="polite">{message}</p>}
    </section>
  )
}
