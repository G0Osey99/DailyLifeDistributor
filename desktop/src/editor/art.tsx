import { Mail, Smartphone } from 'lucide-react'

export function Mark() {
  return (
    <svg width="36" height="36" viewBox="0 0 40 40" aria-hidden="true" fill="currentColor">
      <path d="M8 26a12 12 0 0 1 24 0zM3 29h34v3H3zM10 35h20v2H10z" />
      {Array.from({ length: 9 }, (_, i) => (
        <rect
          key={String(i * 22.5)}
          x="18.6"
          y="2"
          width="2.8"
          height="9"
          rx="1.4"
          transform={`rotate(${(i - 4) * 22.5} 20 26)`}
        />
      ))}
    </svg>
  )
}
export function PlatformIcon({ index }: { index: number }) {
  if (index === 4) return <Smartphone color="#9b6239" />
  if (index === 5) return <Mail color="#557585" />
  return (
    <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24">
      {index === 0 ? (
        <>
          <rect x="1" y="4" width="22" height="16" rx="5" fill="#f4252a" />
          <path d="M10 8l6 4-6 4z" fill="white" />
        </>
      ) : index === 1 ? (
        <>
          <circle cx="12" cy="12" r="11" fill="#19ba5d" />
          <path
            d="M5 9Q12 6 19 10M6 12.5Q12 10 18 13.5M7 16Q12 14 17 16.7"
            stroke="white"
            strokeWidth="1.8"
            strokeLinecap="round"
            fill="none"
          />
        </>
      ) : index === 2 ? (
        <path fill="#3181ec" d="M1 7q7 4 14-1 5-4 8-3-2 9-12 10 7 1 11-2-3 9-13 9H1q5-3 5-6T1 7" />
      ) : (
        <>
          <path d="M1 4h7l5 11-3 6z" fill="#774bd3" />
          <path d="M10 21l7-17h6l-8 17z" fill="#ac74f4" />
        </>
      )}
    </svg>
  )
}
