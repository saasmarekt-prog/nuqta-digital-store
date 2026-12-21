import { saveCategory, saveProduct, saveSupplier, saveVariant, saveBatch, saveVariantPrice } from '@/app/admin/actions'

export function CategoryForm() { return <form action={saveCategory} className="form-grid">
  <label>اسم التصنيف بالعربية<input name="name_ar" required placeholder="بطاقات الألعاب"/></label><label>الاسم بالإنجليزية<input name="name_en" placeholder="Gaming Cards"/></label>
  <label>الرابط المختصر (slug)<input name="slug" required placeholder="gaming-cards"/></label><label>ترتيب العرض<input name="sort_order" type="number" defaultValue="0"/></label>
  <label>الحالة<select name="status" defaultValue="draft"><option value="draft">مسودة</option><option value="active">نشط</option><option value="archived">مؤرشف</option></select></label>
  <label>الوصف بالعربية<input name="description_ar"/></label><label>الوصف بالإنجليزية<input name="description_en"/></label>
  <div className="form-actions"><button className="primary-btn">حفظ التصنيف</button></div>
</form> }

export function ProductForm({ categories }: { categories: {id:string;name:unknown}[] }) { return <form action={saveProduct} className="form-grid">
  <label>اسم المنتج بالعربية<input name="name_ar" required placeholder="بطاقات شحن سوا"/></label><label>الاسم بالإنجليزية<input name="name_en" placeholder="Sawa Recharge"/></label>
  <label>الرابط المختصر<input name="slug" required placeholder="sawa-recharge"/></label><label>التصنيف<select name="category_id" defaultValue=""><option value="">بدون تصنيف</option>{categories.map(c=><option key={c.id} value={c.id}>{typeof c.name==='object' && c.name ? String((c.name as Record<string,unknown>).ar ?? '') : ''}</option>)}</select></label>
  <label>نوع المنتج<select name="product_type"><option value="gift_card">بطاقة رقمية</option><option value="mobile_topup">شحن جوال</option><option value="digital_code">كود رقمي</option><option value="service">خدمة</option></select></label>
  <label>الحالة<select name="status"><option value="draft">مسودة</option><option value="active">نشط</option><option value="paused">متوقف</option><option value="archived">مؤرشف</option></select></label>
  <label>الوصف بالعربية<input name="description_ar"/></label><label>الوصف بالإنجليزية<input name="description_en"/></label>
  <div className="form-actions"><button className="primary-btn">إضافة المنتج</button></div>
</form> }

export function VariantForm({ products }: { products: {id:string;name:unknown}[] }) { return <form action={saveVariant} className="form-grid compact-form">
  <label>المنتج<select name="product_id" required>{products.map(p=><option key={p.id} value={p.id}>{typeof p.name==='object' && p.name ? String((p.name as Record<string,unknown>).ar ?? '') : ''}</option>)}</select></label>
  <label>SKU<input name="sku" required placeholder="SAWA-100-SAR"/></label><label>الاسم بالعربية<input name="name_ar" required placeholder="100 ريال"/></label><label>الاسم بالإنجليزية<input name="name_en"/></label>
  <label>القيمة الاسمية<input name="denomination" type="number" step="0.01"/></label><label>العملة<input name="currency" maxLength={3} placeholder="SAR"/></label><label>رمز المنطقة<input name="region_code" placeholder="SA"/></label>
  <label>طريقة التسليم<select name="delivery_mode"><option value="digital">رقمي</option><option value="physical">مطبوع</option><option value="hybrid">كلاهما</option></select></label><label>الحالة<select name="status"><option value="draft">مسودة</option><option value="active">نشط</option><option value="paused">متوقف</option></select></label>
  <div className="form-actions"><button className="primary-btn">إضافة فئة سعرية</button></div>
</form> }

export function SupplierForm() { return <form action={saveSupplier} className="form-grid compact-form"><label>اسم المورد<input name="name" required/></label><label>رمز المورد<input name="code" required placeholder="SUPPLIER-01"/></label><label>بريد الدعم<input name="support_email" type="email"/></label><label>الحالة<select name="status"><option value="pending">قيد المراجعة</option><option value="active">نشط</option><option value="suspended">موقوف</option><option value="closed">مغلق</option></select></label><div className="form-actions"><button className="primary-btn">حفظ المورد</button></div></form> }

export function BatchForm({ variants, suppliers }: { variants: {id:string;sku:string;name:unknown}[]; suppliers: {id:string;name:string}[] }) { return <form action={saveBatch} className="form-grid compact-form"><label>النسخة / SKU<select name="variant_id" required>{variants.map(v=><option key={v.id} value={v.id}>{v.sku} — {typeof v.name==='object' && v.name ? String((v.name as Record<string,unknown>).ar ?? '') : ''}</option>)}</select></label><label>المورد<select name="supplier_id"><option value="">غير محدد</option>{suppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>مرجع الدفعة<input name="batch_reference" required/></label><label>الحالة<select name="status"><option value="quarantined">معزول للمراجعة</option><option value="received">مستلم</option><option value="approved">معتمد</option></select></label><label>المصدر<input name="source" defaultValue="manual"/></label><label>ملاحظات<input name="note"/></label><div className="form-actions"><button className="primary-btn">إنشاء سجل دفعة</button></div></form> }

export function VariantPriceForm({ variants }: { variants: {id:string;sku:string;name:unknown;currency:string|null}[] }) {
  return <form action={saveVariantPrice} className="form-grid compact-form">
    <label>النسخة / SKU<select name="variant_id" required>{variants.map(v=><option key={v.id} value={v.id}>{v.sku}</option>)}</select></label>
    <label>السوق<input name="market_code" defaultValue="GLOBAL" maxLength={12} required/></label>
    <label>عملة سعر البيع<input name="price_currency" defaultValue="SAR" maxLength={3} required/></label>
    <label>سعر البيع<input name="sale_price" type="number" min="0.01" step="0.01" required placeholder="مثال: 105.00"/></label>
    <label>السعر قبل الخصم (اختياري)<input name="compare_at_price" type="number" min="0.01" step="0.01"/></label>
    <label>حالة السعر<select name="price_status" defaultValue="draft"><option value="draft">مسودة</option><option value="active">نشط</option><option value="paused">متوقف</option></select></label>
    <div className="form-actions"><button className="primary-btn">حفظ سعر البيع</button></div>
  </form>
}
