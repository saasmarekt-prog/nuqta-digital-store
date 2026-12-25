import { requireAdmin } from '@/lib/admin'
import { BatchForm } from '@/components/Forms'
import { PreviewInventorySeeder } from '@/components/PreviewInventorySeeder'
import { PreviewInventoryImporter } from '@/components/PreviewInventoryImporter'
import { PreviewInventoryApproval } from '@/components/PreviewInventoryApproval'

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; status?: string; reference?: string; error?: string }>
}) {
  const params = await searchParams
  const { supabase } = await requireAdmin()
  const [{ data: variants }, { data: suppliers }, { data: batches }, { data: cards }, { data: importBatchRows }] =
    await Promise.all([
      supabase.from('product_variants').select('id,sku,name').order('sku'),
      supabase.from('suppliers').select('id,name').order('name'),
      supabase.from('gift_card_batches').select('id,batch_reference,status,received_at,variant_id,supplier_id').order('received_at', { ascending: false }),
      supabase.from('gift_cards').select('id,batch_id,variant_id,code_last4,status,expires_at').order('created_at', { ascending: false }).limit(100),
      supabase.from('gift_card_batches').select('id,batch_reference,status,metadata,variant_id').eq('status', 'approved').eq('variant_id', 'fd51852f-a4f1-4283-ba18-472d6b041f0f'),
    ])

  const previewImportBatches = (importBatchRows ?? [])
    .filter((batch) =>
      batch.metadata?.preview_only === true &&
      batch.metadata?.contains_real_codes === false &&
      batch.metadata?.purpose === 'QA_ONLY'
    )
    .map((batch) => ({ id: batch.id, batch_reference: batch.batch_reference }))

  const previewQaBatchId = previewImportBatches[0]?.id ?? ''
  const previewQuarantineCards = (cards ?? [])
    .filter((card) => card.batch_id === previewQaBatchId && card.status === 'quarantined')
    .map((card) => ({ id: card.id, code_last4: card.code_last4 ?? '----', status: card.status }))

  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">SECURE INVENTORY</span>
          <h1>مخزون البطاقات</h1>
          <p>سجلات الدفعات وحالة المخزون دون كشف الأكواد السرية.</p>
        </div>
      </div>

      {params.saved === '1' && (
        <section className="panel">
          <p role="status">
            تم إنشاء الدفعة بنجاح. الحالة المحفوظة:{' '}
            <strong>{params.status === 'approved' ? 'معتمد' : params.status === 'quarantined' ? 'معزول للمراجعة' : 'مستلم'}</strong>.
            {' '}المرجع: <b dir="ltr">{params.reference}</b>
          </p>
        </section>
      )}

      {params.error && (
        <section className="panel warning-panel" role="alert">
          <p>
            {params.error === 'batch_reference_conflict'
              ? 'مرجع الدفعة مستخدم مسبقاً. اختر مرجعاً جديداً.'
              : params.error === 'batch_variant_invalid'
                ? 'النسخة المحددة غير موجودة أو غير صالحة.'
                : params.error === 'batch_permission_denied'
                  ? 'لا تملك صلاحية إنشاء الدفعة.'
                  : 'تعذر إنشاء الدفعة. تحقق من البيانات ثم أعد المحاولة.'}
          </p>
        </section>
      )}

      <section className="panel warning-panel">
        <h2>حماية الأكواد</h2>
        <p>الأكواد لا تُعرض بعد إرسالها إلى الخادم. الاستيراد التجريبي متاح في Preview فقط، وتبقى البطاقات الجديدة في الحجر للمراجعة ولا تُفعّل تلقائياً.</p>
      </section>

      {process.env.VERCEL_ENV === 'preview' && (
        <>
          <PreviewInventoryImporter batches={previewImportBatches} />
          <PreviewInventoryApproval batchId={previewQaBatchId} cards={previewQuarantineCards} />
          <PreviewInventorySeeder />
        </>
      )}

      <section className="panel">
        <h2>إنشاء دفعة مخزون</h2>
        {variants?.length
          ? <BatchForm variants={variants} suppliers={suppliers ?? []} />
          : <p className="muted">أضف منتجاً ونسخة سعرية أولاً.</p>}
      </section>

      <section className="panel table-panel">
        <h2>الدفعات ({batches?.length ?? 0})</h2>
        <div className="table-scroll">
          <table>
            <thead><tr><th>مرجع الدفعة</th><th>النسخة</th><th>المورد</th><th>الحالة</th></tr></thead>
            <tbody>
              {(batches ?? []).map((batch) => (
                <tr key={batch.id}>
                  <td dir="ltr">{batch.batch_reference}</td>
                  <td>{variants?.find((variant) => variant.id === batch.variant_id)?.sku ?? '—'}</td>
                  <td>{suppliers?.find((supplier) => supplier.id === batch.supplier_id)?.name ?? '—'}</td>
                  <td><span className="tag">{batch.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {(!batches || batches.length === 0) && <p className="muted pad">لا توجد دفعات.</p>}
        </div>
      </section>

      <section className="panel table-panel">
        <h2>سجل البطاقات — بيانات غير سرية ({cards?.length ?? 0})</h2>
        <div className="table-scroll">
          <table>
            <thead><tr><th>آخر 4 خانات</th><th>SKU</th><th>الحالة</th><th>الانتهاء</th></tr></thead>
            <tbody>
              {(cards ?? []).map((card) => (
                <tr key={card.id}>
                  <td>{card.code_last4 ? `•••• ${card.code_last4}` : 'غير متاح'}</td>
                  <td>{variants?.find((variant) => variant.id === card.variant_id)?.sku ?? '—'}</td>
                  <td><span className="tag">{card.status}</span></td>
                  <td>{card.expires_at ? new Date(card.expires_at).toLocaleDateString('ar') : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {(!cards || cards.length === 0) && <p className="muted pad">لا توجد سجلات بطاقات.</p>}
        </div>
      </section>
    </>
  )
}
