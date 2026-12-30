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
                        border: 1px solid #d9d2c8 !important;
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
                            {interns.map((intern) => {
                                const name = intern.full_name || 'Unnamed Intern'
                                const nameSize = name.length > 32 ? '0.125in' : name.length > 24 ? '0.142in' : '0.158in'
                                const idCode = intern.uuid ? intern.uuid.split('-')[0].toUpperCase() : 'N/A'
                                return (
                                    <div key={intern.id} className="id-card">
                                        {/* Header band */}
                                        <div className="id-card-head">
                                            <div className="id-card-brand">
                                                <span className="id-card-mark">
                                                    <BrandMark size={22} radius={6} style={{ boxShadow: 'none' }} />
                                                </span>
                                                <div>
                                                    <div className="id-card-uni">ISUFST</div>
                                                    <div className="id-card-campus">Dingle Campus · CICT</div>
                                                </div>
                                            </div>
                                            <span className="id-card-kind">OJT Pass</span>
                                        </div>

                                        {/* Body: name + ID / QR */}
                                        <div className="id-card-body">
                                            <div className="id-card-info">
                                                <div className="id-card-name" style={{ fontSize: nameSize }}>{name}</div>
                                                <div className="id-card-role">
                                                    OJT Trainee{intern.username ? ` · @${intern.username}` : ''}
                                                </div>
                                                <div className="id-card-id-row">
                                                    <span className="id-card-id-label">ID</span>
                                                    <span className="id-card-id">{idCode}</span>
                                                </div>
                                            </div>
                                            <div className="id-card-qr">
                                                <div className="id-card-qr-box">
                                                    <QRCode value={intern.uuid || 'N/A'} size={72} level="M" />
                                                </div>
                                                <div className="id-card-scan">Scan to log</div>
                                            </div>
                                        </div>

                                        {/* Footer */}
                                        <div className="id-card-foot">
                                            <span>Official OJT attendance pass</span>
                                            <span>Return to CICT Office</span>
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    </div>
                )}
            </AdminShell>
        </>
    )
}
