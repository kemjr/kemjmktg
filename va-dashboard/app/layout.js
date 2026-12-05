import './globals.css';

export const metadata = { title: 'VA Workspace', description: 'Internal VA dashboard' };
export default function RootLayout({ children }) {
  return (<html lang="en"><body>{children}</body></html>);
}
