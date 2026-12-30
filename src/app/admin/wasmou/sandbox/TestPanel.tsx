"use client"

import { useMemo, useState } from 'react'

type VariantOption = { id: string | number; label: string; requiresInput: boolean }
type ApiResult = {
  ok?: boolean; error?: string; orderId?: string; secondOrderId?: string; sameOrder?: boolean
  reference?: string; duplicate?: boolean; status?: string; hasKey?: boolean
  failureCode?: string | null; message?: string | null
  order?: { orderId?: string; status?: string; hasKey?: boolean; failureCode?: string | null; failureMessage?: string | null; reference?: string | null }
}

export default function WasmouSandboxTestPanel({ variants }: { variants: VariantOption[] }) {
  const [variantId, setVariantId] = useState('')
  const [scenario, setScenario] = useState('success')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ApiResult | null>(null)
  const [error, setError] = useState('')
  const eligible = useMemo(() => variants.filter(v => scenario === 'success' || scenario === 'idempotency' ? true : v.requiresInput), [variants, scenario])

  async function runTest() {
    const chosen = eligible.find(v => String(v.id) === variantId) ?? eligible[0]
    if (!chosen) { setError('لا توجد متغيرات صالحة للاختبار.'); return }
    setBusy(true); setError(''); setResult(null)
    try {
      const action = scenario === 'idempotency' ? 'idempotency' : 'purchase'
      const purchaseResponse = await fetch('/api/admin/wasmou/sandbox/test', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action, variantId: String(chosen.id), scenario }),
      })
      const purchase = await purchaseResponse.json() as ApiResult
      if (!purchaseResponse.ok || !purchase.ok || !purchase.orderId) throw new Error(purchase.error || 'تعذر إنشاء طلب Sandbox.')
      if (scenario === 'idempotency') {
        setResult({ ...purchase, status: purchase.sameOrder ? 'duplicate_blocked' : 'duplicate_created' })
        return
      }
      await new Promise(resolve => setTimeout(resolve, scenario === 'timeout' ? 9000 : 4500))
      const checkResponse = await fetch('/api/admin/wasmou/sandbox/test', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'check', orderId: purchase.orderId }),
      })
      const checked = await checkResponse.json() as ApiResult
      if (!checkResponse.ok || !checked.ok) throw new Error(checked.error || 'تم إنشاء الطلب لكن تعذرت قراءة حالته.')
      setResult({ ok: true, orderId: checked.order?.orderId, status: checked.order?.status, hasKey: checked.order?.hasKey, failureCode: checked.order?.failureCode, message: checked.order?.failureMessage, reference: checked.order?.reference || purchase.reference, duplicate: purchase.duplicate })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'حدث خطأ أثناء اختبار Sandbox.')
    } finally { setBusy(false) }
  }

  return (
    <section className="panel sandbox-test">
      <span className="eyebrow">CONTROLLED SANDBOX TESTS</span>
      <h2>اختبار دورة الشراء التجريبية</h2>
      <p className="intro">هذه العمليات تُرسل إلى Wasmou Sandbox فقط. لا تستخدم رصيدًا أو منتجات إنتاجية، ولا تعرض مفاتيح التسليم.</p>
      <div className="controls">
        <label>سيناريو الاختبار
          <select value={scenario} onChange={e => { setScenario(e.target.value); setVariantId(''); setResult(null) }} disabled={busy}>
            <option value="success">شراء ناجح</option>
            <option value="out_of_stock">نفاد المخزون</option>
            <option value="invalid_player">بيانات لاعب غير صالحة</option>
            <option value="timeout">تأخر / انتهاء المهلة</option>
            <option value="idempotency">منع تكرار الطلب (إرسال مرتين)</option>
          </select>
        </label>
        <label>المتغير
          <select value={variantId} onChange={e => setVariantId(e.target.value)} disabled={busy || eligible.length === 0}>
            <option value="">اختيار تلقائي / اختر متغيرًا</option>
            {eligible.map(v => <option key={String(v.id)} value={String(v.id)}>{v.label}</option>)}
          </select>
        </label>
      </div>
      {scenario !== 'success' && scenario !== 'idempotency' && <p className="hint">سيناريوهات الفشل تتطلب منتجًا يقبل حقل إدخال واحدًا على الأقل. سيتم إرسال قيمة اختبار غير حقيقية إلى الحقل الأول.</p>}
      {scenario === 'idempotency' && <p className="hint">سيُرسل طلبان متتاليان بنفس المرجع ومفتاح Idempotency-Key. لا يُفترض إنشاء طلب ثانٍ أو خصم ثانٍ لدى المورد.</p>}
      <button type="button" className="run" onClick={runTest} disabled={busy || eligible.length === 0}>{busy ? 'جارٍ تنفيذ الاختبار والتحقق…' : scenario === 'idempotency' ? 'اختبار منع التكرار' : 'تنفيذ اختبار Sandbox'}</button>
      {error && <p className="error" role="alert">{error}</p>}
      {result && <div className="outcome">
        <strong>{scenario === 'idempotency' ? (result.sameOrder ? 'نجح منع تكرار الطلب' : 'تحذير: تحقق من نتيجة التكرار') : 'تم التحقق من الطلب التجريبي'}</strong>
        <div><span>رقم الطلب الأول</span><b dir="ltr">{result.orderId || '—'}</b></div>
        {scenario === 'idempotency' && <><div><span>رقم الطلب عند الإعادة</span><b dir="ltr">{result.secondOrderId || '—'}</b></div><div><span>نفس الطلب</span><b>{result.sameOrder ? 'نعم' : 'لا'}</b></div><div><span>المورد أكد التكرار</span><b>{result.duplicate ? 'نعم' : 'لا'}</b></div></>}
        {scenario !== 'idempotency' && <><div><span>الحالة</span><b>{result.status || 'غير محددة'}</b></div><div><span>تم إعداد التسليم</span><b>{result.hasKey ? 'نعم' : 'لا'}</b></div>{result.failureCode && <div><span>رمز النتيجة</span><b>{result.failureCode}</b></div>}{result.message && <p>{result.message}</p>}</>}
        {result.reference && <small dir="ltr">Reference: {result.reference}</small>}
        <small>لم يتم عرض رمز المنتج أو بيانات التسليم السرية.</small>
      </div>}
      <style jsx>{`
        .sandbox-test{margin:16px 0;background:#fff;border:1px solid var(--line)}
        h2{margin:6px 0;color:var(--text);font-size:18px}
        .intro,.hint{color:var(--muted);font-size:11px;line-height:1.8}
        .controls{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:14px 0}
        label{display:grid;gap:7px;color:var(--text);font-size:11px;font-weight:700}
        select{width:100%;min-width:0;padding:11px;border:1px solid var(--line);border-radius:9px;background:#fff;color:var(--text);font:inherit}
        .run{padding:11px 16px;border:0;border-radius:9px;background:#173b60;color:#fff;font:inherit;font-size:11px;font-weight:800;cursor:pointer}
        .run:disabled{opacity:.55;cursor:not-allowed}
        .error{color:#b42318;font-size:11px}
        .outcome{display:grid;gap:9px;margin-top:14px;padding:14px;border:1px solid #cde8d7;border-radius:11px;background:#f4fbf6;color:#1d4934;font-size:11px}
        .outcome div{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}
        .outcome span,.outcome small{color:#587565}
        .outcome b{overflow-wrap:anywhere}
        @media(max-width:600px){.controls{grid-template-columns:1fr}.run{width:100%}}
      `}</style>
    </section>
  )
}
