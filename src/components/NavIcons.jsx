// Custom intern bottom-nav icons. Drawn for OJT Pass: a scan pass, a time record sheet
// and an ID badge. Stroke uses currentColor so the active state turns them white.

function baseProps(width, height, className, style) {
    return {
        width,
        height,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.7,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        className,
        style,
        'aria-hidden': true,
    }
}

// Ticket pass with a notched edge, perforation and QR marks
export function NavPassIcon({ width = 22, height = 22, className, style }) {
    return (
        <svg {...baseProps(width, height, className, style)}>
            <path d="M5.2 5.2h13.6a2.3 2.3 0 0 1 2.3 2.3v2.2a2.35 2.35 0 0 0 0 4.6v2.2a2.3 2.3 0 0 1-2.3 2.3H5.2A2.3 2.3 0 0 1 2.9 16.5v-2.2a2.35 2.35 0 0 0 0-4.6V7.5a2.3 2.3 0 0 1 2.3-2.3Z" />
            <path d="M14.9 5.4v13.2" strokeDasharray="1.5 2.5" />
            <rect x="6.2" y="8.9" width="5" height="5" rx="1.3" fill="currentColor" fillOpacity="0.14" />
            <path d="M6.2 16.4h2.4M10.4 16.4h.9" />
        </svg>
    )
}

// Time record sheet: folded page with a clock face
export function NavLogbookIcon({ width = 22, height = 22, className, style }) {
    return (
        <svg {...baseProps(width, height, className, style)}>
            <path d="M6.4 3.6h7.4L18.2 8v10.2a2.2 2.2 0 0 1-2.2 2.2H6.4a2.2 2.2 0 0 1-2.2-2.2V5.8a2.2 2.2 0 0 1 2.2-2.2Z" />
            <path d="M13.8 3.7V8h4.3" />
            <circle cx="10.6" cy="14.1" r="3.2" fill="currentColor" fillOpacity="0.12" />
            <path d="M10.6 12.4v1.8l1.2.8" />
        </svg>
    )
}

// ID badge with portrait cutout
export function NavProfileIcon({ width = 22, height = 22, className, style }) {
    return (
        <svg {...baseProps(width, height, className, style)}>
            <rect x="3.6" y="3.6" width="16.8" height="16.8" rx="5.4" />
            <circle cx="12" cy="9.9" r="2.5" fill="currentColor" fillOpacity="0.14" />
            <path d="M7.7 17.3c.8-1.9 2.4-2.9 4.3-2.9s3.5 1 4.3 2.9" />
        </svg>
    )
}
