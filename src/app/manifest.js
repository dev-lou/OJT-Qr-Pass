export default function manifest() {
    return {
        id: '/',
        name: 'OJT Pass — Intern Attendance',
        short_name: 'OJT Pass',
        description: 'On-the-Job Training attendance pass for CICI interns at ISUFST Dingle. Show your QR pass at the admin terminal and track your rendered hours.',
        start_url: '/intern/dashboard',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait-primary',
        background_color: '#FFFFFF',
        theme_color: '#7C1830',
        categories: ['education', 'productivity'],
        icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
    }
}
