import './globals.css';

export const metadata = {
  title: 'PANN / Hosting Workbench',
  description: 'Private hosting diagnostics workspace',
};

const themeInitScript = `try{if(localStorage.getItem('workbench_theme')==='dark'){document.documentElement.dataset.theme='dark'}}catch{}`;

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
