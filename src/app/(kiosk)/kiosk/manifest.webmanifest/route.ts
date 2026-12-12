// PWA manifest for the front desk kiosk: installs to the tablet home screen and opens full screen.
export function GET(): Response {
  return Response.json(
    {
      name: 'Pranjal Properties check-in',
      short_name: 'Check in',
      start_url: '/kiosk',
      scope: '/kiosk',
      display: 'fullscreen',
      orientation: 'any',
      background_color: '#FFFFFF',
      theme_color: '#FFFFFF',
      icons: [{ src: '/brand/PranjalProperties_icon_P.png', sizes: '512x512', type: 'image/png', purpose: 'any' }],
    },
    { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'public, max-age=86400' } },
  );
}
