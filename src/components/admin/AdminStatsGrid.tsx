'use client'

import Link from 'next/link'
import { motion, useReducedMotion } from 'motion/react'

type StatCard = {
  label: string
  count: number
  href: string
}

export default function AdminStatsGrid({ cards }: { cards: StatCard[] }) {
  const reduceMotion = useReducedMotion()

  return (
    <div className="stats-grid">
      {cards.map((card, index) => (
        <motion.div
          key={card.label}
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          animate={reduceMotion ? undefined : { opacity: 1, y: 0 }}
          transition={{ duration: 0.32, delay: reduceMotion ? 0 : index * 0.045, ease: [0.22, 1, 0.36, 1] }}
        >
          <Link className="stat-card" href={card.href}>
            <span>{card.label}</span>
            <strong>{card.count.toLocaleString('ar-SA')}</strong>
            <small>عرض التفاصيل ←</small>
          </Link>
        </motion.div>
      ))}
    </div>
  )
}
