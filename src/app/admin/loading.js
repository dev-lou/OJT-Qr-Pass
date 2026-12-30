// Instant skeleton while an admin page loads (shown by Next during navigation).
export default function AdminLoading() {
    return (
        <div className="app">
            <div className="shell">
                <aside className="sidebar admin-loading-side" aria-hidden="true">
                    <div className="skeleton" style={{ height: 40, width: 148, borderRadius: 12, marginBottom: 14 }} />
                    {[...Array(7)].map((_, i) => (
                        <div key={i} className="skeleton" style={{ height: 42, borderRadius: 12 }} />
                    ))}
                </aside>
                <div className="main">
                    <div className="admin-loading-top" aria-hidden="true" />
                    <main className="content" aria-busy="true" aria-label="Loading page">
                        <div className="skeleton" style={{ height: 104, borderRadius: 22, marginBottom: 14 }} />
                        <div className="skeleton" style={{ height: 44, borderRadius: 14, marginBottom: 14 }} />
                        <div className="stack gap-2">
                            {[...Array(5)].map((_, i) => (
                                <div key={i} className="skeleton" style={{ height: 68, borderRadius: 16 }} />
                            ))}
                        </div>
                    </main>
                </div>
            </div>
        </div>
    )
}
