import { notFound } from 'next/navigation';
import { DevUi } from './DevUi';

export const metadata = { title: 'UI · House X (arendus)' };

// Component showcase (FE-0.1). Development only, never in a production build.
export default function DevUiPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <DevUi />;
}
