import Link from 'next/link'

type StatCard = {
  label: string
  count: number
  href: string
}

export default function AdminStatsGrid({ cards }: { cards: StatCard[] }) {
  return (
    <div className="stats-grid">
      {cards.map((card, index) => (
        <div className="nuqta-stat-reveal" key={card.label} style={{ animationDelay: `${index * 45}ms` }}>
          <Link className="stat-card" href={card.href}>
            <span>{card.label}</span>
            <strong>{card.count.toLocaleString('ar-SA')}</strong>
            <small>عرض التفاصيل ←</small>
          </Link>
        </div>
      ))}
    </div>
  )
}
