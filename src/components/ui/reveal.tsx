'use client'

import { motion, useReducedMotion } from 'motion/react'
import type { HTMLAttributes, ReactNode } from 'react'

type RevealProps = Omit<
  HTMLAttributes<HTMLDivElement>,
  'onAnimationEnd' | 'onAnimationStart' | 'onDrag' | 'onDragEnd' | 'onDragStart'
> & {
  children: ReactNode
  delay?: number
}

export default function Reveal({ children, className, delay = 0, ...rest }: RevealProps) {
  const reduceMotion = useReducedMotion()

  return (
    <motion.div
      {...rest}
      className={className}
      initial={reduceMotion ? false : { opacity: 0, y: 16 }}
      whileInView={reduceMotion ? undefined : { opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.48, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  )
}
