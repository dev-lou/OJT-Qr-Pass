'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import AdminShell from '@/components/AdminShell'
import {
    IconReport, IconIdCard, IconPass, IconLogout, IconClock, IconChevronRight,
} from '@/components/Icons'

export default function AdminMore() {
    const router = useRouter()
    const [isAdmin, setIsAdmin] = useState(false)

    useEffect(() => {
        const adminLoggedIn = sessionStorage.getItem('admin_logged_in') === 'true'
        if (!adminLoggedIn) {
            router.replace('/admin/login')
            return
        }
        setIsAdmin(true)
    }, [router])

    const signOut = () => {
        localStorage.removeItem('admin_session')
        sessionStorage.removeItem('admin_logged_in')
        router.push('/admin/login')
    }

    if (!isAdmin) return null

    return (
        <AdminShell
            active="more"
            title="More"
            subtitle="Tools and account"
            maxWidth={680}
        >
            <div className="more-page">
                <div className="fade-up">
                    <p className="more-group-label">Tools</p>
                    <section className="card more-card">
                        <button type="button" className="more-row" onClick={() => router.push('/admin/reports')}>
                            <span className="more-row-ico"><IconReport width={20} height={20} /></span>
                            <span className="more-row-copy">
                                <span className="t">Reports</span>
                                <span className="d">Daily time records and exports</span>
                            </span>
                            <IconChevronRight width={16} height={16} />
                        </button>
                        <button type="button" className="more-row" onClick={() => router.push('/admin/ids')}>
                            <span className="more-row-ico"><IconIdCard width={20} height={20} /></span>
                            <span className="more-row-copy">
                                <span className="t">ID Cards</span>
                                <span className="d">Intern QR passes and ID cards</span>
                            </span>
                            <IconChevronRight width={16} height={16} />
                        </button>
                        <button type="button" className="more-row" onClick={() => router.push('/admin/required-hours')}>
                            <span className="more-row-ico"><IconClock width={20} height={20} /></span>
                            <span className="more-row-copy">
                                <span className="t">Required Hours</span>
                                <span className="d">Set one hour target for all interns</span>
                            </span>
                            <IconChevronRight width={16} height={16} />
                        </button>
                    </section>
                </div>

                <div className="fade-up d1">
                    <p className="more-group-label">Account</p>
                    <section className="card more-card">
                        <button type="button" className="more-row" onClick={() => router.push('/intern/login')}>
                            <span className="more-row-ico"><IconPass width={20} height={20} /></span>
                            <span className="more-row-copy">
                                <span className="t">Go to Intern Portal</span>
                                <span className="d">Open the intern sign-in page</span>
                            </span>
                            <IconChevronRight width={16} height={16} />
                        </button>
                        <button type="button" className="more-row is-danger" onClick={signOut}>
                            <span className="more-row-ico"><IconLogout width={20} height={20} /></span>
                            <span className="more-row-copy">
                                <span className="t">Sign out</span>
                                <span className="d">End this admin session</span>
                            </span>
                        </button>
                    </section>
                </div>
            </div>
        </AdminShell>
    )
}
