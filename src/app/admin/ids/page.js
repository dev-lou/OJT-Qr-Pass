'use client'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import QRCode from 'react-qr-code'
import { supabase } from '@/lib/supabase-browser'
import AdminShell from '@/components/AdminShell'
import { BrandMark } from '@/components/Brand'
import { IconPrint, IconIdCard } from '@/components/Icons'

export default function AdminPrintIDs() {
    const router = useRouter()
    const [interns, setInterns] = useState([])
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        const session = localStorage.getItem('admin_session')
        if (!session) router.replace('/admin/login')
    }, [router])

    useEffect(() => {
        if (!supabase) return
        supabase.from('interns').select('*').order('full_name')
            .then(({ data }) => {
                setInterns(data || [])
                setLoading(false)
            })
    }, [])

    const handlePrint = () => {
        window.print()
    }

    return (
        <>
            {/* Professional print CSS for ID cards */}
            <style>{`
                @page {
                    size: letter portrait;
                    margin: 0.5in;
                }

                @media print {
                    html, body {
                        background: white !important;
                        -webkit-print-color-adjust: exact !important;
                        print-color-adjust: exact !important;
                    }
                    body * { visibility: hidden !important; }
                    #print-area, #print-area * { visibility: visible !important; }
                    #print-area {
                        position: absolute;
                        left: 0;
                        top: 0;
                        width: 100%;
                    }
                    .no-print { display: none !important; }
                    .grain, .sidebar, .topbar, .mobile-nav { display: none !important; }

                    .id-grid {
                        display: grid !important;
                        grid-template-columns: repeat(2, 1fr) !important;
                        gap: 0.25in !important;
                        page-break-inside: avoid;
                    }

                    .id-card {
                        break-inside: avoid;
                        page-break-inside: avoid;
                        box-shadow: none !important;
                        border: 1px solid #ccc !important;
                    }
                }
            `}</style>

            <AdminShell
                active="ids"
                title="ID Cards"
                subtitle="Printable CR80 intern passes with QR codes"
                actions={
                    <button onClick={handlePrint} disabled={loading} className="btn btn-primary btn-sm">
                        <IconPrint width={15} height={15} /> Print cards
                    </button>
                }
            >
                {loading ? (
                    <div className="stats-grid">
                        {[...Array(6)].map((_, i) => (
                            <div key={i} className="skeleton" style={{ height: '2.125in', borderRadius: 8 }} />
                        ))}
                    </div>
                ) : interns.length === 0 ? (
                    <div className="card empty">
                        <div className="empty-ico"><IconIdCard width={24} height={24} /></div>
                        No interns registered yet.
                    </div>
                ) : (
                    <div id="print-area">
                        <div
                            className="id-grid"
                            style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fill, minmax(3.375in, 1fr))',
                                gap: '1.25rem',
                                justifyContent: 'center',
                            }}
                        >
                            {interns.map((intern) => (
                                <div
                                    key={intern.id}
                                    className="id-card"
                                    style={{
                                        width: '3.375in',
                                        height: '2.125in',
                                        background: 'white',
                                        borderRadius: '0.25rem',
                                        boxShadow: '0 14px 30px -12px rgba(20,20,30,0.25)',
                                        overflow: 'hidden',
                                        display: 'flex',
                                        position: 'relative',
                                        border: '1px solid #e5e5e5',
                                        margin: '0 auto',
                                    }}
                                >
                                    {/* Left: branding + info */}
                                    <div style={{ flex: 1, padding: '0.2in', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', borderRight: '2px dashed #eee' }}>
                                        <div>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                <BrandMark size={22} radius={7} style={{ boxShadow: 'none' }} />
                                                <div>
                                                    <div style={{ fontSize: '0.26in', fontWeight: 900, color: '#7B1C1C', lineHeight: 1, letterSpacing: '-0.02em', textTransform: 'uppercase', fontFamily: 'var(--font-display)' }}>ISUFST</div>
                                                    <div style={{ fontSize: '0.085in', fontWeight: 700, color: '#666', marginTop: '1px', letterSpacing: '0.04em' }}>DINGLE CAMPUS · CICI</div>
                                                </div>
                                            </div>
                                            <div style={{ fontSize: '0.075in', color: '#7B1C1C', fontWeight: 800, marginTop: '6px', letterSpacing: '0.12em' }}>OJT TRAINEE PASS</div>
                                        </div>

                                        <div style={{ marginTop: 'auto' }}>
                                            <div style={{ fontSize: '0.175in', fontWeight: 800, color: '#111', lineHeight: 1.1, wordBreak: 'break-word', fontFamily: 'var(--font-display)' }}>
                                                {intern.full_name}
                                            </div>
                                            <div style={{ fontSize: '0.085in', fontWeight: 600, color: '#777', textTransform: 'uppercase', marginTop: '4px', letterSpacing: '0.06em' }}>
                                                ID: {intern.uuid ? intern.uuid.split('-')[0] : 'N/A'}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Right: QR area */}
                                    <div style={{ width: '1.2in', background: '#fafafa', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '0.1in' }}>
                                        <div style={{ background: 'white', padding: '0.05in', borderRadius: '4px', border: '1px solid #eee' }}>
                                            <QRCode value={intern.uuid || 'N/A'} size={80} level="M" />
                                        </div>
                                        <div style={{ fontSize: '0.065in', color: '#999', marginTop: '0.05in', textAlign: 'center', fontWeight: 700, letterSpacing: '0.08em' }}>SCAN TO LOG</div>
                                    </div>

                                    {/* Accent strip */}
                                    <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '0.05in', background: 'linear-gradient(180deg, #8E2036, #4A0F1C)' }} />
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </AdminShell>
        </>
    )
}
