import type { HTMLAttributes, ReactNode } from 'react'

type RevealProps = HTMLAttributes<HTMLDivElement> & {
  children: ReactNode
  delay?: number
}

export default function Reveal({ children, className, delay = 0, style, ...rest }: RevealProps) {
  return (
    <div
      {...rest}
      className={['nuqta-reveal', className].filter(Boolean).join(' ')}
      style={{ ...style, animationDelay: `${Math.max(0, delay) * 1000}ms` }}
    >
      {children}
    </div>
  )
}
