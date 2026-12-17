import type { Metadata } from 'next';
import {
  Bricolage_Grotesque,
  IBM_Plex_Mono,
  Plus_Jakarta_Sans,
} from 'next/font/google';
import './globals.css';

const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
});

const ibmMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'Vagas de emprego — Plataforma de Serviços Profissionais e Empregabilidade',
  description:
    'Plataforma corporativa que liga clientes, profissionais certificados e empresas empregadoras em Angola e na Diáspora com pagamentos protegidos e intermediação de CVs via IA Keila.',
  openGraph: {
    title: 'Vagas de emprego — Plataforma de Serviços Profissionais e Empregabilidade',
    description:
      'Contratação de serviços sob contrato, pagamentos em Kz, USD, EUR e BRL, Radar Empregador IA e intermediação oficial de currículos via IA Keila.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Vagas de emprego — Plataforma de Serviços Profissionais e Empregabilidade',
    description:
      'Serviços profissionais validados, contratos em garantia e intermediação de emprego via IA Keila em Angola e na Diáspora.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="pt"
      className={`${bricolage.variable} ${jakarta.variable} ${ibmMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#090C12] text-slate-100 font-sans antialiased selection:bg-blue-500/30 selection:text-white overflow-x-hidden"
      >
        {children}
      </body>
    </html>
  );
}
