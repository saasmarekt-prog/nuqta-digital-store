"use client"

import { useMemo, useState } from 'react'

type VariantOption = { id: string | number; label: string; requiresInput: boolean }
type ApiResult = {
  ok?: boolean; error?: string; orderId?: string; secondOrderId?: string; sameOrder?: boolean
  reference?: string; duplicate?: boolean; status?: string; hasKey?: boolean
  failureCode?: string | null; message?: string | null
  balanceBefore?: number; balanceAfterPurchase?: number; balanceAfterRefund?: number
  balanceAfterRepeatRead?: number; balanceAfterRefunds?: number; balanceAfterRepeatReads?: number; refundDelta?: number; refundRestored?: boolean
  repeatReadNoExtraRefund?: boolean; orderStatus?: string; secondReadStatus?: string
  price?: number | null; currency?: string
  concurrency?: number; createdCount?: number; complete?: boolean; uniqueOrderIds?: boolean; uniqueReferences?: boolean
  allFailedWithoutKeys?: boolean; allReferencesMatch?: boolean; allRepeatReadsStable?: boolean
  balanceStableAfterRepeatReads?: boolean
  requests?: Array<{ orderId?: string | null; reference?: string; status?: string | null; hasKey?: boolean | null; failureCode?: string | null; errorMessage?: string | null; price?: number | null; currency?: string; sandbox?: boolean; httpStatus?: number }>
  slowChecks?: number; noEarlyDelivery?: boolean; slowSamples?: Array<{ elapsedSeconds: number; status?: string; hasKey?: boolean }>
  order?: { orderId?: string; status?: string; hasKey?: boolean; failureCode?: string | null; failureMessage?: string | null; reference?: string | null }
}

export default function WasmouSandboxTestPanel({ variants }: { variants: VariantOption[] }) {
  const [variantId, setVariantId] = useState('')
  const [scenario, setScenario] = useState('success')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ApiResult | null>(null)
  const [error, setError] = useState('')
  const eligible = useMemo(() => variants.filter(v => scenario === 'success' || scenario === 'idempotency' || scenario === 'concurrency' ? true : v.requiresInput), [variants, scenario])

  async function runTest() {
    const chosen = eligible.find(v => String(v.id) === variantId) ?? eligible[0]
    if (!chosen) { setError('لا توجد متغيرات صالحة للاختبار.'); return }
    setBusy(true); setError(''); setResult(null)
    try {
      const action = scenario === 'idempotency' ? 'idempotency' : scenario === 'refund' ? 'refund' : scenario === 'concurrency' ? 'concurrency' : 'purchase'
      const response = await fetch('/api/admin/wasmou/sandbox/test', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action, variantId: String(chosen.id), scenario }),
      })
      const data = await response.json() as ApiResult
      if (scenario === 'concurrency') {
        if (!response.ok || !data.ok) {
          setResult(data)
          throw new Error(data.error || 'تعذر تنفيذ اختبار Sandbox.')
        }
        setResult(data)
        return
      }
      if (!response.ok || !data.ok || !data.orderId) throw new Error(data.error || 'تعذر تنفيذ اختبار Sandbox.')
      if (scenario === 'idempotency') {
        setResult({ ...data, status: data.sameOrder ? 'duplicate_blocked' : 'duplicate_created' })
        return
      }
      if (scenario === 'refund') {
        setResult(data)
        return
      }
      const readOrder = async () => {
        const checkResponse = await fetch('/api/admin/wasmou/sandbox/test', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ action: 'check', orderId: data.orderId }),
        })
        const checked = await checkResponse.json() as ApiResult
        if (!checkResponse.ok || !checked.ok || !checked.order) throw new Error(checked.error || 'تم إنشاء الطلب لكن تعذرت قراءة حالته.')
        return checked.order
      }
      const slowSamples: Array<{ elapsedSeconds: number; status?: string; hasKey?: boolean }> = []
      let noEarlyDelivery: boolean | undefined
      if (scenario === 'slow') {
        for (let elapsed = 5; elapsed <= 55; elapsed += 5) {
          await new Promise(resolve => setTimeout(resolve, 5000))
          const interim = await readOrder()
          slowSamples.push({ elapsedSeconds: elapsed, status: interim.status, hasKey: interim.hasKey })
        }
        noEarlyDelivery = slowSamples.length === 11 && slowSamples.every(sample => sample.status !== 'completed' && sample.hasKey !== true)
        await new Promise(resolve => setTimeout(resolve, 10000))
      } else {
        await new Promise(resolve => setTimeout(resolve, scenario === 'timeout' ? 9000 : 4500))
      }
      const order = await readOrder()
      setResult({ ok: true, orderId: order.orderId, status: order.status, hasKey: order.hasKey, failureCode: order.failureCode, message: order.failureMessage, reference: order.reference || data.reference, duplicate: data.duplicate, ...(scenario === 'slow' ? { slowChecks: slowSamples.length, noEarlyDelivery, slowSamples } : {}) })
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
            <option value="timeout">انتهاء المهلة</option>
            <option value="slow">استجابة بطيئة (60 ثانية)</option>
            <option value="idempotency">منع تكرار الطلب (إرسال مرتين)</option>
            <option value="refund">استرداد الرصيد ومنع الاسترداد المكرر</option>
            <option value="concurrency">تزامن 3 طلبات مستقلة</option>
          </select>
        </label>
        <label>المتغير
          <select value={variantId} onChange={e => setVariantId(e.target.value)} disabled={busy || eligible.length === 0}>
            <option value="">اختيار تلقائي / اختر متغيرًا</option>
            {eligible.map(v => <option key={String(v.id)} value={String(v.id)}>{v.label}</option>)}
          </select>
        </label>
      </div>
      {scenario !== 'success' && scenario !== 'idempotency' && <p className="hint">يتطلب الاختبار منتجًا يقبل حقل إدخال واحدًا على الأقل. سيُرسل إلى الحقل الأول نص اختبار غير حقيقي يسبب فشلًا مقصودًا.</p>}
      {scenario === 'slow' && <p className="hint">سيُرسل طلبًا تجريبيًا بعلامة SLOW، ثم تُقرأ الحالة كل 5 ثوانٍ حتى 55 ثانية، وتُقرأ مرة أخيرة بعد 65 ثانية. لا تُعد تشغيل الاختبار أثناء الانتظار.</p>}
      {scenario === 'concurrency' && <p className="hint">سيُرسل 3 طلبات فاشلة مستقلة بالتوازي، لكل منها مرجع فريد. ثم تُقرأ النتائج مرتين للتحقق من استقلال الطلبات وعدم تكرار الاسترداد. لا يستخدم الاختبار إعادة ضبط الرصيد.</p>}
      {scenario === 'idempotency' && <p className="hint">سيُرسل طلبان متتاليان بنفس المرجع ومفتاح Idempotency-Key. لا يُفترض إنشاء طلب ثانٍ أو خصم ثانٍ لدى المورد.</p>}
      {scenario === 'refund' && <p className="hint">سينفذ طلب فشل تجريبيًا، يقيس الرصيد قبل الشراء وبعده وبعد قراءة الطلب الفاشل، ثم يعيد قراءة الطلب للتأكد من عدم تكرار الاسترداد. يستغرق نحو 5 ثوانٍ.</p>}
      <button type="button" className="run" onClick={runTest} disabled={busy || eligible.length === 0}>{busy ? 'جارٍ تنفيذ الاختبار والتحقق…' : scenario === 'idempotency' ? 'اختبار منع التكرار' : scenario === 'refund' ? 'اختبار الاسترداد' : scenario === 'concurrency' ? 'اختبار تزامن 3 طلبات' : 'تنفيذ اختبار Sandbox'}</button>
      {error && <p className="error" role="alert">{error}</p>}{result?.requests && scenario === 'concurrency' && <div className="outcome diagnostic"><strong>تفاصيل تشخيص الطلبات</strong>{result.requests.map((item, index) => <div key={item.reference || item.orderId || index}><span>طلب {index + 1} · HTTP {item.httpStatus ?? '—'} · Sandbox {item.sandbox ? 'مؤكد' : 'غير مؤكد'}</span><b dir="ltr">{item.orderId || 'لم يُنشأ رقم طلب'}</b>{item.failureCode && <small>رمز المورد: {item.failureCode}</small>}{item.errorMessage && <small>{item.errorMessage}</small>}</div>)}</div>}
      {result && <div className="outcome">
        <strong>{scenario === 'idempotency' ? (result.sameOrder ? 'نجح منع تكرار الطلب' : 'تحذير: تحقق من نتيجة التكرار') : scenario === 'refund' ? 'نتيجة اختبار الاسترداد' : scenario === 'concurrency' ? 'نتيجة اختبار التزامن' : 'تم التحقق من الطلب التجريبي'}</strong>
        <div><span>رقم الطلب</span><b dir="ltr">{result.orderId || '—'}</b></div>
        {scenario === 'idempotency' && <><div><span>رقم الطلب عند الإعادة</span><b dir="ltr">{result.secondOrderId || '—'}</b></div><div><span>نفس الطلب</span><b>{result.sameOrder ? 'نعم' : 'لا'}</b></div><div><span>المورد أكد التكرار</span><b>{result.duplicate ? 'نعم' : 'لا'}</b></div></>}
        {scenario === 'concurrency' && <>
          <div><span>الاختبار مكتمل</span><b>{result.complete ? 'نعم' : 'لا — نتيجة جزئية'}</b></div>
          <div><span>الطلبات المنشأة</span><b>{result.createdCount ?? '—'} من {result.concurrency ?? 3}</b></div>
          <div><span>عدد الطلبات المتوازية</span><b>{result.concurrency ?? '—'}</b></div>
          <div><span>أرقام طلبات فريدة</span><b>{result.uniqueOrderIds ? 'مؤكد' : 'لم يتأكد'}</b></div>
          <div><span>مراجع فريدة</span><b>{result.uniqueReferences ? 'مؤكد' : 'لم يتأكد'}</b></div>
          <div><span>كلها فشلت دون مفاتيح تسليم</span><b>{result.allFailedWithoutKeys ? 'مؤكد' : 'لم يتأكد'}</b></div>
          <div><span>تطابق المراجع</span><b>{result.allReferencesMatch ? 'مؤكد' : 'لم يتأكد'}</b></div>
          <div><span>ثبات نتائج إعادة القراءة</span><b>{result.allRepeatReadsStable ? 'مؤكد' : 'لم يتأكد'}</b></div>
          <div><span>ثبات الرصيد بعد إعادة القراءة</span><b>{result.balanceStableAfterRepeatReads ? 'مؤكد' : 'لم يتأكد'}</b></div>
          <div><span>الرصيد قبل الاختبار</span><b>{result.balanceBefore ?? '—'} USD</b></div>
          <div><span>الرصيد بعد الاستردادات</span><b>{result.balanceAfterRefunds ?? '—'} USD</b></div>
          <div><span>الرصيد بعد إعادة القراءة</span><b>{result.balanceAfterRepeatReads ?? '—'} USD</b></div>
          <div><span>صافي تغير الرصيد</span><b>{result.refundDelta ?? '—'} USD</b></div>
          {result.requests?.map((item, index) => <div key={item.orderId || index}><span>طلب {index + 1}: HTTP {item.httpStatus ?? '—'} · Sandbox {item.sandbox ? 'مؤكد' : 'غير مؤكد'}</span><b dir="ltr">{item.orderId || 'لم يُنشأ رقم طلب'}</b></div>)}
        </>}
        {scenario === 'refund' && <>
          <div><span>حالة الطلب</span><b>{result.orderStatus || '—'}</b></div>
          <div><span>رمز الفشل</span><b>{result.failureCode || '—'}</b></div>
          <div><span>الرصيد قبل الشراء</span><b>{result.balanceBefore ?? '—'} {result.currency || 'USD'}</b></div>
          <div><span>بعد الشراء</span><b>{result.balanceAfterPurchase ?? '—'} {result.currency || 'USD'}</b></div>
          <div><span>بعد الاسترداد</span><b>{result.balanceAfterRefund ?? '—'} {result.currency || 'USD'}</b></div>
          <div><span>بعد إعادة قراءة الطلب</span><b>{result.balanceAfterRepeatRead ?? '—'} {result.currency || 'USD'}</b></div>
          <div><span>قيمة الاسترداد</span><b>{result.refundDelta ?? '—'} {result.currency || 'USD'}</b></div>
          <div><span>استرداد المبلغ</span><b>{result.refundRestored ? 'مؤكد' : 'لم يتأكد'}</b></div>
          <div><span>عدم تكرار الاسترداد</span><b>{result.repeatReadNoExtraRefund ? 'مؤكد' : 'لم يتأكد'}</b></div>
        </>}
        {scenario === 'slow' && <><div><span>قراءات الحالة أثناء الانتظار</span><b>{result.slowChecks ?? '—'} / 11</b></div><div><span>عدم التسليم المبكر قبل 60 ثانية</span><b>{result.noEarlyDelivery === true ? 'مؤكد' : result.noEarlyDelivery === false ? 'لم يتحقق' : '—'}</b></div>{result.slowSamples?.map(sample => <div key={sample.elapsedSeconds}><span>الثانية {sample.elapsedSeconds}: {sample.status || '—'}</span><b>{sample.hasKey ? 'مفتاح تسليم موجود' : 'لا يوجد مفتاح تسليم'}</b></div>)}</>}
        {scenario !== 'idempotency' && scenario !== 'refund' && scenario !== 'concurrency' && <><div><span>الحالة</span><b>{result.status || 'غير محددة'}</b></div><div><span>تم إعداد التسليم</span><b>{result.hasKey ? 'نعم' : 'لا'}</b></div>{result.failureCode && <div><span>رمز النتيجة</span><b>{result.failureCode}</b></div>}{result.message && <p>{result.message}</p>}</>}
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
