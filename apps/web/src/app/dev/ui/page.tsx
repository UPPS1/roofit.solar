import { notFound } from 'next/navigation';
import { DevUi } from './DevUi';

export const metadata = { title: 'UI · roofit.solar (arendus)' };

// Component showcase (FE-0.1). Development and mock demos only, never in a real production build.
export default function DevUiPage() {
  if (process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_API_MOCK !== '1') notFound();
  return <DevUi />;
}
