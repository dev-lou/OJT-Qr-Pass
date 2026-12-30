'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { BrandMark } from '@/components/Brand'

export default function Home() {
  const router = useRouter()
  useEffect(() => {
    const internUuid = localStorage.getItem('intern_uuid')
    if (internUuid) {
      router.replace('/intern/dashboard')
    } else {
      router.replace('/intern/login')
    }
  }, [router])

  return (
    <div className="app" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18 }}>
        <div className="fade-up"><BrandMark size={56} /></div>
        <span className="spinner" style={{ color: 'var(--accent)' }} />
      </div>
    </div>
  )
}
