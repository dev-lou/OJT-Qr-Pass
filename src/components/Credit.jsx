// Footer credit line — custom signature style for OJT Pass.
export default function Credit({ className = '' }) {
    return (
        <footer className={`credit ${className}`} aria-label="Designed and developed by Lou Vincent Baroro">
            <span className="credit-rule" aria-hidden="true" />
            <span className="credit-body">
                <span className="credit-kicker">Designed &amp; developed by</span>
                <span className="credit-name">Lou Vincent Baroro</span>
            </span>
            <span className="credit-rule" aria-hidden="true" />
        </footer>
    )
}
