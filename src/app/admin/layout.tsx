import { requireAdmin } from '@/lib/admin'
import { AdminShell } from '@/components/AdminShell'
export const dynamic = 'force-dynamic'
export default async function AdminLayout({children}:{children:React.ReactNode}) { const {user}=await requireAdmin(); return <AdminShell email={user.email ?? 'Admin'}>{children}</AdminShell> }
