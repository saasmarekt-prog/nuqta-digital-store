import type { SVGProps } from 'react'

export function BrandMark({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg aria-hidden="true" viewBox="0 0 100 100" fill="none" className={className} {...props}>
      <path d="M42 10C24 14 12 29 12 47c0 13 7 24 19 36l12 11 12-13-12-12C34 60 29 54 29 45c0-10 6-18 15-21" stroke="currentColor" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M59 11c17 4 29 18 29 36 0 15-8 26-22 38L55 68c10-8 16-13 16-22 0-10-6-18-15-21" stroke="currentColor" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="50" cy="45" r="10" fill="currentColor" />
    </svg>
  )
}
