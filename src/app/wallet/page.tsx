import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import RedeemWalletCard from './RedeemWalletCard'
import RedeemRewardPoints from './RedeemRewardPoints'
import CustomerNavigation from '@/components/CustomerNavigation'

export const dynamic = 'force-dynamic'

type WalletBalanceRow = {
  ledger_account_id: string
  owner_user_id: string
  wallet_bucket: string
  currency: string
  balance: number | string
}

const bucketLabels: Record<string, string> = {
  purchased: 'الرصيد المشترى',
  refund: 'رصيد المستردات',
  promotional: 'الرصيد الترويجي',
  reserved: 'الرصيد المحجوز',
  affiliate: 'عمولات التسويق بالعمولة',
}
const transactionLabels: Record<string, string> = {
  wallet_funding: 'شحن المحفظة',
  purchase: 'شراء',
  refund: 'استرداد',
  redemption: 'استبدال',
  adjustment: 'تسوية',
  supplier_settlement: 'تسوية مورد',
  fee: 'رسوم',
  affiliate_commission: 'إضافة عمولة تسويق',
  affiliate_commission_reversal: 'عكس عمولة تسويق',
}

export default async function WalletPage({ searchParams }: { searchParams?: Promise<{ tab?: string }> }) {
  const params = searchParams ? await searchParams : {}
  const activeTab = ['balance', 'topup', 'activity'].includes(params.tab ?? '') ? params.tab! : 'balance'
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/wallet')

  const [{ data: accounts, error: accountsError }, { data: balances, error: balancesError }, { data: rewardPoints }] = await Promise.all([
    supabase.from('ledger_accounts')
      .select('id,wallet_bucket,currency,account_type,created_at')
      .eq('owner_user_id', user.id)
      .order('created_at', { ascending: true }),
    supabase.rpc('get_my_wallet_balances'),
    supabase.rpc('get_my_reward_balance'),
  ])

  const accountIds = (accounts ?? []).map(account => account.id)
  const { data: entries, error: entriesError } = accountIds.length
    ? await supabase.from('ledger_entries')
        .select('id,transaction_id,ledger_account_id,amount,currency,created_at')
        .in('ledger_account_id', accountIds)
        .order('created_at', { ascending: false })
        .limit(50)
    : { data: [], error: null }

  const transactionIds = [...new Set((entries ?? []).map(entry => entry.transaction_id))]
  const { data: transactions } = transactionIds.length
    ? await supabase.from('ledger_transactions')
        .select('id,reference,transaction_type,status')
        .in('id', transactionIds)
    : { data: [] }

  const transactionById = new Map((transactions ?? []).map(tx => [tx.id, tx]))
  const accountById = new Map((accounts ?? []).map(account => [account.id, account]))
  const balanceRows = (balances ?? []) as WalletBalanceRow[]
  const balanceByAccount = new Map(balanceRows.map((item: WalletBalanceRow) => [item.ledger_account_id, item]))

  return <main className="store-page" dir="rtl">
    <CustomerNavigation active="wallet" authenticated />
    <section className="store-section">
      <div className="section-head">
        <div><span className="eyebrow">CUSTOMER WALLET</span><h1>محفظتي</h1></div>
        <span className="muted">{user.email}</span>
      </div>
      <nav className="account-tabs wallet-tabs" aria-label="أقسام المحفظة">
        <Link href="/wallet?tab=balance" className={activeTab === 'balance' ? 'account-tab active' : 'account-tab'} aria-current={activeTab === 'balance' ? 'page' : undefined}><span>◈</span>الأرصدة</Link>
        <Link href="/wallet?tab=topup" className={activeTab === 'topup' ? 'account-tab active' : 'account-tab'} aria-current={activeTab === 'topup' ? 'page' : undefined}><span>＋</span>الشحن والاستبدال</Link>
        <Link href="/wallet?tab=activity" className={activeTab === 'activity' ? 'account-tab active' : 'account-tab'} aria-current={activeTab === 'activity' ? 'page' : undefined}><span>▤</span>سجل الحركات</Link>
      </nav>
      {activeTab === 'topup' ? <div className="account-tab-content wallet-topup-stack">
        <RedeemWalletCard />
        <RedeemRewardPoints pointsBalance={Number(rewardPoints ?? 0)} />
      </div> : null}
      {activeTab === 'balance' ? (accountsError || balancesError ? <p className="error-text">تعذر تحميل بيانات المحفظة حالياً.</p> : (
        <section className="panel">
          <div className="section-head"><div><span className="eyebrow">WALLET BALANCES</span><h2>أرصدة المحفظة</h2><p>الأرصدة المتاحة حسب نوعها وعملتها.</p></div></div>
          {!accounts?.length ? <div className="empty-state"><span>✦</span><h3>لم تُنشأ حسابات رصيد بعد</h3><p>ستظهر أنواع الرصيد هنا بعد تهيئة المحفظة.</p></div> :
            <div className="product-grid">{accounts.map(account => {
              const balance = balanceByAccount.get(account.id)
              return <article className="product-tile" key={account.id}>
                <div className="product-symbol">◈</div>
                <small>{account.currency}</small>
                <h3>{bucketLabels[account.wallet_bucket ?? ''] || 'حساب محفظة'}</h3>
                <strong>{Number(balance?.balance ?? 0).toLocaleString('ar-SA', { minimumFractionDigits: 2, maximumFractionDigits: 6 })} {account.currency}</strong>
                <span className="block-muted">رصيد محفظة محسوب من القيود المحاسبية المرحّلة.</span>
              </article>
            })}</div>}
        </section>
      )) : null}
      {activeTab === 'activity' ? <section className="panel">
        <div className="section-head"><div><span className="eyebrow">LEDGER ACTIVITY</span><h2>سجل الحركات</h2><p>آخر 50 حركة مسجلة في محفظتك.</p></div></div>
        {entriesError ? <p className="error-text">تعذر تحميل سجل المحفظة.</p> : !entries?.length ? <div className="empty-state"><span>✦</span><h3>لا توجد حركات مسجلة</h3><p>ستظهر الحركات المعتمدة هنا بعد بدء العمليات المالية رسمياً.</p></div> :
          <div className="table-wrap"><table><thead><tr><th>العملية</th><th>نوع الرصيد</th><th>قيمة القيد</th><th>المرجع</th><th>التاريخ</th></tr></thead><tbody>
            {entries.map(entry => {
              const tx = transactionById.get(entry.transaction_id)
              const account = accountById.get(entry.ledger_account_id)
              return <tr key={entry.id}>
                <td>{tx?.reference?.startsWith('NUQTA-REWARD-REDEMPTION-') ? 'استبدال نقاط' : tx ? transactionLabels[tx.transaction_type] || tx.transaction_type : 'قيد محاسبي'}</td>
                <td>{bucketLabels[account?.wallet_bucket ?? ''] || '—'}</td>
                <td>{Number(entry.amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 })} {entry.currency}</td>
                <td>{tx?.reference || '—'}</td>
                <td>{new Date(entry.created_at).toLocaleDateString('ar-SA')}</td>
              </tr>
            })}
          </tbody></table></div>}
      </section> : null}
      <Link href="/account" className="text-link">العودة إلى حسابي ←</Link>
    </section>
    <footer className="store-footer">© {new Date().getFullYear()} نقطة — منصة تجارة رقمية</footer>
  </main>
}
