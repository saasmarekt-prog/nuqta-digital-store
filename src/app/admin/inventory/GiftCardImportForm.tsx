'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

type Batch = { id: string; reference: string; status: string }

export function GiftCardImportForm({ batches }: { batches: Batch[] }) {
  const [batchId, setBatchId] = useState(batches[0]?.id ?? '')
  const [codes, setCodes] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const router = useRouter()

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')
    const rows = codes.split(/\r?\n/).map(value => value.trim()).filter(Boolean)
    if (!batchId) return setMessage('اختر دفعة معتمدة أولاً.')
    if (rows.length < 1 || rows.length > 100) return setMessage('أدخل من 1 إلى 100 كود، كوداً واحداً في كل سطر.')
    setBusy(true)
    try {
      const response = await fetch('/api/admin/inventory/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ batchId, codes: rows }),
      })
      const result = await response.json().catch(() => null) as { ok?: boolean; imported?: number; error?: string } | null
      if (!response.ok || !result?.ok) {
        const messages: Record<string, string> = {
          duplicate_card_code: 'يوجد كود مكرر سبق إدخاله.',
          duplicate_code_in_request: 'القائمة تحتوي على كود مكرر.',
          batch_not_approved: 'الدفعة غير معتمدة.',
          gift_card_encryption_not_configured: 'إعدادات التشفير غير مكتملة على الخادم.',
          invalid_gift_card_code: 'يوجد كود بصيغة غير صالحة.',
        }
        setMessage(messages[result?.error ?? ''] ?? 'تعذر استيراد الأكواد. لم يتم تأكيد نجاح العملية.')
        return
      }
      setCodes('')
      setMessage(`تم استيراد ${result.imported ?? rows.length} بطاقة مشفرة. حالتها الآن: محجورة للمراجعة.`)
      router.refresh()
    } catch {
      setMessage('تعذر الاتصال بالخادم. تحقق من سجل المخزون قبل إعادة المحاولة.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="form-grid">
      <label className="field">
        <span>دفعة معتمدة</span>
        <select value={batchId} onChange={event => setBatchId(event.target.value)} disabled={busy}>
          <option value="">اختر الدفعة</option>
          {batches.map(batch => <option key={batch.id} value={batch.id}>{batch.reference} — {batch.status}</option>)}
        </select>
      </label>
      <label className="field">
        <span>أكواد البطاقات — كود واحد في كل سطر (حتى 100)</span>
        <textarea value={codes} onChange={event => setCodes(event.target.value)} rows={7} maxLength={100000} autoComplete="off" spellCheck={false} placeholder="أدخل الأكواد هنا، ولن تظهر في سجل البطاقات بعد الحفظ." disabled={busy}/>
      </label>
      <p className="muted">لا تُرسل الأكواد إلى المتصفح بعد الاستيراد، ولا تُحفظ كنص صريح في قاعدة البيانات أو سجل التدقيق.</p>
      <button type="submit" disabled={busy || !batchId}>{busy ? 'جارٍ التشفير والاستيراد…' : 'تشفير واستيراد البطاقات'}</button>
      {message ? <p role="status" aria-live="polite">{message}</p> : null}
    </form>
  )
}
