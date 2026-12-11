import type {Metadata} from 'next';
export const metadata: Metadata = {
 title: 'Disc Atlas',
 description: 'Explore disc flights, build your bag, and find your next line.',
 openGraph: {siteName: 'Disc Atlas'},
 icons: {icon: [
  {url: '/favicon.svg?v=navy-mark', type: 'image/svg+xml', sizes: 'any'},
  {url: '/favicon-96.png', type: 'image/png', sizes: '96x96'},
 ]},
};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
