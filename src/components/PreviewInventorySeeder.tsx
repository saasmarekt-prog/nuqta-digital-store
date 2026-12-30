'use client'

import { useState } from 'react'

export function PreviewInventorySeeder() {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function runSeeder() {
    if (busy) return
    const confirmed = window.confirm('سيتم إنشاء بطاقتين اصطناعيتين للاختبار فقط داخل دفعة QA في بيئة Preview. لن تظهر الأكواد السرية ولن يتم تنفيذ أي دفع. هل تريد المتابعة؟')
    if (!confirmed) return

    setBusy(true)
    setMessage('')
    try {
      const response = await fetch('/api/admin/digital-delivery/seed-preview-inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        credentials: 'same-origin',
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || result.ok !== true) {
        const errors: Record<string, string> = {
          unauthorized: 'انتهت جلسة الدخول. سجّل الدخول إلى لوحة Preview ثم أعد المحاولة.',
          forbidden: 'هذا الإجراء متاح لحساب مسؤول فقط.',
          digital_card_crypto_not_configured: 'إعدادات تشفير البطاقات غير مكتملة في Preview.',
          approved_preview_qa_batch_not_found: 'دفعة الاختبار المعتمدة غير موجودة أو لا تطابق شروط الأمان.',
          qa_batch_already_modified_or_unexpected: 'دفعة الاختبار سبق تعديلها أو أن عدد سجلاتها غير متوقع؛ لم تتم إعادة المحاولة.',
          synthetic_inventory_ingest_failed: 'تعذّر إدخال بطاقات الاختبار المشفّرة.',
          synthetic_inventory_activation_failed: 'تم الإدخال لكن تعذّر تفعيل جميع سجلات الاختبار؛ بقيت السجلات غير المكتملة في الحجر.',
        }
        setMessage(errors[result.error] ?? 'تعذّر تنفيذ العملية. راجع إعدادات Preview وسجلات الخادم.')
        return
      }
      setMessage(`نجح الإدخال: ${result.encryptedCardsCreated} بطاقتين اصطناعيتين مشفّرتين، وتم تفعيل ${result.cardsActivated}. لم يتم إرجاع أي كود سري.`)
    } catch {
      setMessage('تعذّر الاتصال بالخادم. تحقق من اتصال الإنترنت ثم أعد تحميل الصفحة.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel">
      <span className="eyebrow">PREVIEW QA ONLY</span>
      <h2>تجهيز مخزون اختبار التسليم</h2>
      <p>ينشئ بطاقتين اصطناعيتين داخل دفعة QA المعتمدة في Preview فقط. يتطلب جلسة مسؤول، ولا يعرض الأكواد ولا ينفذ طلباً أو عملية دفع. العملية محمية من التكرار.</p>
      <button type="button" className="button button-primary" onClick={runSeeder} disabled={busy}>
        {busy ? 'جارٍ تجهيز مخزون الاختبار…' : 'إنشاء بطاقات اختبار مشفّرة'}
      </button>
      {message && <p className="muted" role="status" aria-live="polite">{message}</p>}
    </section>
  )
}
